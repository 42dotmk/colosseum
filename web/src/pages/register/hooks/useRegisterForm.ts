import { errorMessage } from '@/lib/http';
import type { SubmitEvent } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';

type RegisterField = 'username' | 'email' | 'password' | 'confirmPassword';
type RegisterFieldErrors = Partial<Record<RegisterField, string>>;

function getFieldError(
  field: RegisterField,
  values: { username: string; email: string; password: string; confirmPassword: string },
  requireNonEmpty: boolean,
): string | undefined {
  const username = values.username.trim();
  const email = values.email.trim();

  switch (field) {
    case 'username':
      if (!username) {
        return requireNonEmpty ? 'Enter a username.' : undefined;
      }
      if (username.length < 3) {
        return 'Username must be at least 3 characters.';
      }
      return undefined;
    case 'email':
      if (!email) {
        return requireNonEmpty ? 'Enter your email address.' : undefined;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return 'Enter a valid email address.';
      }
      return undefined;
    case 'password':
      if (!values.password) {
        return requireNonEmpty ? 'Create a password.' : undefined;
      }
      if (values.password.length < 6) {
        return 'Password must be at least 6 characters.';
      }
      return undefined;
    case 'confirmPassword':
      if (!values.confirmPassword) {
        return requireNonEmpty ? 'Confirm your password.' : undefined;
      }
      if (values.confirmPassword !== values.password) {
        return 'Passwords do not match.';
      }
      return undefined;
  }
}

export const useRegisterForm = () => {
  const [username, setUsernameState] = useState('');
  const [email, setEmailState] = useState('');
  const [password, setPasswordState] = useState('');
  const [confirmPassword, setConfirmPasswordState] = useState('');
  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const clearOrRecheck = (
    field: RegisterField,
    nextValues: { username: string; email: string; password: string; confirmPassword: string },
  ) => {
    if (formError) setFormError(null);
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const nextError = getFieldError(field, nextValues, true);
      if (!nextError) {
        return { ...prev, [field]: undefined };
      }
      return { ...prev, [field]: nextError };
    });
  };

  const setUsername = (value: string) => {
    setUsernameState(value);
    clearOrRecheck('username', { username: value, email, password, confirmPassword });
  };

  const setEmail = (value: string) => {
    setEmailState(value);
    clearOrRecheck('email', { username, email: value, password, confirmPassword });
  };

  const setPassword = (value: string) => {
    setPasswordState(value);
    clearOrRecheck('password', { username, email, password: value, confirmPassword });
    if (fieldErrors.confirmPassword && confirmPassword) {
      clearOrRecheck('confirmPassword', { username, email, password: value, confirmPassword });
    }
  };

  const setConfirmPassword = (value: string) => {
    setConfirmPasswordState(value);
    clearOrRecheck('confirmPassword', { username, email, password, confirmPassword: value });
  };

  const validateField = (field: RegisterField) => {
    const error = getFieldError(field, { username, email, password, confirmPassword }, false);
    setFieldErrors((prev) => {
      if (!error) {
        if (!prev[field]) return prev;
        return { ...prev, [field]: undefined };
      }
      return { ...prev, [field]: error };
    });
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;

    const values = { username, email, password, confirmPassword };
    const nextErrors: RegisterFieldErrors = {};
    (['username', 'email', 'password', 'confirmPassword'] as const).forEach((field) => {
      const error = getFieldError(field, values, true);
      if (error) {
        nextErrors[field] = error;
      }
    });

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError('Please fix the highlighted fields before continuing.');
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setIsLoading(true);

    try {
      await register(username.trim(), email.trim(), password);
      toast({
        title: 'Account created!',
        description: 'Welcome to Colosseum.',
      });
      void navigate('/');
    } catch (error) {
      const message = errorMessage(error, 'Unable to create account');
      setFormError(message);
      toast({
        title: 'Registration failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return {
    username,
    setUsername,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    fieldErrors,
    validateField,
    formError,
    isLoading,
    handleSubmit,
  };
};

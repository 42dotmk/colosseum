import { errorMessage } from '@/lib/http';
import type { SubmitEvent } from 'react';
import { useState } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';

export const useLoginForm = () => {
  const [identifier, setIdentifierState] = useState('');
  const [password, setPasswordState] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  // ProtectedRoute says which page asked for the login
  const { state } = useLocation() as { state: { from?: Location } | null };
  const { toast } = useToast();

  const setIdentifier = (value: string) => {
    setIdentifierState(value);
    if (formError) setFormError(null);
  };

  const setPassword = (value: string) => {
    setPasswordState(value);
    if (formError) setFormError(null);
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;

    const trimmedIdentifier = identifier.trim();
    if (!trimmedIdentifier || !password) {
      setFormError('Enter your email or username and password.');
      return;
    }

    setFormError(null);
    setIsLoading(true);

    try {
      await login(trimmedIdentifier, password);
      toast({
        title: 'Welcome back!',
        description: 'Successfully logged in.',
      });
      void navigate(state?.from ?? '/', { replace: true });
    } catch (error) {
      const message = errorMessage(error, 'Invalid credentials');
      setFormError(message);
      toast({
        title: 'Login failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return {
    identifier,
    setIdentifier,
    password,
    setPassword,
    formError,
    isLoading,
    handleSubmit,
  };
};

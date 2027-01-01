import { errorMessage } from '@/lib/http';
import type { SubmitEvent } from 'react';
import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';

export interface PasswordValidationParams {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function validatePasswordChange({
  currentPassword,
  newPassword,
  confirmPassword,
}: PasswordValidationParams): string | null {
  if (!currentPassword || !newPassword || !confirmPassword) {
    return 'Fill in all password fields.';
  }

  if (newPassword.length < 6) {
    return 'New password must be at least 6 characters.';
  }

  if (newPassword === currentPassword) {
    return 'New password must be different from your current password.';
  }

  return null;
}

export const usePasswordForm = () => {
  const { changePassword } = useAuth();
  const { toast } = useToast();

  const [currentPassword, setCurrentPasswordState] = useState('');
  const [newPassword, setNewPasswordState] = useState('');
  const [confirmPassword, setConfirmPasswordState] = useState('');
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const setCurrentPassword = (value: string) => {
    setCurrentPasswordState(value);
    setError(null);
  };

  const setNewPassword = (value: string) => {
    setNewPasswordState(value);
    setError(null);
    if (confirmError) {
      setConfirmError(
        confirmPassword && value !== confirmPassword
          ? 'New password and confirmation do not match.'
          : null,
      );
    }
  };

  const setConfirmPassword = (value: string) => {
    setConfirmPasswordState(value);
    setError(null);
    if (confirmError) {
      setConfirmError(
        value && newPassword !== value ? 'New password and confirmation do not match.' : null,
      );
    }
  };

  const validateConfirmOnBlur = () => {
    if (confirmPassword && newPassword !== confirmPassword) {
      setConfirmError('New password and confirmation do not match.');
    } else {
      setConfirmError(null);
    }
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isUpdating) return;

    const validationError = validatePasswordChange({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    if (newPassword !== confirmPassword) {
      setConfirmError('New password and confirmation do not match.');
      return;
    }

    setIsUpdating(true);

    try {
      await changePassword({
        currentPassword,
        password: newPassword,
        passwordConfirmation: confirmPassword,
      });

      setCurrentPasswordState('');
      setNewPasswordState('');
      setConfirmPasswordState('');

      toast({
        title: 'Password updated',
        description: 'Your password was changed.',
      });
    } catch (err) {
      const message = errorMessage(err, 'Failed to update password');
      setError(message);
      toast({
        title: 'Failed to update password',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  return {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    confirmError,
    validateConfirmOnBlur,
    error,
    isUpdating,
    handleSubmit,
  };
};

import type { SubmitEvent } from 'react';
import { useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { REST_URL } from '@/config';
import { readJson, readJsonOr } from '@/lib/http';

function validateUsernameValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Username cannot be empty.';
  }
  if (trimmed.length < 3) {
    return 'Username must be at least 3 characters.';
  }
  return null;
}

function validateAvatarUrlValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^https?:\/\/\S+$/i.test(trimmed)) {
    return 'Enter a valid http:// or https:// URL.';
  }
  return null;
}

export const useProfileForm = () => {
  const { user, updateUser } = useAuth();
  const { toast } = useToast();

  const [username, setUsernameState] = useState(user?.username ?? '');
  const [avatarUrl, setAvatarUrlState] = useState(user?.avatarUrl ?? '');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [avatarUrlError, setAvatarUrlError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const setUsername = (value: string) => {
    setUsernameState(value);
    if (usernameError) {
      setUsernameError(validateUsernameValue(value));
    }
  };

  const setAvatarUrl = (value: string) => {
    setAvatarUrlState(value);
    if (avatarUrlError) {
      setAvatarUrlError(validateAvatarUrlValue(value));
    }
  };

  const validateField = (field: 'username' | 'avatarUrl') => {
    if (field === 'username') {
      setUsernameError(validateUsernameValue(username));
    } else {
      setAvatarUrlError(validateAvatarUrlValue(avatarUrl));
    }
  };

  const avatarFallback = useMemo(() => {
    if (!username) {
      return 'U';
    }
    return username.substring(0, 2).toUpperCase();
  }, [username]);

  const handleSave = async (e?: SubmitEvent<HTMLFormElement>) => {
    e?.preventDefault();
    if (!user || isSaving) return;

    const nextUsernameError = validateUsernameValue(username);
    const nextAvatarError = validateAvatarUrlValue(avatarUrl);
    setUsernameError(nextUsernameError);
    setAvatarUrlError(nextAvatarError);

    if (nextUsernameError || nextAvatarError) {
      return;
    }

    setIsSaving(true);
    try {
      const token = localStorage.getItem('jwt');

      let savedUsername = user.username;
      if (username.trim() !== user.username && typeof user.id === 'number') {
        const response = await fetch(`${REST_URL}/users/${user.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: token ? `Bearer ${token}` : '',
          },
          body: JSON.stringify({
            username: username.trim(),
            email: user.email,
          }),
        });

        if (!response.ok) {
          const errorPayload = await readJsonOr<{ error?: { message?: string }; message?: string }>(
            response,
            {},
          );
          throw new Error(
            errorPayload.error?.message ?? errorPayload.message ?? 'Failed to update username',
          );
        }

        const updated = await readJson<{ username?: string }>(response);
        savedUsername = updated.username ?? username.trim();
      }

      updateUser({
        username: savedUsername,
        avatarUrl: avatarUrl.trim(),
      });

      toast({
        title: 'Profile updated',
        description: 'Your profile changes were saved.',
      });
    } catch (err) {
      toast({
        title: 'Failed to save profile',
        description: err instanceof Error ? err.message : 'Please try again',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return {
    username,
    setUsername,
    avatarUrl,
    setAvatarUrl,
    usernameError,
    avatarUrlError,
    validateField,
    isSaving,
    avatarFallback,
    handleSave,
  };
};

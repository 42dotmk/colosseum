import type { SubmitEvent } from 'react';
import { useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { REST_URL } from '@/config';
import { errorMessage, authHeaders, readJson, readJsonOr } from '@/lib/http';

// The same as in senatus/src/extensions/users-permissions/strapi-server.ts
const MAX_AVATAR_URL_LENGTH = 2000;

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
  if (!/^https?:\/\/\S+$/i.test(trimmed) || !URL.canParse(trimmed)) {
    return 'Enter a valid http:// or https:// URL.';
  }
  if (trimmed.length > MAX_AVATAR_URL_LENGTH) {
    return `The URL is longer than ${MAX_AVATAR_URL_LENGTH} characters.`;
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
    const token = localStorage.getItem('jwt');
    try {
      const response = await fetch(`${REST_URL}/users/${user.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          // Only what changed here: an older name can break a newer rule, and the picture may have been changed on
          // another device since this one signed in
          ...(username.trim() === user.username ? {} : { username: username.trim() }),
          ...(avatarUrl.trim() === (user.avatarUrl ?? '') ? {} : { avatarUrl: avatarUrl.trim() }),
        }),
      });

      if (!response.ok) {
        const errorPayload = await readJsonOr<{ error?: { message?: string } }>(response, {});
        throw new Error(errorPayload.error?.message ?? 'Please try again');
      }

      const saved = await readJson<{ username: string; avatarUrl?: string | null }>(response);
      // Signed out or switched accounts in the meantime: this is not the user on the screen
      if (localStorage.getItem('jwt') !== token) return;
      updateUser({ username: saved.username, avatarUrl: saved.avatarUrl });
      setUsernameState(saved.username);
      setAvatarUrlState(saved.avatarUrl ?? '');

      toast({
        title: 'Profile updated',
        description: 'Your profile changes were saved.',
      });
    } catch (err) {
      toast({
        title: 'Failed to save profile',
        description: errorMessage(err, 'Please try again'),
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

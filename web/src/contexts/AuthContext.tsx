import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { REST_URL } from '@/config';
import { readJson, readJsonOr } from '@/lib/http';

interface User {
  id?: number;
  documentId: string;
  username: string;
  email: string;
  avatarUrl?: string;
}

interface AuthError {
  error?: { message?: string };
}

interface AuthResponse {
  jwt: string;
  user: User;
}

interface ChangePasswordParams {
  currentPassword: string;
  password: string;
  passwordConfirmation: string;
}

interface AuthContextType {
  user: User | null;
  login: (identifier: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  changePassword: (params: ChangePasswordParams) => Promise<void>;
  updateUser: (updates: Partial<User>) => void;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const getUserPreferenceKey = (user: Partial<User> | null | undefined) => {
  if (!user) {
    return null;
  }

  if (user.documentId) {
    return `profile:${user.documentId}`;
  }

  if (typeof user.id === 'number') {
    return `profile:id:${user.id}`;
  }

  return null;
};

const withStoredProfilePrefs = (user: User): User => {
  const safeUser: User = {
    ...user,
  };

  const key = getUserPreferenceKey(safeUser);
  if (!key) {
    return safeUser;
  }

  const raw = localStorage.getItem(key);
  if (!raw) {
    return safeUser;
  }

  try {
    const parsed = JSON.parse(raw) as { avatarUrl?: string } | null;
    return {
      ...safeUser,
      avatarUrl: parsed?.avatarUrl || safeUser.avatarUrl,
    };
  } catch {
    return safeUser;
  }
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const token = localStorage.getItem('jwt');
    const storedUser = localStorage.getItem('user');

    if (!token || !storedUser) {
      return null;
    }

    try {
      return withStoredProfilePrefs(JSON.parse(storedUser) as User);
    } catch {
      localStorage.removeItem('jwt');
      localStorage.removeItem('user');
      return null;
    }
  });
  const isLoading = false;

  const clearAuthState = useCallback(() => {
    localStorage.removeItem('jwt');
    localStorage.removeItem('user');
    setUser(null);
  }, []);

  useEffect(() => {
    const originalFetch = window.fetch.bind(window);

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);

      if (response.status !== 401) {
        return response;
      }

      const requestUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      // A late answer to a request of an earlier session says nothing about the current one
      const authorization = new Headers(init?.headers).get('Authorization');
      if (authorization && authorization !== `Bearer ${localStorage.getItem('jwt')}`) {
        return response;
      }

      const isAuthEndpoint =
        requestUrl.includes('/auth/local') ||
        requestUrl.includes('/auth/local/register') ||
        requestUrl.includes('/auth/forgot-password') ||
        requestUrl.includes('/auth/reset-password');

      if (!isAuthEndpoint && localStorage.getItem('jwt')) {
        clearAuthState();
        sessionStorage.setItem('auth:sessionExpired', '1');

        if (window.location.pathname !== '/login') {
          window.location.assign('/login');
        }
      }

      return response;
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, [clearAuthState]);

  const login = async (identifier: string, password: string) => {
    const response = await fetch(`${REST_URL}/auth/local`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ identifier, password }),
    });

    if (!response.ok) {
      const error = await readJsonOr<AuthError>(response, {});
      throw new Error(error.error?.message ?? 'Login failed');
    }

    const data = await readJson<AuthResponse>(response);
    const nextUser = withStoredProfilePrefs(data.user);
    localStorage.setItem('jwt', data.jwt);
    localStorage.setItem('user', JSON.stringify(nextUser));
    setUser(nextUser);
  };

  const register = async (username: string, email: string, password: string) => {
    const response = await fetch(`${REST_URL}/auth/local/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username, email, password }),
    });

    if (!response.ok) {
      const error = await readJsonOr<AuthError>(response, {});
      throw new Error(error.error?.message ?? 'Registration failed');
    }

    const data = await readJson<AuthResponse>(response);
    const nextUser = withStoredProfilePrefs(data.user);
    localStorage.setItem('jwt', data.jwt);
    localStorage.setItem('user', JSON.stringify(nextUser));
    setUser(nextUser);
  };

  const changePassword = async ({
    currentPassword,
    password,
    passwordConfirmation,
  }: ChangePasswordParams) => {
    const token = localStorage.getItem('jwt');
    if (!token) {
      throw new Error('You must be signed in to change your password');
    }

    const response = await fetch(`${REST_URL}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword, password, passwordConfirmation }),
    });

    if (!response.ok) {
      const error = await readJsonOr<AuthError>(response, {});
      throw new Error(error.error?.message ?? 'Failed to update password');
    }

    const data = await readJson<AuthResponse>(response);
    // Signed out or switched accounts in the meantime: this session must not come back
    if (localStorage.getItem('jwt') !== token) {
      return;
    }
    const nextUser = withStoredProfilePrefs(data.user);
    localStorage.setItem('jwt', data.jwt);
    localStorage.setItem('user', JSON.stringify(nextUser));
    setUser(nextUser);
  };

  const updateUser = (updates: Partial<User>) => {
    setUser((prev) => {
      if (!prev) {
        return prev;
      }

      const next = {
        ...prev,
        ...updates,
      };

      localStorage.setItem('user', JSON.stringify(next));

      const prefKey = getUserPreferenceKey(next);
      if (prefKey) {
        localStorage.setItem(
          prefKey,
          JSON.stringify({
            avatarUrl: next.avatarUrl || '',
          }),
        );
      }

      return next;
    });
  };

  const logout = () => {
    clearAuthState();
  };

  return (
    <AuthContext.Provider
      value={{ user, login, register, changePassword, updateUser, logout, isLoading }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

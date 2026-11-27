import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type User } from './api';

type Credentials = { email: string; password: string };
type AuthValue = {
  user: User | null;
  loading: boolean;
  login: (c: Credentials) => Promise<void>;
  register: (c: Credentials) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const me = useQuery({
    queryKey: ['me'],
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      try {
        return (await api.get<{ user: User }>('/auth/me')).data.user;
      } catch (e) {
        if (isAxiosError(e) && e.response?.status === 401) return null; // logged out is a normal state
        throw e;
      }
    },
  });

  // Clear the whole cache on any identity change so one user's data never flashes for the next.
  const startSession = (user: User | null) => {
    qc.clear();
    qc.setQueryData(['me'], user);
  };

  const login = useMutation({
    mutationFn: async (c: Credentials) => (await api.post<{ user: User }>('/auth/login', c)).data.user,
    onSuccess: startSession,
  });
  const register = useMutation({
    mutationFn: async (c: Credentials) => (await api.post<{ user: User }>('/auth/register', c)).data.user,
    onSuccess: startSession,
  });
  const logout = useMutation({
    mutationFn: async () => void (await api.post('/auth/logout')),
    onSuccess: () => startSession(null),
  });

  const value = useMemo<AuthValue>(
    () => ({
      user: me.data ?? null,
      loading: me.isLoading,
      login: async (c) => void (await login.mutateAsync(c)),
      register: async (c) => void (await register.mutateAsync(c)),
      logout: async () => void (await logout.mutateAsync()),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me.data, me.isLoading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

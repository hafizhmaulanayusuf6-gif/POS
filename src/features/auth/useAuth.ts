import * as React from 'react';
import type { Session } from '@supabase/supabase-js';
import type { LoginInput, UserProfile } from '@/services/authService';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

export interface AuthState {
  status: AuthStatus;
  session: Session | null;
  profile: UserProfile | null;
  error: string | null;
  sessionNotice: string | null;
  isSigningOut: boolean;
}

export interface AuthContextValue extends AuthState {
  isAuthenticated: boolean;
  isConfigured: boolean;
  signIn: (credentials: LoginInput) => Promise<UserProfile>;
  signOut: () => Promise<void>;
  retryProfile: () => Promise<void>;
  clearSessionNotice: () => void;
}

export const AuthContext = React.createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}

import * as React from 'react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { queryClient } from '@/lib/queryClient';
import { supabase, type TypedSupabaseClient } from '@/lib/supabase';
import {
  fetchUserProfile,
  mapAuthError,
  signInWithPassword,
  signOutSession,
  type LoginInput,
  type UserProfile,
} from '@/services/authService';
import { AuthContext, type AuthContextValue, type AuthState } from '@/features/auth/useAuth';
import { usePosStore } from '@/features/cashier/posStore';

interface AuthProviderProps {
  children: React.ReactNode;
  /** Optional injected client for automated tests; defaults to the singleton Supabase SDK client. */
  client?: TypedSupabaseClient | null;
}

const SESSION_EXPIRED_MESSAGE = 'Sesi login Anda telah berakhir. Silakan masuk kembali.';

export function AuthProvider({ children, client = supabase }: AuthProviderProps) {
  const isConfigured = Boolean(client);

  const [state, setState] = React.useState<AuthState>(() => ({
    status: client ? 'loading' : 'unauthenticated',
    session: null,
    profile: null,
    error: client
      ? null
      : 'Koneksi Supabase belum dikonfigurasi. Lengkapi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env.local.',
    sessionNotice: null,
    isSigningOut: false,
  }));

  const mountedRef = React.useRef(true);
  const requestSeqRef = React.useRef(0);
  const loadedUserIdRef = React.useRef<string | null>(null);
  const wasAuthenticatedRef = React.useRef(false);
  const isManualSignOutRef = React.useRef(false);

  const hydrateFromSession = React.useCallback(
    async (
      nextSession: Session | null,
      event: AuthChangeEvent | 'HYDRATE' | 'RETRY',
    ): Promise<void> => {
      if (!client) return;

      const seq = ++requestSeqRef.current;

      if (!nextSession?.user) {
        const expiredUnexpectedly =
          wasAuthenticatedRef.current &&
          !isManualSignOutRef.current &&
          (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED');

        loadedUserIdRef.current = null;
        wasAuthenticatedRef.current = false;
        isManualSignOutRef.current = false;
        queryClient.clear();
        usePosStore.setState({ items: [], selectedMember: null, pendingAttempt: null });

        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        setState({
          status: 'unauthenticated',
          session: null,
          profile: null,
          error: null,
          sessionNotice: expiredUnexpectedly ? SESSION_EXPIRED_MESSAGE : null,
          isSigningOut: false,
        });
        return;
      }

      const nextUserId = nextSession.user.id;

      // Avoid redundant profile fetches and loading flicker when the same user's token refreshes
      // or when signIn() already populated the profile just before SIGNED_IN fires.
      if (loadedUserIdRef.current === nextUserId && event !== 'RETRY') {
        if (!mountedRef.current || requestSeqRef.current !== seq) return;
        setState((prev) =>
          prev.profile?.id === nextUserId
            ? {
                ...prev,
                status: 'authenticated',
                session: nextSession,
                error: null,
                sessionNotice: null,
              }
            : prev,
        );
        return;
      }

      setState((prev) => ({
        ...prev,
        status: 'loading',
        session: nextSession,
        error: null,
      }));

      try {
        const profile = await fetchUserProfile(nextUserId, client);
        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        loadedUserIdRef.current = profile.id;
        wasAuthenticatedRef.current = true;

        setState({
          status: 'authenticated',
          session: nextSession,
          profile,
          error: null,
          sessionNotice: null,
          isSigningOut: false,
        });
      } catch (rawError) {
        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        const mapped = mapAuthError(rawError);

        if (mapped.code === 'UNAUTHORIZED') {
          loadedUserIdRef.current = null;
          wasAuthenticatedRef.current = false;
          queryClient.clear();
          await client.auth.signOut({ scope: 'local' }).catch(() => undefined);

          if (!mountedRef.current || requestSeqRef.current !== seq) return;
          setState({
            status: 'unauthenticated',
            session: null,
            profile: null,
            error: null,
            sessionNotice: SESSION_EXPIRED_MESSAGE,
            isSigningOut: false,
          });
          return;
        }

        if (mapped.code === 'FORBIDDEN') {
          loadedUserIdRef.current = null;
          wasAuthenticatedRef.current = false;
          queryClient.clear();
          await client.auth.signOut({ scope: 'local' }).catch(() => undefined);

          if (!mountedRef.current || requestSeqRef.current !== seq) return;
          setState({
            status: 'unauthenticated',
            session: null,
            profile: null,
            error: mapped.message,
            sessionNotice: null,
            isSigningOut: false,
          });
          return;
        }

        loadedUserIdRef.current = null;
        setState({
          status: 'error',
          session: nextSession,
          profile: null,
          error: mapped.message,
          sessionNotice: null,
          isSigningOut: false,
        });
      }
    },
    [client],
  );

  React.useEffect(() => {
    mountedRef.current = true;

    if (!client) {
      return () => {
        mountedRef.current = false;
      };
    }

    let initialResolved = false;

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'INITIAL_SESSION') {
        if (initialResolved) return;
        initialResolved = true;
      }

      // Defer profile query off Supabase's synchronous auth lock stack to avoid deadlocks.
      window.setTimeout(() => {
        if (!mountedRef.current) return;
        void hydrateFromSession(nextSession, event);
      }, 0);
    });

    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mountedRef.current || initialResolved) return;
        initialResolved = true;

        if (error) {
          const mapped = mapAuthError(error);
          loadedUserIdRef.current = null;
          wasAuthenticatedRef.current = false;
          setState({
            status: 'unauthenticated',
            session: null,
            profile: null,
            error: null,
            sessionNotice:
              mapped.code === 'UNAUTHORIZED' ? SESSION_EXPIRED_MESSAGE : mapped.message,
            isSigningOut: false,
          });
          return;
        }

        void hydrateFromSession(data.session, 'HYDRATE');
      })
      .catch((err) => {
        if (!mountedRef.current || initialResolved) return;
        initialResolved = true;
        const mapped = mapAuthError(err);
        setState({
          status: 'unauthenticated',
          session: null,
          profile: null,
          error: mapped.message,
          sessionNotice: null,
          isSigningOut: false,
        });
      });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [client, hydrateFromSession]);

  const signIn = React.useCallback(
    async (credentials: LoginInput): Promise<UserProfile> => {
      if (!client) {
        throw new Error(
          'Koneksi Supabase belum dikonfigurasi. Lengkapi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.',
        );
      }

      const seq = ++requestSeqRef.current;
      isManualSignOutRef.current = false;

      const { session, profile } = await signInWithPassword(credentials, client);

      if (mountedRef.current && requestSeqRef.current === seq) {
        loadedUserIdRef.current = profile.id;
        wasAuthenticatedRef.current = true;
        setState({
          status: 'authenticated',
          session,
          profile,
          error: null,
          sessionNotice: null,
          isSigningOut: false,
        });
      }

      return profile;
    },
    [client],
  );

  const signOut = React.useCallback(async (): Promise<void> => {
    if (!client) return;

    isManualSignOutRef.current = true;
    setState((prev) => ({ ...prev, isSigningOut: true }));

    try {
      await signOutSession(client);
    } finally {
      loadedUserIdRef.current = null;
      wasAuthenticatedRef.current = false;
      queryClient.clear();
      usePosStore.setState({ items: [], selectedMember: null, pendingAttempt: null });

      if (mountedRef.current) {
        setState({
          status: 'unauthenticated',
          session: null,
          profile: null,
          error: null,
          sessionNotice: null,
          isSigningOut: false,
        });
      }
      isManualSignOutRef.current = false;
    }
  }, [client]);

  const retryProfile = React.useCallback(async (): Promise<void> => {
    if (!client) return;
    const { data } = await client.auth.getSession();
    await hydrateFromSession(data.session, 'RETRY');
  }, [client, hydrateFromSession]);

  const clearSessionNotice = React.useCallback(() => {
    setState((prev) => (prev.sessionNotice ? { ...prev, sessionNotice: null } : prev));
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      ...state,
      isAuthenticated: state.status === 'authenticated' && Boolean(state.session && state.profile),
      isConfigured,
      signIn,
      signOut,
      retryProfile,
      clearSessionNotice,
    }),
    [state, isConfigured, signIn, signOut, retryProfile, clearSessionNotice],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

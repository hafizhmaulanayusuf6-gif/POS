import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import { usePosStore } from '@/features/cashier/posStore';
import { queryClient } from '@/lib/queryClient';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import { useUiStore } from '@/stores/uiStore';

const ADMIN_PROFILE: UserProfile = {
  id: 'aaaa1111-1111-4111-8111-111111111111',
  name: 'Rina Pemilik',
  email: 'rina.admin@toko.id',
  role: 'admin',
  created_at: '2026-12-04T00:00:00Z',
  updated_at: '2026-12-04T00:00:00Z',
};

const KASIR_PROFILE: UserProfile = {
  id: 'bbbb2222-2222-4222-8222-222222222222',
  name: 'Budi Kasir',
  email: 'budi.kasir@toko.id',
  role: 'kasir',
  created_at: '2026-12-04T00:00:00Z',
  updated_at: '2026-12-04T00:00:00Z',
};

function makeSession(profile: UserProfile): Session {
  return {
    access_token: `token-${profile.id}`,
    refresh_token: `refresh-${profile.id}`,
    token_type: 'bearer',
    expires_in: 3600,
    user: {
      id: profile.id,
      email: profile.email,
      aud: 'authenticated',
      app_metadata: {},
      user_metadata: { name: profile.name },
      created_at: profile.created_at,
    },
  } as Session;
}

type AuthListener = (event: AuthChangeEvent, session: Session | null) => void;

interface MockSupabaseHarness {
  client: TypedSupabaseClient;
  emitAuthEvent: (event: AuthChangeEvent, session: Session | null) => void;
  getSessionMock: ReturnType<typeof vi.fn>;
  signInWithPasswordMock: ReturnType<typeof vi.fn>;
  signOutMock: ReturnType<typeof vi.fn>;
  profileSingleMock: ReturnType<typeof vi.fn>;
}

function createMockSupabaseHarness(options?: {
  initialSession?: Session | null;
  pendingInitialSession?: Promise<{ data: { session: Session | null }; error: null }>;
  profilesById?: Record<string, UserProfile>;
}): MockSupabaseHarness {
  let listener: AuthListener | null = null;
  const profilesById = options?.profilesById ?? {
    [ADMIN_PROFILE.id]: ADMIN_PROFILE,
    [KASIR_PROFILE.id]: KASIR_PROFILE,
  };

  let requestedUserId = '';

  const profileSingleMock = vi.fn().mockImplementation(async () => {
    const found = profilesById[requestedUserId];
    if (!found) {
      return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
    }
    return { data: found, error: null };
  });

  const getSessionMock = vi.fn().mockImplementation(() => {
    if (options?.pendingInitialSession) return options.pendingInitialSession;
    return Promise.resolve({
      data: { session: options?.initialSession ?? null },
      error: null,
    });
  });

  const signInWithPasswordMock = vi.fn();
  const signOutMock = vi.fn().mockResolvedValue({ error: null });

  const client = {
    auth: {
      getSession: getSessionMock,
      onAuthStateChange: vi.fn().mockImplementation((cb: AuthListener) => {
        listener = cb;
        return {
          data: {
            subscription: {
              unsubscribe: vi.fn(),
            },
          },
        };
      }),
      signInWithPassword: signInWithPasswordMock,
      signOut: signOutMock,
    },
    from: vi.fn().mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockImplementation((_col: string, val: string) => {
        requestedUserId = val;
        return { single: profileSingleMock };
      }),
    })),
  } as unknown as TypedSupabaseClient;

  return {
    client,
    emitAuthEvent: (event, session) => {
      listener?.(event, session);
    },
    getSessionMock,
    signInWithPasswordMock,
    signOutMock,
    profileSingleMock,
  };
}

function renderWithAuth(client: TypedSupabaseClient, initialEntries: string[] = ['/']) {
  useUiStore.setState({
    sidebarCollapsed: false,
    mobileDrawerOpen: false,
    toasts: [],
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={client}>
        <MemoryRouter initialEntries={initialEntries}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('ZieMarket Phase 3: Authentication & Role-Based Access Control', () => {
  it('shows session loading state and does not redirect to login while hydrating', async () => {
    let resolveSession!: (val: { data: { session: Session | null }; error: null }) => void;
    const pending = new Promise<{ data: { session: Session | null }; error: null }>((resolve) => {
      resolveSession = resolve;
    });

    const harness = createMockSupabaseHarness({ pendingInitialSession: pending });
    renderWithAuth(harness.client, ['/products']);

    expect(screen.getByText(/Memeriksa sesi login/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Masuk ke ZieMarket/i })).not.toBeInTheDocument();

    resolveSession({ data: { session: null }, error: null });

    expect(
      await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i }),
    ).toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected routes to /login', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });
    renderWithAuth(harness.client, ['/users']);

    expect(
      await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password$/i)).toBeInTheDocument();
  });

  it('restores valid Admin session, displays profile identity, and grants access to admin routes', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(ADMIN_PROFILE),
    });

    renderWithAuth(harness.client, ['/users']);

    expect(await screen.findByRole('heading', { level: 1, name: 'Pengguna' })).toBeInTheDocument();
    expect(screen.getByText('Rina Pemilik')).toBeInTheDocument();

    const sidebarNav = screen.getByRole('navigation', { name: 'Navigasi utama' });
    expect(within(sidebarNav).getByRole('link', { name: /^Dashboard/i })).toBeInTheDocument();
    expect(within(sidebarNav).getByRole('link', { name: /^Produk/i })).toBeInTheDocument();
    expect(within(sidebarNav).getByRole('link', { name: /^Laporan Produk/i })).toBeInTheDocument();
    expect(within(sidebarNav).getByRole('link', { name: /^Pengguna/i })).toBeInTheDocument();
    expect(within(sidebarNav).getByRole('link', { name: /^Kasir \/ POS/i })).toBeInTheDocument();
  });

  it('restores valid Kasir session, hides admin navigation, and blocks admin-only routes', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(KASIR_PROFILE),
    });

    renderWithAuth(harness.client, ['/users']);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Akses Ditolak' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/khusus untuk peran Administrator/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Kembali ke Kasir \/ POS/i })).toHaveAttribute(
      'href',
      '/cashier',
    );

    const sidebarNav = screen.getByRole('navigation', { name: 'Navigasi utama' });
    expect(within(sidebarNav).getByRole('link', { name: /Kasir \/ POS/i })).toBeInTheDocument();
    expect(within(sidebarNav).queryByRole('link', { name: /Dashboard/i })).not.toBeInTheDocument();
    expect(within(sidebarNav).queryByRole('link', { name: /Pengguna/i })).not.toBeInTheDocument();
    expect(within(sidebarNav).queryByRole('link', { name: /Produk/i })).not.toBeInTheDocument();
  });

  it('validates login inputs and displays clear error on failed login', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });
    harness.signInWithPasswordMock.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: 'Invalid login credentials', status: 400 },
    });

    renderWithAuth(harness.client, ['/login']);

    await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i });

    // Blank submission triggers Zod validation without calling Supabase.
    fireEvent.click(screen.getByRole('button', { name: /^Masuk$/i }));
    expect(await screen.findByText(/Email wajib diisi/i)).toBeInTheDocument();
    expect(screen.getByText(/Password wajib diisi/i)).toBeInTheDocument();
    expect(harness.signInWithPasswordMock).not.toHaveBeenCalled();

    // Invalid credentials show normalized Indonesian auth error.
    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'salah@toko.id' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'password-salah' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Masuk$/i }));

    expect(
      await screen.findByText(/Email atau password salah\. Periksa kembali kredensial Anda\./i),
    ).toBeInTheDocument();
    expect(harness.signInWithPasswordMock).toHaveBeenCalledTimes(1);
  });

  it('signs in Admin successfully and navigates to Dashboard', async () => {
    const adminSession = makeSession(ADMIN_PROFILE);
    const harness = createMockSupabaseHarness({ initialSession: null });
    harness.signInWithPasswordMock.mockResolvedValue({
      data: { session: adminSession, user: adminSession.user },
      error: null,
    });

    renderWithAuth(harness.client, ['/login']);

    await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i });

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: ADMIN_PROFILE.email },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'Rahasia123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Masuk$/i }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Rina Pemilik')).toBeInTheDocument();
  });

  it('signs in Kasir who originally requested /users and lands safely on /cashier', async () => {
    const kasirSession = makeSession(KASIR_PROFILE);
    const harness = createMockSupabaseHarness({ initialSession: null });
    harness.signInWithPasswordMock.mockResolvedValue({
      data: { session: kasirSession, user: kasirSession.user },
      error: null,
    });

    renderWithAuth(harness.client, ['/users']);

    await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i });

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: KASIR_PROFILE.email },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'Kasir123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Masuk$/i }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Kasir / POS' }),
    ).toBeInTheDocument();
  });

  it('logs out authenticated user cleanly, clears POS cart state, and redirects to /login', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(ADMIN_PROFILE),
    });

    usePosStore.setState({
      items: [
        {
          productId: 1,
          name: 'Produk Sisa',
          categoryName: 'Sembako',
          price: 10_000,
          maxStock: 5,
          imageUrl: null,
          quantity: 1,
        },
      ],
      selectedMember: null,
      pendingAttempt: null,
    });

    renderWithAuth(harness.client, ['/']);

    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });

    // Open mobile drawer or topbar menu; mobile drawer button is directly clickable in JSDOM.
    fireEvent.click(screen.getByRole('button', { name: 'Buka menu navigasi' }));
    const logoutBtn = await screen.findByRole('button', { name: /^Keluar$/i });
    fireEvent.click(logoutBtn);

    await waitFor(() => {
      expect(harness.signOutMock).toHaveBeenCalledTimes(1);
    });
    expect(usePosStore.getState().items).toHaveLength(0);
    expect(
      await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i }),
    ).toBeInTheDocument();
  });

  it('handles unexpected session expiration via onAuthStateChange with notice', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(ADMIN_PROFILE),
    });

    renderWithAuth(harness.client, ['/']);
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });

    act(() => {
      harness.emitAuthEvent('SIGNED_OUT', null);
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: /Masuk ke ZieMarket/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Sesi login Anda telah berakhir\. Silakan masuk kembali\./i),
    ).toBeInTheDocument();
  });

  it('avoids duplicate profile fetch when INITIAL_SESSION arrives before getSession resolves', async () => {
    const adminSession = makeSession(ADMIN_PROFILE);
    let resolveSession!: (val: { data: { session: Session | null }; error: null }) => void;
    const pending = new Promise<{ data: { session: Session | null }; error: null }>((resolve) => {
      resolveSession = resolve;
    });

    const harness = createMockSupabaseHarness({ pendingInitialSession: pending });
    renderWithAuth(harness.client, ['/']);

    act(() => {
      harness.emitAuthEvent('INITIAL_SESSION', adminSession);
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeInTheDocument();

    resolveSession({ data: { session: adminSession }, error: null });

    await waitFor(() => {
      expect(harness.profileSingleMock).toHaveBeenCalledTimes(1);
    });
  });
});

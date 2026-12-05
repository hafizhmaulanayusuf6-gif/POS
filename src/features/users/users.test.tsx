import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import { UserFormDialog } from '@/features/users/UserFormDialog';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import {
  invokeManageUsers,
  mapManageUsersFunctionError,
  type ManagedUserProfile,
} from '@/services/userManagementService';
import * as userService from '@/services/userService';
import {
  createManagedUser,
  createUserFormSchema,
  deleteManagedUser,
  editUserFormSchema,
  listUsers,
  updateManagedUser,
} from '@/services/userService';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function makeHttpError(status: number, body: Record<string, unknown>) {
  return {
    name: 'FunctionsHttpError',
    message: 'Edge Function returned a non-2xx status code',
    context: new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  };
}

const ADMIN_USER: ManagedUserProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Admin Utama',
  email: 'admin@toko.id',
  role: 'admin',
  created_at: '2026-12-04T00:00:00Z',
  updated_at: '2026-12-04T00:00:00Z',
};

const KASIR_USER: ManagedUserProfile = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Budi Kasir',
  email: 'budi@toko.id',
  role: 'kasir',
  created_at: '2026-12-04T02:00:00Z',
  updated_at: '2026-12-04T02:00:00Z',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('User form validation schemas', () => {
  it('validates name, email, password >= 8 chars, and allowed roles', () => {
    expect(
      createUserFormSchema.safeParse({
        name: '  ',
        email: 'kasir@toko.id',
        password: 'password123',
        role: 'kasir',
      }).success,
    ).toBe(false);

    expect(
      createUserFormSchema.safeParse({
        name: 'Kasir Baru',
        email: 'bukan-email',
        password: 'password123',
        role: 'kasir',
      }).success,
    ).toBe(false);

    expect(
      createUserFormSchema.safeParse({
        name: 'Kasir Baru',
        email: 'kasir@toko.id',
        password: 'short',
        role: 'kasir',
      }).success,
    ).toBe(false);

    expect(
      editUserFormSchema.safeParse({
        name: 'Kasir Update',
        email: 'KASIR@TOKO.ID',
        role: 'admin',
      }),
    ).toMatchObject({
      success: true,
      data: {
        name: 'Kasir Update',
        email: 'kasir@toko.id',
        role: 'admin',
      },
    });
  });
});

describe('User listing & manage-users Edge Function service', () => {
  it('lists users from public.profiles with search, role filter, sort, and pagination', async () => {
    const rangeMock = vi.fn().mockResolvedValue({
      data: [KASIR_USER],
      count: 12,
      error: null,
    });

    const queryBuilder = {
      or: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: rangeMock,
    };

    const client = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(queryBuilder),
      }),
    } as unknown as TypedSupabaseClient;

    const result = await listUsers(
      { search: 'budi,()', role: 'kasir', sortBy: 'newest', page: 2, pageSize: 10 },
      client,
    );

    expect(client.from).toHaveBeenCalledWith('profiles');
    expect(queryBuilder.or).toHaveBeenCalledWith('name.ilike.%budi%,email.ilike.%budi%');
    expect(queryBuilder.eq).toHaveBeenCalledWith('role', 'kasir');
    expect(queryBuilder.order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(rangeMock).toHaveBeenCalledWith(10, 19);
    expect(result.totalCount).toBe(12);
    expect(result.items[0].email).toBe('budi@toko.id');
  });

  it('creates, updates, changes role, and deletes users via manage-users Edge Function', async () => {
    const invokeMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { success: true, user: KASIR_USER }, error: null })
      .mockResolvedValueOnce({
        data: { success: true, user: { ...KASIR_USER, role: 'admin', name: 'Budi Admin' } },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { success: true, deletedUserId: KASIR_USER.id },
        error: null,
      });

    const client = {
      functions: { invoke: invokeMock },
    } as unknown as TypedSupabaseClient;

    const created = await createManagedUser(
      {
        name: 'Budi Kasir',
        email: 'budi@toko.id',
        password: 'Password123!',
        role: 'kasir',
      },
      client,
    );
    expect(created.id).toBe(KASIR_USER.id);
    expect(invokeMock).toHaveBeenNthCalledWith(1, 'manage-users', {
      body: {
        action: 'create',
        name: 'Budi Kasir',
        email: 'budi@toko.id',
        password: 'Password123!',
        role: 'kasir',
      },
    });

    const updated = await updateManagedUser(
      KASIR_USER.id,
      { name: 'Budi Admin', email: 'budi@toko.id', role: 'admin' },
      client,
    );
    expect(updated.role).toBe('admin');
    expect(invokeMock).toHaveBeenNthCalledWith(2, 'manage-users', {
      body: {
        action: 'update',
        userId: KASIR_USER.id,
        name: 'Budi Admin',
        email: 'budi@toko.id',
        role: 'admin',
      },
    });

    const deletedId = await deleteManagedUser(KASIR_USER.id, client);
    expect(deletedId).toBe(KASIR_USER.id);
    expect(invokeMock).toHaveBeenNthCalledWith(3, 'manage-users', {
      body: {
        action: 'delete',
        userId: KASIR_USER.id,
      },
    });
  });

  it('maps HTTP 400, 401, 403, 409, and 500 Edge Function errors accurately', async () => {
    const err400 = await mapManageUsersFunctionError(
      makeHttpError(400, { success: false, error: 'Alamat email tidak valid.' }),
    );
    expect(err400).toMatchObject({ code: 'VALIDATION', message: 'Alamat email tidak valid.' });

    const err401 = await mapManageUsersFunctionError(
      makeHttpError(401, {
        success: false,
        error: 'Sesi autentikasi tidak valid atau telah berakhir.',
      }),
    );
    expect(err401).toMatchObject({
      code: 'UNAUTHORIZED',
      message: 'Sesi autentikasi tidak valid atau telah berakhir.',
    });

    const err403 = await mapManageUsersFunctionError(
      makeHttpError(403, {
        success: false,
        error: 'Hanya administrator yang diizinkan mengelola pengguna.',
      }),
    );
    expect(err403).toMatchObject({
      code: 'FORBIDDEN',
      message: 'Hanya administrator yang diizinkan mengelola pengguna.',
    });

    const err409 = await mapManageUsersFunctionError(
      makeHttpError(409, { success: false, error: 'Minimal harus ada satu akun admin.' }),
    );
    expect(err409).toMatchObject({
      code: 'CONFLICT',
      message: 'Minimal harus ada satu akun admin.',
    });

    const err500 = await mapManageUsersFunctionError(
      makeHttpError(500, {
        success: false,
        error: 'Konfigurasi server manajemen pengguna belum lengkap.',
      }),
    );
    expect(err500).toMatchObject({
      code: 'DATABASE_ERROR',
      message: 'Konfigurasi server manajemen pengguna belum lengkap.',
    });

    // Also verify invokeManageUsers propagates HTTP 409 directly from mock client.
    const client409 = {
      functions: {
        invoke: vi.fn().mockResolvedValue({
          data: null,
          error: makeHttpError(409, {
            success: false,
            error: 'Email sudah digunakan oleh akun lain.',
          }),
        }),
      },
    } as unknown as TypedSupabaseClient;

    await expect(
      invokeManageUsers(
        {
          action: 'delete',
          userId: KASIR_USER.id,
        },
        client409,
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Email sudah digunakan oleh akun lain.',
    });
  });
});

describe('UserFormDialog role confirmation, self-protection UI & /users RBAC', () => {
  it('requires explicit confirmation before changing another user role', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);

    render(
      <UserFormDialog
        open
        onOpenChange={vi.fn()}
        user={KASIR_USER}
        currentUserId={ADMIN_USER.id}
        onCreateUser={vi.fn()}
        onUpdateUser={onUpdate}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Peran \(Role\)/i), {
      target: { value: 'admin' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Perubahan/i }));

    expect(
      await screen.findByRole('heading', { name: /Konfirmasi Perubahan Peran/i }),
    ).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Ya, Ubah Peran/i }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(KASIR_USER.id, {
        name: KASIR_USER.name,
        email: KASIR_USER.email,
        role: 'admin',
      });
    });
  });

  it('disables role dropdown when Admin edits their own account', () => {
    render(
      <UserFormDialog
        open
        onOpenChange={vi.fn()}
        user={ADMIN_USER}
        currentUserId={ADMIN_USER.id}
        onCreateUser={vi.fn()}
        onUpdateUser={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/Peran \(Role\)/i)).toBeDisabled();
    expect(
      screen.getByText(/Role akun yang sedang digunakan tidak dapat diubah/i),
    ).toBeInTheDocument();
  });

  it('disables self-delete button on active Admin row and blocks Kasir from /users', async () => {
    vi.spyOn(userService, 'listUsers').mockResolvedValue({
      items: [ADMIN_USER, KASIR_USER],
      totalCount: 2,
      page: 1,
      pageSize: 10,
    });

    const adminSession = {
      access_token: 'tok-admin',
      refresh_token: 'ref-admin',
      token_type: 'bearer',
      expires_in: 3600,
      user: {
        id: ADMIN_USER.id,
        email: ADMIN_USER.email,
        aud: 'authenticated',
        app_metadata: {},
        user_metadata: {},
        created_at: ADMIN_USER.created_at,
      },
    } as Session;

    const adminClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: adminSession }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: ADMIN_USER as UserProfile, error: null }),
      }),
    } as unknown as TypedSupabaseClient;

    const { unmount } = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={adminClient}>
          <MemoryRouter initialEntries={['/users']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Pengguna' })).toBeInTheDocument();
    expect((await screen.findAllByText('Anda')).length).toBeGreaterThan(0);

    const selfDeleteBtn = screen.getByRole('button', { name: `Hapus pengguna ${ADMIN_USER.name}` });
    const otherDeleteBtn = screen.getByRole('button', { name: `Hapus pengguna ${KASIR_USER.name}` });
    expect(selfDeleteBtn).toBeDisabled();
    expect(otherDeleteBtn).not.toBeDisabled();
    unmount();

    // Verify Kasir is blocked from /users.
    const kasirSession = {
      ...adminSession,
      user: { ...adminSession.user, id: KASIR_USER.id, email: KASIR_USER.email },
    } as Session;
    const kasirClient = {
      ...adminClient,
      auth: {
        ...adminClient.auth,
        getSession: vi.fn().mockResolvedValue({ data: { session: kasirSession }, error: null }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: KASIR_USER as UserProfile, error: null }),
      }),
    } as unknown as TypedSupabaseClient;

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={kasirClient}>
          <MemoryRouter initialEntries={['/users']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Akses Ditolak' }),
    ).toBeInTheDocument();
  });
});

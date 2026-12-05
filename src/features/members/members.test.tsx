import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import { MemberFormDialog } from '@/features/members/MemberFormDialog';
import { useCreateMemberMutation } from '@/features/members/useMembers';
import { AppError } from '@/lib/errors';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import {
  createMember,
  deleteMember,
  getMemberOrderSummary,
  listMemberOrders,
  listMembers,
  memberFormSchema,
  updateMember,
} from '@/services/memberService';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

describe('Member form validation', () => {
  it('enforces required fields, trimming, length bounds, email, and phone regex', () => {
    expect(
      memberFormSchema.safeParse({
        name: '  ',
        phone: '0812345678',
        email: 'a@b.id',
        address: 'Jl. Merdeka 1',
        status: 'aktif',
      }).success,
    ).toBe(false);

    expect(
      memberFormSchema.safeParse({
        name: 'Siti',
        phone: '0812-ABC-123',
        email: 'siti@toko.id',
        address: 'Jl. Merdeka 1',
        status: 'aktif',
      }).success,
    ).toBe(false);

    expect(
      memberFormSchema.safeParse({
        name: 'Siti',
        phone: '0'.repeat(21),
        email: 'siti@toko.id',
        address: 'Jl. Merdeka 1',
        status: 'aktif',
      }).success,
    ).toBe(false);

    expect(
      memberFormSchema.safeParse({
        name: 'Siti',
        phone: '0812345678',
        email: 'bukan-email',
        address: 'Jl. Merdeka 1',
        status: 'aktif',
      }).success,
    ).toBe(false);

    expect(
      memberFormSchema.safeParse({
        name: 'Siti',
        phone: '0812345678',
        email: 'siti@toko.id',
        address: 'x'.repeat(1001),
        status: 'aktif',
      }).success,
    ).toBe(false);

    const parsed = memberFormSchema.safeParse({
      name: '  Siti Rahmawati  ',
      phone: ' +62 (812) 3456-789 ',
      email: '  SITI@TOKO.ID  ',
      address: '  Jl. Sudirman No. 12  ',
      status: 'aktif',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        name: 'Siti Rahmawati',
        phone: '+62 (812) 3456-789',
        email: 'siti@toko.id',
        address: 'Jl. Sudirman No. 12',
        status: 'aktif',
      });
    }
  });
});

describe('Member service CRUD, search, pagination, and order history', () => {
  it('fetches paginated members with search, status filter, sort, and order counts', async () => {
    const rangeMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: 7,
          name: 'Budi Santoso',
          address: 'Jl. Mawar 4',
          phone: '08123456789',
          email: 'budi@contoh.id',
          status: 'aktif',
          created_at: '2026-12-04T00:00:00Z',
          updated_at: '2026-12-04T00:00:00Z',
          orders: [{ count: 3 }],
        },
      ],
      count: 15,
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

    const result = await listMembers(
      { search: 'budi,()', status: 'aktif', sortBy: 'newest', page: 2, pageSize: 10 },
      client,
    );

    expect(queryBuilder.or).toHaveBeenCalledWith(
      'name.ilike.%budi%,phone.ilike.%budi%,email.ilike.%budi%',
    );
    expect(queryBuilder.eq).toHaveBeenCalledWith('status', 'aktif');
    expect(queryBuilder.order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(rangeMock).toHaveBeenCalledWith(10, 19);
    expect(result.totalCount).toBe(15);
    expect(result.items[0]).toMatchObject({ id: 7, name: 'Budi Santoso', ordersCount: 3 });
  });

  it('creates and updates member cleanly and maps duplicate email 23505', async () => {
    const savedRow = {
      id: 9,
      name: 'Dewi Lestari',
      address: 'Jl. Melati 9',
      phone: '08198765432',
      email: 'dewi@contoh.id',
      status: 'aktif' as const,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    };

    const clientOk = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: savedRow, error: null }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { ...savedRow, status: 'nonaktif' },
                error: null,
              }),
            }),
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    const created = await createMember(
      {
        name: 'Dewi Lestari',
        address: 'Jl. Melati 9',
        phone: '08198765432',
        email: 'dewi@contoh.id',
        status: 'aktif',
      },
      clientOk,
    );
    expect(created.id).toBe(9);

    const updated = await updateMember(
      9,
      {
        name: 'Dewi Lestari',
        address: 'Jl. Melati 9',
        phone: '08198765432',
        email: 'dewi@contoh.id',
        status: 'nonaktif',
      },
      clientOk,
    );
    expect(updated.status).toBe('nonaktif');

    const clientDup = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { code: '23505', message: 'duplicate key value violates unique constraint' },
            }),
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    await expect(
      createMember(
        {
          name: 'Dewi Duplikat',
          address: 'Jl. Melati 9',
          phone: '08198765432',
          email: 'dewi@contoh.id',
          status: 'aktif',
        },
        clientDup,
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Email member sudah terdaftar. Gunakan alamat email lain.',
    });
  });

  it('handles member delete and maps foreign key violation 23503', async () => {
    const clientOk = {
      from: vi.fn().mockReturnValue({
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    await expect(deleteMember(9, clientOk)).resolves.toBeUndefined();

    const clientFk = {
      from: vi.fn().mockReturnValue({
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            error: { code: '23503', message: 'violates foreign key constraint' },
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    await expect(deleteMember(9, clientFk)).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Member masih memiliki riwayat transaksi sehingga tidak dapat dihapus.',
    });
  });

  it('computes real member order summary and paginated order history from orders table', async () => {
    const summaryClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: [
                { total: 125000, created_at: '2026-12-05T08:30:00Z' },
                { total: 75000, created_at: '2026-12-04T06:15:00Z' },
              ],
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    const summary = await getMemberOrderSummary(7, summaryClient);
    expect(summary).toEqual({
      totalTransactions: 2,
      totalSpending: 200000,
      lastTransactionAt: '2026-12-05T08:30:00Z',
    });

    const ordersRangeMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: 101,
          invoice_number: 'INV-20261205-00101',
          total: 125000,
          paid_amount: 150000,
          created_at: '2026-12-05T08:30:00Z',
        },
      ],
      count: 6,
      error: null,
    });

    const ordersBuilder = {
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: ordersRangeMock,
    };

    const ordersClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(ordersBuilder),
      }),
    } as unknown as TypedSupabaseClient;

    const history = await listMemberOrders(7, { page: 2, pageSize: 5 }, ordersClient);
    expect(ordersRangeMock).toHaveBeenCalledWith(5, 9);
    expect(history.totalCount).toBe(6);
    expect(history.items[0].invoice_number).toBe('INV-20261205-00101');
  });

  it('maps generic Supabase query errors cleanly', async () => {
    const clientErr = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: null,
              error: { code: '42501', message: 'permission denied for table orders' },
            }),
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    await expect(getMemberOrderSummary(7, clientErr)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});

describe('Member UI dialog, query invalidation, and route access control', () => {
  it('validates fields and surfaces errors inside MemberFormDialog', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new AppError('CONFLICT', 'Email member sudah terdaftar.'));

    render(
      <MemberFormDialog open onOpenChange={vi.fn()} member={null} onSubmitMember={onSubmit} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simpan Member/i }));
    expect(await screen.findByText(/Nama member wajib diisi/i)).toBeInTheDocument();
    expect(screen.getByText(/Nomor telepon wajib diisi/i)).toBeInTheDocument();
    expect(screen.getByText(/Alamat wajib diisi/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Nama Lengkap/i), { target: { value: 'Andi Wijaya' } });
    fireEvent.change(screen.getByLabelText(/Nomor Telepon/i), { target: { value: '08123456789' } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'andi@contoh.id' } });
    fireEvent.change(screen.getByLabelText(/Alamat/i), { target: { value: 'Jl. Kenanga No. 5' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Member/i }));

    expect(await screen.findByText(/Email member sudah terdaftar/i)).toBeInTheDocument();
  });

  it('invalidates members query cache after create mutation', async () => {
    const qc = createTestQueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const client = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: {
                id: 12,
                name: 'Andi Wijaya',
                address: 'Jl. Kenanga No. 5',
                phone: '08123456789',
                email: 'andi@contoh.id',
                status: 'aktif',
                created_at: '2026-12-05T00:00:00Z',
                updated_at: '2026-12-05T00:00:00Z',
              },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useCreateMemberMutation(client), { wrapper });
    await result.current.mutateAsync({
      name: 'Andi Wijaya',
      address: 'Jl. Kenanga No. 5',
      phone: '08123456789',
      email: 'andi@contoh.id',
      status: 'aktif',
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['members'] });
    });
  });

  it('blocks Kasir from accessing /members route', async () => {
    const kasirProfile: UserProfile = {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Kasir Uji Member',
      email: 'kasir.member@example.com',
      role: 'kasir',
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    };
    const session = {
      access_token: 'tok',
      refresh_token: 'ref',
      token_type: 'bearer',
      expires_in: 3600,
      user: {
        id: kasirProfile.id,
        email: kasirProfile.email,
        aud: 'authenticated',
        app_metadata: {},
        user_metadata: {},
        created_at: kasirProfile.created_at,
      },
    } as Session;

    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: kasirProfile, error: null }),
      }),
    } as unknown as TypedSupabaseClient;

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <AuthProvider client={client}>
          <MemoryRouter initialEntries={['/members']}>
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

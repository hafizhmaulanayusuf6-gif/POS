import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import { CategoryFormDialog } from '@/features/categories/CategoryFormDialog';
import { AppError } from '@/lib/errors';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import {
  categoryFormSchema,
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '@/services/categoryService';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

describe('Category form validation & service', () => {
  it('validates required name and 255-character schema limit', () => {
    expect(categoryFormSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(categoryFormSchema.safeParse({ name: 'a'.repeat(256) }).success).toBe(false);

    const ok = categoryFormSchema.safeParse({ name: '  Sembako  ' });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.name).toBe('Sembako');
    }
  });

  it('lists categories with product counts and pagination', async () => {
    const rangeMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: 1,
          name: 'Minuman',
          created_at: '2026-12-04T00:00:00Z',
          updated_at: '2026-12-04T00:00:00Z',
          products: [{ count: 4 }],
        },
      ],
      count: 1,
      error: null,
    });
    const orderMock = vi.fn().mockReturnValue({ range: rangeMock });
    const selectMock = vi.fn().mockReturnValue({ order: orderMock });
    const client = {
      from: vi.fn().mockReturnValue({ select: selectMock }),
    } as unknown as TypedSupabaseClient;

    const result = await listCategories({ page: 1, pageSize: 10 }, client);
    expect(result.totalCount).toBe(1);
    expect(result.items[0]).toMatchObject({ id: 1, name: 'Minuman', productCount: 4 });
  });

  it('creates and updates category cleanly and maps duplicate 23505 error', async () => {
    const singleCreate = vi.fn().mockResolvedValue({
      data: {
        id: 2,
        name: 'Snack',
        created_at: '2026-12-04T00:00:00Z',
        updated_at: '2026-12-04T00:00:00Z',
      },
      error: null,
    });
    const clientOk = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({ single: singleCreate }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({ single: singleCreate }),
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    const created = await createCategory({ name: 'Snack' }, clientOk);
    expect(created.name).toBe('Snack');

    const updated = await updateCategory(2, { name: 'Snack' }, clientOk);
    expect(updated.id).toBe(2);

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

    await expect(createCategory({ name: 'Snack' }, clientDup)).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Nama kategori sudah terdaftar. Gunakan nama kategori lain.',
    });
  });

  it('maps foreign key violation (23503) when deleting category in use', async () => {
    const clientFk = {
      from: vi.fn().mockReturnValue({
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            error: { code: '23503', message: 'violates foreign key constraint' },
          }),
        }),
      }),
    } as unknown as TypedSupabaseClient;

    await expect(deleteCategory(1, clientFk)).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Kategori masih digunakan oleh produk dan tidak dapat dihapus.',
    });
  });

  it('validates and surfaces error messages inside CategoryFormDialog', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new AppError('CONFLICT', 'Nama kategori sudah terdaftar.'));

    render(
      <CategoryFormDialog
        open
        onOpenChange={vi.fn()}
        category={null}
        onSubmitCategory={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simpan Kategori/i }));
    expect(await screen.findByText(/Nama kategori wajib diisi/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Nama Kategori/i), {
      target: { value: 'Sembako' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Kategori/i }));

    expect(await screen.findByText(/Nama kategori sudah terdaftar/i)).toBeInTheDocument();
  });
});

describe('Category route access control', () => {
  it('blocks Kasir from accessing /categories', async () => {
    const kasirProfile: UserProfile = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Kasir Uji',
      email: 'kasir.uji@example.com',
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
      <QueryClientProvider client={createQueryClient()}>
        <AuthProvider client={client}>
          <MemoryRouter initialEntries={['/categories']}>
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

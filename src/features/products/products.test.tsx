import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AppRoutes } from '@/app/AppRoutes';
import { AuthProvider } from '@/features/auth/AuthContext';
import {
  useAdjustProductStockMutation,
  useCreateProductMutation,
} from '@/features/products/useProducts';
import { AppError } from '@/lib/errors';
import type { TypedSupabaseClient } from '@/lib/supabase';
import type { UserProfile } from '@/services/authService';
import {
  createProduct,
  deleteProduct,
  productCreateSchema,
  updateProduct,
} from '@/services/productService';
import { MAX_PRODUCT_IMAGE_BYTES, validateProductImageFile } from '@/services/storageService';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

describe('Product form & image validation', () => {
  it('enforces exact schema constraints on product form fields', () => {
    expect(
      productCreateSchema.safeParse({
        name: '',
        description: '',
        category_id: 1,
        price: 10000,
        initial_stock: 0,
      }).success,
    ).toBe(false);

    expect(
      productCreateSchema.safeParse({
        name: 'Beras',
        description: '',
        category_id: 0,
        price: 10000,
        initial_stock: 0,
      }).success,
    ).toBe(false);

    expect(
      productCreateSchema.safeParse({
        name: 'Beras',
        description: '',
        category_id: 1,
        price: -1,
        initial_stock: 0,
      }).success,
    ).toBe(false);

    expect(
      productCreateSchema.safeParse({
        name: 'Beras',
        description: '',
        category_id: 1,
        price: 1000.5,
        initial_stock: 0,
      }).success,
    ).toBe(false);

    expect(
      productCreateSchema.safeParse({
        name: 'Beras',
        description: 'x'.repeat(5001),
        category_id: 1,
        price: 10000,
        initial_stock: 0,
      }).success,
    ).toBe(false);

    const valid = productCreateSchema.safeParse({
      name: '  Beras Pandan Wangi 5kg  ',
      description: 'Kemasan 5 kg',
      category_id: 2,
      price: 75000,
      initial_stock: 10,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.name).toBe('Beras Pandan Wangi 5kg');
    }
  });

  it('validates product image MIME types and 2 MB limit', () => {
    expect(() => validateProductImageFile({ type: 'image/jpeg', size: 1024 })).not.toThrow();
    expect(() => validateProductImageFile({ type: 'image/png', size: 1024 })).not.toThrow();
    expect(() => validateProductImageFile({ type: 'image/webp', size: 1024 })).not.toThrow();

    expect(() => validateProductImageFile({ type: 'image/gif', size: 1024 })).toThrow(AppError);
    expect(() => validateProductImageFile({ type: 'application/pdf', size: 1024 })).toThrow(
      AppError,
    );
    expect(() =>
      validateProductImageFile({ type: 'image/png', size: MAX_PRODUCT_IMAGE_BYTES + 1 }),
    ).toThrow(AppError);
    expect(() => validateProductImageFile({ type: 'image/png', size: 0 })).toThrow(AppError);
  });
});

describe('Product service CRUD, Storage cleanup, and RPC stock rules', () => {
  it('creates product without direct stock write and applies initial_stock via adjust_product_stock RPC', async () => {
    const insertMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: {
            id: 10,
            name: 'Gula Pasir 1kg',
            description: 'Gula putih',
            category_id: 1,
            price: 17000,
            stock: 0,
            image_path: 'products/test.png',
            created_at: '2026-12-04T00:00:00Z',
            updated_at: '2026-12-04T00:00:00Z',
          },
          error: null,
        }),
      }),
    });

    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        success: true,
        product_id: 10,
        previous_stock: 0,
        quantity_change: 15,
        new_stock: 15,
        movement_type: 'restock',
      },
      error: null,
    });

    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });

    const client = {
      from: vi.fn().mockReturnValue({ insert: insertMock }),
      rpc: rpcMock,
      storage: {
        from: vi.fn().mockReturnValue({
          upload: uploadMock,
          remove: removeMock,
        }),
      },
    } as unknown as TypedSupabaseClient;

    const file = new File([new Uint8Array([1, 2, 3])], 'gula.png', { type: 'image/png' });
    const result = await createProduct(
      {
        name: 'Gula Pasir 1kg',
        description: 'Gula putih',
        category_id: 1,
        price: 17000,
        initial_stock: 15,
      },
      { imageFile: file },
      client,
    );

    expect(uploadMock).toHaveBeenCalledTimes(1);
    const insertedPayload = insertMock.mock.calls[0][0] as Record<string, unknown>;
    expect(insertedPayload).not.toHaveProperty('stock');
    expect(rpcMock).toHaveBeenCalledWith('adjust_product_stock', {
      p_product_id: 10,
      p_quantity_change: 15,
      p_movement_type: 'restock',
      p_reason: 'Stok awal produk',
    });
    expect(result.product.stock).toBe(15);
    expect(result.initialStockWarning).toBeNull();
  });

  it('cleans up uploaded Storage file if product DB insert fails', async () => {
    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });

    const client = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { code: '42501', message: 'permission denied' },
            }),
          }),
        }),
      }),
      storage: {
        from: vi.fn().mockReturnValue({
          upload: uploadMock,
          remove: removeMock,
        }),
      },
    } as unknown as TypedSupabaseClient;

    const file = new File([new Uint8Array([1, 2, 3])], 'fail.png', { type: 'image/png' });

    await expect(
      createProduct(
        {
          name: 'Produk Gagal',
          description: '',
          category_id: 1,
          price: 5000,
          initial_stock: 0,
        },
        { imageFile: file },
        client,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(removeMock).toHaveBeenCalledTimes(1);
  });

  it('updates product without touching stock column and removes old unused image after commit', async () => {
    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              id: 10,
              name: 'Gula Baru',
              description: 'Update deskripsi',
              category_id: 1,
              price: 18000,
              stock: 15,
              image_path: 'products/new.webp',
              created_at: '2026-12-04T00:00:00Z',
              updated_at: '2026-12-04T01:00:00Z',
            },
            error: null,
          }),
        }),
      }),
    });

    const selectCountMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ count: 0, error: null }),
    });

    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });

    const client = {
      from: vi.fn().mockReturnValue({
        update: updateMock,
        select: selectCountMock,
      }),
      storage: {
        from: vi.fn().mockReturnValue({
          upload: uploadMock,
          remove: removeMock,
        }),
      },
    } as unknown as TypedSupabaseClient;

    const newFile = new File([new Uint8Array([1, 2, 3])], 'new.webp', { type: 'image/webp' });
    await updateProduct(
      10,
      {
        name: 'Gula Baru',
        description: 'Update deskripsi',
        category_id: 1,
        price: 18000,
      },
      {
        currentImagePath: 'products/old.png',
        imageFile: newFile,
      },
      client,
    );

    const updatePayload = updateMock.mock.calls[0][0] as Record<string, unknown>;
    expect(updatePayload).not.toHaveProperty('stock');
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(removeMock).toHaveBeenCalledWith(['products/old.png']);
  });

  it('maps FK constraint (23503) on product delete and preserves Storage image', async () => {
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    const client = {
      from: vi.fn().mockReturnValue({
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            error: { code: '23503', message: 'violates foreign key constraint' },
          }),
        }),
      }),
      storage: {
        from: vi.fn().mockReturnValue({ remove: removeMock }),
      },
    } as unknown as TypedSupabaseClient;

    await expect(
      deleteProduct({ id: 10, image_path: 'products/sold.png' }, client),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message:
        'Produk sudah memiliki riwayat transaksi atau pergerakan stok sehingga tidak dapat dihapus.',
    });
    expect(removeMock).not.toHaveBeenCalled();
  });
});

describe('Product TanStack Query mutations & RBAC', () => {
  it('invalidates products and categories queries on create and adjusts stock via RPC', async () => {
    const qc = createTestQueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const client = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: {
                id: 5,
                name: 'Teh Botol',
                description: '',
                category_id: 1,
                price: 5000,
                stock: 0,
                image_path: null,
                created_at: '2026-12-04T00:00:00Z',
                updated_at: '2026-12-04T00:00:00Z',
              },
              error: null,
            }),
          }),
        }),
      }),
      rpc: vi.fn().mockResolvedValue({
        data: {
          success: true,
          product_id: 5,
          previous_stock: 0,
          quantity_change: 10,
          new_stock: 10,
          movement_type: 'restock',
        },
        error: null,
      }),
    } as unknown as TypedSupabaseClient;

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    const { result: createHook } = renderHook(() => useCreateProductMutation(client), { wrapper });
    await createHook.current.mutateAsync({
      input: {
        name: 'Teh Botol',
        description: '',
        category_id: 1,
        price: 5000,
        initial_stock: 0,
      },
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['products'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['categories'] });
    });

    const { result: stockHook } = renderHook(() => useAdjustProductStockMutation(client), {
      wrapper,
    });
    const res = await stockHook.current.mutateAsync({
      product_id: 5,
      quantity_change: 10,
      movement_type: 'restock',
      reason: 'Restok awal',
    });
    expect(res.new_stock).toBe(10);
  });

  it('blocks Kasir from accessing /products route', async () => {
    const kasirProfile: UserProfile = {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Kasir Uji',
      email: 'kasir.produk@example.com',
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
          <MemoryRouter initialEntries={['/products']}>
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

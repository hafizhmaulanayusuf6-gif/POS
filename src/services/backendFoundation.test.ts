import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseAppEnv } from '@/lib/env';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { createSale } from '@/services/checkoutService';
import { adjustProductStock } from '@/services/stockService';
import {
  buildProductImagePath,
  MAX_PRODUCT_IMAGE_BYTES,
  validateProductImageFile,
} from '@/services/storageService';
import { invokeManageUsers } from '@/services/userManagementService';
import type { TypedSupabaseClient } from '@/lib/supabase';

describe('Environment validation (src/lib/env.ts)', () => {
  it('marks placeholder values as unconfigured without crashing', () => {
    const config = parseAppEnv({
      VITE_SUPABASE_URL: 'https://your-project-ref.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'your-supabase-anon-key',
    });
    expect(config.isSupabaseConfigured).toBe(false);
    expect(config.appTimezone).toBe('Asia/Jakarta');
  });

  it('accepts valid Supabase URL and anon key', () => {
    const config = parseAppEnv({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.local-test-key',
    });
    expect(config.isSupabaseConfigured).toBe(true);
    expect(config.supabaseUrl).toBe('http://127.0.0.1:54321');
  });
});

describe('Centralized Supabase error normalization', () => {
  it('preserves safe Indonesian domain messages and maps stock errors', () => {
    const err = normalizeSupabaseError({
      code: 'P0001',
      message: 'Stok Beras Pandan Wangi 5 kg tidak cukup (tersisa 2).',
    });
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('INSUFFICIENT_STOCK');
    expect(err.message).toContain('tersisa 2');
  });

  it('hides raw SQL details for unexpected database failures', () => {
    const err = normalizeSupabaseError({
      code: '42P01',
      message: 'relation "public.secret_internal" does not exist at character 14',
    });
    expect(err.code).toBe('DATABASE_ERROR');
    expect(err.message).not.toContain('secret_internal');
  });

  it('maps PostgreSQL FK restriction (23503) to Indonesian integrity message', () => {
    const err = normalizeSupabaseError({ code: '23503', message: 'violates foreign key' });
    expect(err.code).toBe('CONFLICT');
    expect(err.message).toContain('tidak dapat dihapus');
  });
});

describe('Checkout RPC service wrapper', () => {
  it('rejects empty cart and oversized cart before calling Supabase RPC', async () => {
    const rpc = vi.fn();
    const fakeClient = { rpc } as unknown as TypedSupabaseClient;

    await expect(
      createSale(
        {
          items: [],
          member_id: null,
          paid_amount: 50_000,
          idempotency_key: '11111111-1111-4111-8111-111111111111',
        },
        fakeClient,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });

    const oversizedItems = Array.from({ length: 501 }, (_, idx) => ({
      product_id: idx + 1,
      quantity: 1,
    }));
    await expect(
      createSale(
        {
          items: oversizedItems,
          member_id: null,
          paid_amount: 50_000,
          idempotency_key: '11111111-1111-4111-8111-111111111111',
        },
        fakeClient,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('invokes create_sale RPC with exact expected parameter names', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: true,
        idempotent_replay: false,
        order_id: 1,
        invoice_number: 'INV-20261204-00001',
        cashier_id: 'aaaa1111-1111-4111-8111-111111111111',
        cashier_name: 'Kasir 1',
        member: null,
        total: 30_000,
        paid_amount: 50_000,
        change_amount: 20_000,
        created_at: '2026-12-04T00:00:00Z',
        items: [],
      },
      error: null,
    });
    const fakeClient = { rpc } as unknown as TypedSupabaseClient;

    const result = await createSale(
      {
        items: [{ product_id: 2, quantity: 3 }],
        member_id: null,
        paid_amount: 50_000,
        idempotency_key: '11111111-1111-4111-8111-111111111111',
      },
      fakeClient,
    );

    expect(rpc).toHaveBeenCalledWith('create_sale', {
      p_items: [{ product_id: 2, quantity: 3 }],
      p_member_id: null,
      p_paid_amount: 50_000,
      p_idempotency_key: '11111111-1111-4111-8111-111111111111',
    });
    expect(result.invoice_number).toBe('INV-20261204-00001');
  });
});

describe('Stock adjustment & manage-users & storage service wrappers', () => {
  it('rejects negative restock quantity client-side', async () => {
    const rpc = vi.fn();
    const fakeClient = { rpc } as unknown as TypedSupabaseClient;

    await expect(
      adjustProductStock(
        { product_id: 1, quantity_change: -5, movement_type: 'restock' },
        fakeClient,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('validates manage-users create password length and invokes Edge Function', async () => {
    const invoke = vi.fn().mockResolvedValue({
      data: {
        success: true,
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Kasir Baru',
          email: 'kasir@toko.id',
          role: 'kasir',
          created_at: '2026-12-04T00:00:00Z',
          updated_at: '2026-12-04T00:00:00Z',
        },
      },
      error: null,
    });
    const fakeClient = { functions: { invoke } } as unknown as TypedSupabaseClient;

    await expect(
      invokeManageUsers(
        { action: 'create', name: 'A', email: 'a@b.id', password: 'short', role: 'kasir' },
        fakeClient,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });

    const res = await invokeManageUsers(
      {
        action: 'create',
        name: 'Kasir Baru',
        email: 'kasir@toko.id',
        password: 'password123',
        role: 'kasir',
      },
      fakeClient,
    );
    expect(res.success).toBe(true);
    expect(invoke).toHaveBeenCalledWith('manage-users', {
      body: {
        action: 'create',
        name: 'Kasir Baru',
        email: 'kasir@toko.id',
        password: 'password123',
        role: 'kasir',
      },
    });
  });

  it('enforces product image MIME types and 2 MB limit', () => {
    expect(() => validateProductImageFile({ type: 'image/gif', size: 1024 })).toThrow(AppError);
    expect(() =>
      validateProductImageFile({ type: 'image/png', size: MAX_PRODUCT_IMAGE_BYTES + 1 }),
    ).toThrow(AppError);
    expect(() => validateProductImageFile({ type: 'image/webp', size: 102_400 })).not.toThrow();

    const objectPath = buildProductImagePath('image/webp', 'abc-123');
    expect(objectPath).toMatch(/^products\/\d+-abc-123\.webp$/);
  });
});

describe('Static SQL migrations & secret hygiene audit', () => {
  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const combinedSql = migrationFiles
    .map((f) => fs.readFileSync(path.join(migrationsDir, f), 'utf8'))
    .join('\n');

  it('contains all 10 ordered migrations and enables RLS on all 7 tables', () => {
    expect(migrationFiles.length).toBe(10);
    for (const table of [
      'profiles',
      'categories',
      'products',
      'members',
      'orders',
      'order_items',
      'inventory_movements',
    ]) {
      expect(combinedSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('forbids unconditional USING (true) or WITH CHECK (true) RLS policies', () => {
    expect(combinedSql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(combinedSql).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
  });

  it('pins empty search_path on every SECURITY DEFINER function', () => {
    const sqlWithoutComments = combinedSql.replace(/^\s*--.*$/gm, '');
    const definerBlocks = sqlWithoutComments.match(/SECURITY DEFINER[\s\S]{0,80}/g) ?? [];
    expect(definerBlocks.length).toBe(7);
    for (const block of definerBlocks) {
      expect(block).toContain("SET search_path = ''");
    }
  });

  it('never references SUPABASE_SERVICE_ROLE_KEY inside frontend src/', () => {
    const srcFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
          srcFiles.push(full);
        }
      }
    };
    walk(path.resolve(process.cwd(), 'src'));

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('SERVICE_ROLE_KEY');
    }
  });
});

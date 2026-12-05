/**
 * Cloud-Safe Concurrent Checkout Race-Condition Verification Harness (ZieMarket)
 *
 * Verifies the critical POS invariant on Supabase Cloud (`pjqqnjducyfqftimlxxd`):
 * when two temporary Kasir accounts simultaneously invoke `public.create_sale()`
 * for the last remaining 1 unit of a temporary product, strictly ONE transaction
 * succeeds and the other fails cleanly with an insufficient-stock error ("tidak cukup"),
 * leaving final `products.stock = 0` (never negative) and exactly 1 order.
 *
 * Safety guarantees:
 *   - Whitelists ONLY Supabase Cloud project `pjqqnjducyfqftimlxxd`.
 *   - Requires explicit opt-in: `--confirm-cloud-test` or `ZIEMARKET_ALLOW_CLOUD_TEST=true`.
 *   - Reads URL and publishable/anon key from `.env.local` without ever printing them.
 *   - Prompts interactively for Admin email and hidden Admin password (memory-only).
 *   - Uses uniquely tagged temporary category, product, and 2 temporary Kasir accounts.
 *   - Automatically deletes the losing temporary Kasir (and temp product/category if no
 *     order was created) in `finally`, and prints exact targeted IDs for removing the 1
 *     immutable test transaction via `supabase/tests/manual/cleanup_concurrency_test.sql`.
 *
 * Usage (Windows PowerShell 7 from D:\POS):
 *   node .\supabase\tests\database\checkout_concurrency.mjs --confirm-cloud-test
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const EXPECTED_PROJECT_REF = 'pjqqnjducyfqftimlxxd';
const EXPECTED_SUPABASE_URL = `https://${EXPECTED_PROJECT_REF}.supabase.co`;
const TEST_PRODUCT_PRICE = 25000;
const TEST_PAID_AMOUNT = 30000;
const INVOICE_REGEX = /^INV-[0-9]{8}-[0-9]{5,}$/;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');
const ENV_LOCAL_PATH = path.join(PROJECT_ROOT, '.env.local');

function hasCloudOptIn() {
  const hasFlag = process.argv.includes('--confirm-cloud-test');
  const hasEnv = (process.env.ZIEMARKET_ALLOW_CLOUD_TEST ?? '').trim().toLowerCase() === 'true';
  return hasFlag || hasEnv;
}

function readDotEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File .env.local tidak ditemukan di ${filePath}.`);
  }

  const map = new Map();
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx < 1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

function promptText(label) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(label, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHiddenPassword(label) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(
        new Error(
          'Input password tersembunyi membutuhkan terminal interaktif (TTY). Jalankan langsung di PowerShell 7.',
        ),
      );
      return;
    }

    process.stdout.write(label);
    const chars = [];
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    };

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          reject(new Error('Dibatalkan oleh pengguna.'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(chars.join(''));
          return;
        }
        if (ch === '\u0008' || ch === '\u007f') {
          if (chars.length > 0) chars.pop();
          continue;
        }
        if (ch >= ' ') {
          chars.push(ch);
        }
      }
    };

    stdin.on('data', onData);
  });
}

function generateStrongPassword(length = 24) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*()-_=+';
  const all = upper + lower + digits + symbols;

  const pick = (pool) => pool[crypto.randomInt(0, pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function buildRunTag() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
    pad(now.getUTCHours()),
    pad(now.getUTCMinutes()),
    pad(now.getUTCSeconds()),
  ].join('');
  return `${stamp}-${crypto.randomBytes(3).toString('hex')}`;
}

async function callManageUsers(supabaseUrl, publishableKey, adminJwt, payload) {
  const response = await fetch(`${supabaseUrl}/functions/v1/manage-users`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminJwt}`,
      apikey: publishableKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  return { status: response.status, ok: response.ok, data };
}

function makeSupabaseClient(supabaseUrl, publishableKey) {
  return createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function main() {
  if (!hasCloudOptIn()) {
    console.error('Opt-in eksplisit diperlukan sebelum menjalankan uji konkurensi ke Supabase Cloud.');
    console.error(
      'Jalankan dengan: node .\\supabase\\tests\\database\\checkout_concurrency.mjs --confirm-cloud-test',
    );
    console.error('Atau set environment variable: ZIEMARKET_ALLOW_CLOUD_TEST=true');
    process.exit(1);
  }

  const envMap = readDotEnvFile(ENV_LOCAL_PATH);
  const rawUrl = (envMap.get('VITE_SUPABASE_URL') ?? '').trim().replace(/\/+$/, '');
  const publishableKey = (
    envMap.get('VITE_SUPABASE_ANON_KEY') ??
    envMap.get('VITE_SUPABASE_PUBLISHABLE_KEY') ??
    ''
  ).trim();

  if (!rawUrl || !publishableKey) {
    throw new Error(
      'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY (atau VITE_SUPABASE_PUBLISHABLE_KEY) wajib tersedia di .env.local.',
    );
  }

  if (rawUrl !== EXPECTED_SUPABASE_URL) {
    throw new Error(
      `Target Supabase ditolak. Script ini hanya mengizinkan project ref ${EXPECTED_PROJECT_REF}.`,
    );
  }

  console.log(`Target terverifikasi: Supabase Cloud project ${EXPECTED_PROJECT_REF}`);

  const adminEmail = await promptText('Email administrator: ');
  if (!adminEmail || !adminEmail.includes('@')) {
    throw new Error('Email administrator tidak valid.');
  }
  let adminPassword = await promptHiddenPassword('Password administrator (tersembunyi): ');
  if (!adminPassword) {
    throw new Error('Password administrator wajib diisi.');
  }

  const runTag = buildRunTag();
  const categoryName = `__concurrency_cat_${runTag}__`;
  const productName = `__concurrency_prod_${runTag}__`;

  const adminClient = makeSupabaseClient(rawUrl, publishableKey);
  const kasir1Client = makeSupabaseClient(rawUrl, publishableKey);
  const kasir2Client = makeSupabaseClient(rawUrl, publishableKey);

  let adminJwt = '';
  const createdCashiers = [];
  let categoryId = null;
  let productId = null;
  let winningOrderId = null;
  let winningInvoice = null;
  let winningCashierId = null;

  try {
    // 1. Authenticate Admin and confirm role='admin'.
    const { data: adminAuth, error: adminLoginErr } = await adminClient.auth.signInWithPassword({
      email: adminEmail,
      password: adminPassword,
    });
    adminPassword = '';

    if (adminLoginErr || !adminAuth.session || !adminAuth.user) {
      throw new Error(`Login admin gagal: ${adminLoginErr?.message ?? 'sesi kosong'}`);
    }
    adminJwt = adminAuth.session.access_token;

    const { data: adminProfile, error: profileErr } = await adminClient
      .from('profiles')
      .select('id, role')
      .eq('id', adminAuth.user.id)
      .single();

    if (profileErr || !adminProfile || adminProfile.role !== 'admin') {
      throw new Error('Akun yang digunakan tidak memiliki role admin di public.profiles.');
    }

    // 2. Provision 2 isolated temporary Kasir accounts via manage-users Edge Function.
    const kasirSpecs = [
      {
        label: 'Kasir 1',
        name: `Kasir Concurrency 1 ${runTag}`,
        email: `ziemarket-concurrency-${runTag}-k1@example.com`,
        password: generateStrongPassword(24),
        client: kasir1Client,
      },
      {
        label: 'Kasir 2',
        name: `Kasir Concurrency 2 ${runTag}`,
        email: `ziemarket-concurrency-${runTag}-k2@example.com`,
        password: generateStrongPassword(24),
        client: kasir2Client,
      },
    ];

    for (const spec of kasirSpecs) {
      const res = await callManageUsers(rawUrl, publishableKey, adminJwt, {
        action: 'create',
        name: spec.name,
        email: spec.email,
        password: spec.password,
        role: 'kasir',
      });
      if (res.status !== 201 || !res.data?.user?.id) {
        throw new Error(
          `Gagal membuat ${spec.label} uji (HTTP ${res.status}): ${res.data?.error ?? 'tidak diketahui'}`,
        );
      }
      const userId = res.data.user.id;
      createdCashiers.push({ id: userId, email: spec.email, label: spec.label });

      const { error: loginErr } = await spec.client.auth.signInWithPassword({
        email: spec.email,
        password: spec.password,
      });
      spec.password = '';
      if (loginErr) {
        throw new Error(`Login ${spec.label} uji gagal: ${loginErr.message}`);
      }
    }

    // 3. Create 1 temporary category and 1 temporary product with stock = 1.
    const { data: catData, error: catErr } = await adminClient
      .from('categories')
      .insert({ name: categoryName })
      .select('id')
      .single();

    if (catErr || !catData) {
      throw new Error(`Gagal membuat kategori uji: ${catErr?.message ?? 'kosong'}`);
    }
    categoryId = catData.id;

    const { data: prodData, error: prodErr } = await adminClient
      .from('products')
      .insert({
        name: productName,
        description: 'Produk uji konkurensi otomatis ZieMarket',
        category_id: categoryId,
        price: TEST_PRODUCT_PRICE,
        stock: 1,
      })
      .select('id, stock')
      .single();

    if (prodErr || !prodData) {
      throw new Error(`Gagal membuat produk uji: ${prodErr?.message ?? 'kosong'}`);
    }
    productId = prodData.id;

    console.log(
      `[SETUP] Run tag ${runTag}: kategori #${categoryId}, produk #${productId} (stok=1), dan 2 kasir sementara siap.`,
    );

    // 4. Fire 2 simultaneous create_sale RPC calls for the single remaining unit.
    const [res1, res2] = await Promise.all([
      kasir1Client.rpc('create_sale', {
        p_items: [{ product_id: productId, quantity: 1 }],
        p_member_id: null,
        p_paid_amount: TEST_PAID_AMOUNT,
        p_idempotency_key: crypto.randomUUID(),
      }),
      kasir2Client.rpc('create_sale', {
        p_items: [{ product_id: productId, quantity: 1 }],
        p_member_id: null,
        p_paid_amount: TEST_PAID_AMOUNT,
        p_idempotency_key: crypto.randomUUID(),
      }),
    ]);

    const outcomes = [
      { cashier: createdCashiers[0], response: res1 },
      { cashier: createdCashiers[1], response: res2 },
    ];
    const successes = outcomes.filter((o) => !o.response.error);
    const failures = outcomes.filter((o) => Boolean(o.response.error));

    if (successes.length > 0) {
      winningOrderId = Number(successes[0].response.data?.order_id ?? 0) || null;
      winningInvoice = successes[0].response.data?.invoice_number ?? null;
      winningCashierId = successes[0].cashier.id;
    }

    console.log('[RESULT] Hasil eksekusi paralel:', {
      successCount: successes.length,
      failureCount: failures.length,
      winningInvoice,
      failureMessage: failures[0]?.response?.error?.message ?? null,
    });

    // 5. Assert exact 1 success, 1 insufficient-stock failure, stock = 0, and 1 order.
    if (successes.length !== 1 || failures.length !== 1) {
      throw new Error(
        `Harus tepat 1 transaksi berhasil dan 1 gagal, didapat berhasil=${successes.length}, gagal=${failures.length}.`,
      );
    }

    const winPayload = successes[0].response.data;
    if (
      !winPayload ||
      winPayload.success !== true ||
      winPayload.idempotent_replay !== false ||
      !INVOICE_REGEX.test(String(winPayload.invoice_number ?? '')) ||
      Number(winPayload.total) !== TEST_PRODUCT_PRICE ||
      Number(winPayload.change_amount) !== TEST_PAID_AMOUNT - TEST_PRODUCT_PRICE
    ) {
      throw new Error(`Payload transaksi pemenang tidak sesuai: ${JSON.stringify(winPayload)}`);
    }

    const failureMsg = failures[0].response.error?.message ?? '';
    if (!/tidak cukup/i.test(failureMsg)) {
      throw new Error(
        `Pesan error transaksi yang gagal tidak mengindikasikan stok tidak cukup: "${failureMsg}"`,
      );
    }

    const { data: finalProd, error: prodCheckErr } = await adminClient
      .from('products')
      .select('id, stock')
      .eq('id', productId)
      .single();

    if (prodCheckErr || !finalProd) {
      throw new Error(`Gagal memverifikasi stok akhir produk: ${prodCheckErr?.message ?? 'kosong'}`);
    }
    if (finalProd.stock !== 0) {
      throw new Error(`Stok akhir harus 0 (tidak boleh negatif atau tersisa), didapat ${finalProd.stock}.`);
    }

    const { data: itemsForProd, error: itemsErr } = await adminClient
      .from('order_items')
      .select('id, order_id, quantity')
      .eq('product_id', productId);

    if (itemsErr || !itemsForProd || itemsForProd.length !== 1) {
      throw new Error(
        `Harus tepat 1 baris order_items untuk produk uji, didapat ${itemsForProd?.length ?? 0}.`,
      );
    }
    if (Number(itemsForProd[0].order_id) !== winningOrderId || Number(itemsForProd[0].quantity) !== 1) {
      throw new Error('Data order_items tidak cocok dengan transaksi pemenang.');
    }

    const { data: movsForProd, error: movErr } = await adminClient
      .from('inventory_movements')
      .select('id, quantity_change, movement_type, related_order_id, user_id')
      .eq('product_id', productId);

    if (
      movErr ||
      !movsForProd ||
      movsForProd.length !== 1 ||
      movsForProd[0].movement_type !== 'sale' ||
      movsForProd[0].quantity_change !== -1 ||
      Number(movsForProd[0].related_order_id) !== winningOrderId
    ) {
      throw new Error('Ledger inventory_movements tidak sesuai untuk transaksi pemenang.');
    }

    console.log(
      `\nPASS: checkout_concurrency.mjs (1 transaksi berhasil ${winningInvoice}, 1 ditolak stok tidak cukup, stok akhir = 0, tidak ada overselling).`,
    );
  } finally {
    const remainingCashiers = [];

    // Attempt automatic cleanup of temporary Kasir accounts via manage-users.
    // The losing Kasir has 0 orders and is removed immediately. The winning Kasir is
    // protected by ON DELETE RESTRICT until the test order is removed via manual SQL.
    for (const cashier of createdCashiers) {
      if (!adminJwt) {
        remainingCashiers.push(cashier);
        continue;
      }
      try {
        const delRes = await callManageUsers(rawUrl, publishableKey, adminJwt, {
          action: 'delete',
          userId: cashier.id,
        });
        if (delRes.ok) {
          console.log(`[CLEANUP] ${cashier.label} (${cashier.email}) dihapus otomatis.`);
        } else {
          remainingCashiers.push(cashier);
        }
      } catch {
        remainingCashiers.push(cashier);
      }
    }

    // If no order was created (aborted before checkout), remove temp product and category now.
    let productCleaned = false;
    let categoryCleaned = false;
    if (!winningOrderId) {
      if (productId) {
        const { error: delProdErr } = await adminClient
          .from('products')
          .delete()
          .eq('id', productId);
        if (!delProdErr) {
          productCleaned = true;
          console.log(`[CLEANUP] Produk uji #${productId} dihapus otomatis.`);
        }
      }
      if (categoryId) {
        const { error: delCatErr } = await adminClient
          .from('categories')
          .delete()
          .eq('id', categoryId);
        if (!delCatErr) {
          categoryCleaned = true;
          console.log(`[CLEANUP] Kategori uji #${categoryId} dihapus otomatis.`);
        }
      }
    }

    const needsManualCleanup =
      Boolean(winningOrderId) ||
      remainingCashiers.length > 0 ||
      (Boolean(productId) && !productCleaned) ||
      (Boolean(categoryId) && !categoryCleaned);

    if (needsManualCleanup) {
      const winnerRecord =
        remainingCashiers.find((c) => c.id === winningCashierId) ?? remainingCashiers[0] ?? null;
      console.log('\n[MANUAL CLEANUP DIPERLUKAN]');
      console.log(
        'Karena orders dan inventory_movements bersifat immutable untuk client (ON DELETE RESTRICT),',
      );
      console.log(
        'jalankan supabase/tests/manual/cleanup_concurrency_test.sql di Supabase SQL Editor dengan nilai berikut:',
      );
      console.log(`  v_run_tag          := '${runTag}';`);
      console.log(`  v_order_id         := ${winningOrderId ?? 'NULL'}; -- ${winningInvoice ?? 'tanpa invoice'}`);
      console.log(`  v_product_id       := ${productId ?? 'NULL'}; -- ${productName}`);
      console.log(`  v_category_id      := ${categoryId ?? 'NULL'}; -- ${categoryName}`);
      console.log(
        `  v_winning_kasir_id := '${winnerRecord?.id ?? '00000000-0000-0000-0000-000000000000'}'::UUID; -- ${winnerRecord?.email ?? 'tidak ada'}`,
      );
    }

    await Promise.allSettled([
      adminClient.auth.signOut(),
      kasir1Client.auth.signOut(),
      kasir2Client.auth.signOut(),
    ]);
    adminPassword = '';
    adminJwt = '';
  }
}

main().catch((err) => {
  console.error(`\nFAIL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

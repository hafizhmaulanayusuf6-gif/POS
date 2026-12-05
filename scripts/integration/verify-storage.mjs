/**
 * Live Cloud Storage API Integration Test (ZieMarket)
 *
 * Verifies Supabase Storage bucket `product-images` end-to-end via the real HTTP
 * Storage API (not direct SQL DML on storage.objects):
 *   1. Admin uploads a valid 1x1 PNG (image/png) -> succeeds and public URL is reachable
 *   2. Temporary Kasir uploads a valid PNG -> rejected by Storage RLS
 *   3. Admin uploads a disallowed MIME type (text/plain) -> rejected by bucket policy
 *   4. Admin uploads an oversized PNG (> 2 MB) -> rejected by 2 MB file_size_limit
 *   5. Admin deletes the uploaded test PNG -> succeeds
 *
 * Safety guarantees:
 *   - Whitelists ONLY Supabase Cloud project `pjqqnjducyfqftimlxxd`.
 *   - Requires explicit opt-in: `--confirm-cloud-test` or `ZIEMARKET_ALLOW_CLOUD_TEST=true`.
 *   - Reads URL and publishable/anon key from `.env.local` without ever printing them.
 *   - Prompts interactively for Admin email and hidden Admin password (never logged/written).
 *   - Cleans up uploaded test files and temporary Kasir account in `finally`.
 *
 * Usage (Windows PowerShell 7 from D:\POS):
 *   node .\scripts\integration\verify-storage.mjs --confirm-cloud-test
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const EXPECTED_PROJECT_REF = 'pjqqnjducyfqftimlxxd';
const EXPECTED_SUPABASE_URL = `https://${EXPECTED_PROJECT_REF}.supabase.co`;
const STORAGE_BUCKET = 'product-images';
const MAX_ALLOWED_BYTES = 2 * 1024 * 1024; // 2 MB

// Valid 67-byte 1x1 transparent PNG.
const VALID_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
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
    console.error('Opt-in eksplisit diperlukan sebelum menjalankan uji Storage ke Supabase Cloud.');
    console.error(
      'Jalankan dengan: node .\\scripts\\integration\\verify-storage.mjs --confirm-cloud-test',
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

  console.log(`Target terverifikasi: Supabase Cloud project ${EXPECTED_PROJECT_REF} (bucket: ${STORAGE_BUCKET})`);

  const adminEmail = await promptText('Email administrator: ');
  if (!adminEmail || !adminEmail.includes('@')) {
    throw new Error('Email administrator tidak valid.');
  }
  let adminPassword = await promptHiddenPassword('Password administrator (tersembunyi): ');
  if (!adminPassword) {
    throw new Error('Password administrator wajib diisi.');
  }

  const runTag = buildRunTag();
  const adminClient = makeSupabaseClient(rawUrl, publishableKey);
  const kasirClient = makeSupabaseClient(rawUrl, publishableKey);

  let adminJwt = '';
  let tempKasirId = null;
  const tempKasirEmail = `ziemarket-storage-${runTag}-kasir@example.com`;
  let tempKasirPassword = generateStrongPassword(24);
  const uploadedPaths = new Set();

  const results = [];
  const recordPass = (name, detail) => {
    results.push({ name, passed: true, detail });
    console.log(`[PASS] ${name}: ${detail}`);
  };

  try {
    // Authenticate Admin and confirm role='admin'.
    const { data: adminAuth, error: adminLoginError } = await adminClient.auth.signInWithPassword({
      email: adminEmail,
      password: adminPassword,
    });
    adminPassword = '';

    if (adminLoginError || !adminAuth.session || !adminAuth.user) {
      throw new Error(`Login admin gagal: ${adminLoginError?.message ?? 'sesi kosong'}`);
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

    // Create temporary Kasir via deployed manage-users Edge Function.
    const createKasirRes = await callManageUsers(rawUrl, publishableKey, adminJwt, {
      action: 'create',
      name: `Kasir Uji Storage ${runTag}`,
      email: tempKasirEmail,
      password: tempKasirPassword,
      role: 'kasir',
    });

    if (createKasirRes.status !== 201 || !createKasirRes.data?.user?.id) {
      throw new Error(
        `Gagal membuat akun kasir uji via manage-users (HTTP ${createKasirRes.status}): ${createKasirRes.data?.error ?? 'tidak diketahui'}`,
      );
    }
    tempKasirId = createKasirRes.data.user.id;

    const { error: kasirLoginErr } = await kasirClient.auth.signInWithPassword({
      email: tempKasirEmail,
      password: tempKasirPassword,
    });
    tempKasirPassword = '';

    if (kasirLoginErr) {
      throw new Error(`Login kasir uji gagal: ${kasirLoginErr.message}`);
    }

    // Test 1: Admin uploads valid 1x1 PNG -> must succeed + public URL reachable.
    const adminValidPath = `products/test-storage-${runTag}-admin.png`;
    const { error: adminUploadErr } = await adminClient.storage
      .from(STORAGE_BUCKET)
      .upload(adminValidPath, VALID_PNG_BUFFER, {
        contentType: 'image/png',
        upsert: false,
      });

    if (adminUploadErr) {
      throw new Error(`Test 1 gagal (Admin upload PNG valid ditolak): ${adminUploadErr.message}`);
    }
    uploadedPaths.add(adminValidPath);

    const { data: publicUrlData } = adminClient.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(adminValidPath);

    const publicFetch = await fetch(publicUrlData.publicUrl);
    if (!publicFetch.ok) {
      throw new Error(
        `Test 1 gagal (Public URL tidak dapat diakses, HTTP ${publicFetch.status}).`,
      );
    }
    recordPass('Test 1 - Admin upload PNG valid', `upload sukses & public read HTTP ${publicFetch.status}`);

    // Test 2: Kasir attempts to upload valid PNG -> must be rejected by RLS.
    const kasirPath = `products/test-storage-${runTag}-kasir.png`;
    const { error: kasirUploadErr } = await kasirClient.storage
      .from(STORAGE_BUCKET)
      .upload(kasirPath, VALID_PNG_BUFFER, {
        contentType: 'image/png',
        upsert: false,
      });

    if (!kasirUploadErr) {
      uploadedPaths.add(kasirPath);
      throw new Error('Test 2 gagal: Kasir seharusnya ditolak mengunggah ke product-images.');
    }
    recordPass('Test 2 - Kasir upload ditolak', kasirUploadErr.message);

    // Test 3: Admin uploads disallowed MIME type (text/plain) -> must be rejected.
    const badMimePath = `products/test-storage-${runTag}-disallowed.txt`;
    const { error: badMimeErr } = await adminClient.storage
      .from(STORAGE_BUCKET)
      .upload(badMimePath, Buffer.from('disallowed mime test', 'utf8'), {
        contentType: 'text/plain',
        upsert: false,
      });

    if (!badMimeErr) {
      uploadedPaths.add(badMimePath);
      throw new Error('Test 3 gagal: MIME text/plain seharusnya ditolak oleh bucket.');
    }
    recordPass('Test 3 - MIME non-gambar ditolak', badMimeErr.message);

    // Test 4: Admin uploads oversized PNG (> 2 MB) -> must be rejected.
    const oversizedPath = `products/test-storage-${runTag}-oversized.png`;
    const oversizedBuffer = Buffer.alloc(MAX_ALLOWED_BYTES + 1024, 0);
    VALID_PNG_BUFFER.copy(oversizedBuffer, 0);

    const { error: oversizedErr } = await adminClient.storage
      .from(STORAGE_BUCKET)
      .upload(oversizedPath, oversizedBuffer, {
        contentType: 'image/png',
        upsert: false,
      });

    if (!oversizedErr) {
      uploadedPaths.add(oversizedPath);
      throw new Error('Test 4 gagal: File > 2 MB seharusnya ditolak oleh file_size_limit.');
    }
    recordPass('Test 4 - File > 2 MB ditolak', oversizedErr.message);

    // Test 5: Admin deletes uploaded test PNG -> must succeed.
    const { data: removedFiles, error: deleteErr } = await adminClient.storage
      .from(STORAGE_BUCKET)
      .remove([adminValidPath]);

    if (deleteErr || !removedFiles || removedFiles.length !== 1) {
      throw new Error(
        `Test 5 gagal (Admin hapus file uji gagal): ${deleteErr?.message ?? 'tidak ada objek terhapus'}`,
      );
    }
    uploadedPaths.delete(adminValidPath);
    recordPass('Test 5 - Admin hapus file uji', `objek ${adminValidPath} dihapus via Storage API`);

    console.log(`\nPASS: verify-storage.mjs (${results.length}/5 skenario Storage HTTP berhasil).`);
  } finally {
    const cleanupWarnings = [];

    if (uploadedPaths.size > 0) {
      const remainingList = [...uploadedPaths];
      try {
        const { error: rmErr } = await adminClient.storage
          .from(STORAGE_BUCKET)
          .remove(remainingList);
        if (rmErr) {
          cleanupWarnings.push(
            `Gagal menghapus file uji Storage otomatis (${rmErr.message}). Hapus manual di Dashboard Storage -> ${STORAGE_BUCKET}: ${remainingList.join(', ')}`,
          );
        } else {
          uploadedPaths.clear();
          console.log('[CLEANUP] Sisa objek uji di Storage berhasil dihapus.');
        }
      } catch (err) {
        cleanupWarnings.push(
          `Gagal menghapus file uji Storage (${err instanceof Error ? err.message : String(err)}). Path: ${remainingList.join(', ')}`,
        );
      }
    }

    if (tempKasirId && adminJwt) {
      try {
        const delRes = await callManageUsers(rawUrl, publishableKey, adminJwt, {
          action: 'delete',
          userId: tempKasirId,
        });
        if (delRes.ok) {
          console.log(`[CLEANUP] Akun kasir uji (${tempKasirEmail}) berhasil dihapus.`);
        } else {
          cleanupWarnings.push(
            `Gagal menghapus akun kasir uji via manage-users (HTTP ${delRes.status}). Hapus manual user UID ${tempKasirId} (${tempKasirEmail}) di Supabase Dashboard -> Authentication -> Users.`,
          );
        }
      } catch (err) {
        cleanupWarnings.push(
          `Gagal menghapus akun kasir uji (${err instanceof Error ? err.message : String(err)}). UID: ${tempKasirId} (${tempKasirEmail}).`,
        );
      }
    }

    await Promise.allSettled([adminClient.auth.signOut(), kasirClient.auth.signOut()]);
    adminPassword = '';
    tempKasirPassword = '';
    adminJwt = '';

    if (cleanupWarnings.length > 0) {
      console.warn('\n[CLEANUP WARNING] Diperlukan pembersihan manual:');
      for (const msg of cleanupWarnings) {
        console.warn(`- ${msg}`);
      }
    }
  }
}

main().catch((err) => {
  console.error(`\nFAIL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

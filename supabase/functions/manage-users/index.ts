import { createClient } from 'npm:@supabase/supabase-js@2';

type UserRole = 'admin' | 'kasir';

interface CreateUserPayload {
  action: 'create';
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

interface UpdateUserPayload {
  action: 'update';
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  password?: string;
}

interface DeleteUserPayload {
  action: 'delete';
  userId: string;
}

type ManageUsersRequest = CreateUserPayload | UpdateUserPayload | DeleteUserPayload;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function isValidRole(value: unknown): value is UserRole {
  return value === 'admin' || value === 'kasir';
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveRuntimeApiKey(jsonEnvName: string, legacyEnvName: string): string | null {
  const rawJson = Deno.env.get(jsonEnvName);
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const defaultKey = parsed.default;
        if (typeof defaultKey === 'string' && defaultKey.trim().length > 0) {
          return defaultKey.trim();
        }
      }
    } catch {
      // Ignore malformed JSON without logging any credential value.
    }
  }

  const legacy = Deno.env.get(legacyEnvName);
  if (typeof legacy === 'string' && legacy.trim().length > 0) {
    return legacy.trim();
  }

  return null;
}

function mapAdminError(message: string): { status: number; message: string } {
  const lower = message.toLowerCase();
  if (lower.includes('minimal harus ada satu akun admin')) {
    return { status: 409, message: 'Minimal harus ada satu akun admin.' };
  }
  if (lower.includes('already been registered') || lower.includes('duplicate key')) {
    return { status: 409, message: 'Email sudah digunakan oleh akun lain.' };
  }
  if (lower.includes('foreign key') || lower.includes('violates foreign key')) {
    return {
      status: 409,
      message: 'Akun sudah tercatat pada riwayat transaksi atau stok dan tidak dapat dihapus.',
    };
  }
  return { status: 400, message: 'Operasi manajemen akun gagal diproses.' };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Metode HTTP tidak didukung.' }, 405);
  }

  const supabaseUrl = normalizeText(Deno.env.get('SUPABASE_URL'));
  const supabasePublishableKey = resolveRuntimeApiKey(
    'SUPABASE_PUBLISHABLE_KEYS',
    'SUPABASE_ANON_KEY',
  );

  if (!supabaseUrl || !supabasePublishableKey) {
    return jsonResponse(
      { success: false, error: 'Konfigurasi server manajemen pengguna belum lengkap.' },
      500,
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse(
      { success: false, error: 'Token autentikasi tidak ditemukan.' },
      401,
    );
  }

  // Caller-scoped client validates the JWT and queries caller's own profile under RLS.
  const callerClient = createClient(supabaseUrl, supabasePublishableKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user: caller },
    error: authError,
  } = await callerClient.auth.getUser();

  if (authError || !caller) {
    return jsonResponse(
      { success: false, error: 'Sesi autentikasi tidak valid atau telah berakhir.' },
      401,
    );
  }

  const { data: callerProfile, error: profileError } = await callerClient
    .from('profiles')
    .select('id, role')
    .eq('id', caller.id)
    .single();

  if (profileError || !callerProfile || callerProfile.role !== 'admin') {
    return jsonResponse(
      { success: false, error: 'Hanya administrator yang diizinkan mengelola pengguna.' },
      403,
    );
  }

  let body: Partial<ManageUsersRequest>;
  try {
    body = (await req.json()) as Partial<ManageUsersRequest>;
  } catch {
    return jsonResponse({ success: false, error: 'Format body JSON tidak valid.' }, 400);
  }

  if (!body || typeof body !== 'object' || typeof body.action !== 'string') {
    return jsonResponse({ success: false, error: 'Aksi manajemen pengguna wajib diisi.' }, 400);
  }

  // Privileged credentials are resolved and initialized strictly after caller JWT + DB admin verification.
  const supabaseSecretKey = resolveRuntimeApiKey(
    'SUPABASE_SECRET_KEYS',
    'SUPABASE_SERVICE_ROLE_KEY',
  );
  if (!supabaseSecretKey) {
    return jsonResponse(
      { success: false, error: 'Konfigurasi server manajemen pengguna belum lengkap.' },
      500,
    );
  }

  const adminClient = createClient(supabaseUrl, supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (body.action === 'create') {
    const name = normalizeText(body.name);
    const email = normalizeText(body.email).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const role = body.role;

    if (name.length < 1 || name.length > 255) {
      return jsonResponse(
        { success: false, error: 'Nama pengguna wajib diisi (maksimal 255 karakter).' },
        400,
      );
    }
    if (!EMAIL_REGEX.test(email) || email.length > 255) {
      return jsonResponse({ success: false, error: 'Alamat email tidak valid.' }, 400);
    }
    if (password.length < 8 || password.length > 255) {
      return jsonResponse(
        { success: false, error: 'Password wajib diisi minimal 8 karakter.' },
        400,
      );
    }
    if (!isValidRole(role)) {
      return jsonResponse({ success: false, error: 'Peran pengguna tidak valid.' }, 400);
    }

    const { data: createdAuth, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    });

    if (createError || !createdAuth.user) {
      const mapped = mapAdminError(createError?.message ?? '');
      return jsonResponse({ success: false, error: mapped.message }, mapped.status);
    }

    // Trigger creates default 'kasir' profile; apply authoritative role and name explicitly.
    const { data: updatedProfile, error: updateProfileError } = await adminClient
      .from('profiles')
      .update({ name, email, role })
      .eq('id', createdAuth.user.id)
      .select('id, name, email, role, created_at, updated_at')
      .single();

    if (updateProfileError || !updatedProfile) {
      // Roll back Auth user so no orphaned account remains without a valid profile.
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      const mapped = mapAdminError(updateProfileError?.message ?? '');
      return jsonResponse({ success: false, error: mapped.message }, mapped.status);
    }

    return jsonResponse({ success: true, user: updatedProfile }, 201);
  }

  if (body.action === 'update') {
    const userId = normalizeText(body.userId);
    const name = normalizeText(body.name);
    const email = normalizeText(body.email).toLowerCase();
    const role = body.role;
    const password = typeof body.password === 'string' ? body.password : '';

    if (!UUID_REGEX.test(userId)) {
      return jsonResponse({ success: false, error: 'ID pengguna tidak valid.' }, 400);
    }
    if (name.length < 1 || name.length > 255) {
      return jsonResponse(
        { success: false, error: 'Nama pengguna wajib diisi (maksimal 255 karakter).' },
        400,
      );
    }
    if (!EMAIL_REGEX.test(email) || email.length > 255) {
      return jsonResponse({ success: false, error: 'Alamat email tidak valid.' }, 400);
    }
    if (!isValidRole(role)) {
      return jsonResponse({ success: false, error: 'Peran pengguna tidak valid.' }, 400);
    }
    if (password.length > 0 && (password.length < 8 || password.length > 255)) {
      return jsonResponse(
        { success: false, error: 'Password baru minimal 8 karakter.' },
        400,
      );
    }
    if (userId === caller.id && role !== 'admin') {
      return jsonResponse(
        { success: false, error: 'Role akun admin yang sedang digunakan tidak dapat diubah.' },
        409,
      );
    }

    // Update profile first so database last-admin trigger validates before Auth mutation.
    const { data: updatedProfile, error: updateProfileError } = await adminClient
      .from('profiles')
      .update({ name, email, role })
      .eq('id', userId)
      .select('id, name, email, role, created_at, updated_at')
      .single();

    if (updateProfileError || !updatedProfile) {
      const mapped = mapAdminError(updateProfileError?.message ?? '');
      return jsonResponse({ success: false, error: mapped.message }, mapped.status);
    }

    const authUpdatePayload: {
      email: string;
      email_confirm: boolean;
      user_metadata: { name: string };
      password?: string;
    } = {
      email,
      email_confirm: true,
      user_metadata: { name },
    };

    // Preserve existing password when password field is left blank.
    if (password.length > 0) {
      authUpdatePayload.password = password;
    }

    const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(
      userId,
      authUpdatePayload,
    );

    if (authUpdateError) {
      const mapped = mapAdminError(authUpdateError.message);
      return jsonResponse({ success: false, error: mapped.message }, mapped.status);
    }

    return jsonResponse({ success: true, user: updatedProfile }, 200);
  }

  if (body.action === 'delete') {
    const userId = normalizeText(body.userId);
    if (!UUID_REGEX.test(userId)) {
      return jsonResponse({ success: false, error: 'ID pengguna tidak valid.' }, 400);
    }
    if (userId === caller.id) {
      return jsonResponse(
        { success: false, error: 'Akun yang sedang digunakan tidak dapat dihapus.' },
        409,
      );
    }

    // Delete Auth user; CASCADE triggers public.guard_profile_mutations() last-admin check
    // and RESTRICT foreign keys protect orders and inventory_movements audit trails.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteError) {
      const mapped = mapAdminError(deleteError.message);
      return jsonResponse({ success: false, error: mapped.message }, mapped.status);
    }

    return jsonResponse({ success: true, deletedUserId: userId }, 200);
  }

  return jsonResponse({ success: false, error: 'Aksi manajemen pengguna tidak dikenal.' }, 400);
});

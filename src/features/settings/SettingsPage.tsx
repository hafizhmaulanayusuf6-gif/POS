import * as React from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, Info, Loader2, Printer, RotateCcw, Store, User } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { appEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { formatJakartaDateTime } from '@/lib/format';
import {
  ownProfileNameSchema,
  updateOwnProfileName,
  type OwnProfileNameInput,
} from '@/services/authService';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { useUiStore } from '@/stores/uiStore';

export function SettingsPage() {
  const { profile, retryProfile } = useAuth();
  const addToast = useUiStore((state) => state.addToast);

  const receiptShowCashierName = usePreferencesStore((s) => s.receiptShowCashierName);
  const receiptShowFooterNote = usePreferencesStore((s) => s.receiptShowFooterNote);
  const setReceiptShowCashierName = usePreferencesStore((s) => s.setReceiptShowCashierName);
  const setReceiptShowFooterNote = usePreferencesStore((s) => s.setReceiptShowFooterNote);
  const resetPreferences = usePreferencesStore((s) => s.resetPreferences);

  const [profileError, setProfileError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<OwnProfileNameInput>({
    resolver: zodResolver(ownProfileNameSchema),
    defaultValues: {
      name: profile?.name ?? '',
    },
  });

  React.useEffect(() => {
    if (profile) {
      reset({ name: profile.name });
    }
  }, [profile, reset]);

  const onSubmitProfile = async (values: OwnProfileNameInput) => {
    if (!profile) return;
    setProfileError(null);

    try {
      const updated = await updateOwnProfileName(profile.id, values);
      reset({ name: updated.name });
      await retryProfile();
      addToast({
        title: 'Profil diperbarui',
        description: `Nama tampilan Anda diubah menjadi "${updated.name}".`,
        variant: 'success',
      });
    } catch (err) {
      setProfileError(
        err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal memperbarui nama profil.',
      );
    }
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Pengaturan"
        description="Kelola profil pengguna aktif, preferensi cetak struk perangkat ini, dan lihat konfigurasi operasional ZieMarket."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Active User Profile + Local Receipt Preferences */}
        <div className="space-y-5 lg:col-span-7">
          {/* C. Active User Profile (Real DB update on public.profiles.name) */}
          <Card>
            <CardHeader>
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <User className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Profil Pengguna Aktif</CardTitle>
                  <CardDescription>
                    Perbarui nama tampilan Anda pada tabel profil. Perubahan email dan peran tetap
                    dikelola melalui menu Pengguna.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent>
              {profileError && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs sm:text-sm text-danger"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{profileError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmitProfile)} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="settings-profile-name"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Nama Tampilan
                  </label>
                  <Input
                    id="settings-profile-name"
                    maxLength={255}
                    disabled={isSubmitting || !profile}
                    aria-invalid={Boolean(errors.name)}
                    {...register('name')}
                  />
                  {errors.name && (
                    <p role="alert" className="mt-1.5 text-xs text-danger">
                      {errors.name.message}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-ink-muted">Email</span>
                    <div className="flex min-h-[40px] items-center rounded-lg border border-border bg-canvas px-3 text-sm text-ink-muted">
                      <span className="truncate">{profile?.email ?? '-'}</span>
                    </div>
                  </div>
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-ink-muted">Peran</span>
                    <div className="flex min-h-[40px] items-center justify-between rounded-lg border border-border bg-canvas px-3">
                      <Badge variant="accent">
                        {profile?.role === 'admin' ? 'Administrator' : 'Kasir'}
                      </Badge>
                      <Link
                        to="/users"
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Kelola akun
                      </Link>
                    </div>
                  </div>
                </div>

                {profile && (
                  <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                    Terakhir diperbarui: {formatJakartaDateTime(profile.updated_at)} WIB
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <Button type="submit" disabled={isSubmitting || !isDirty || !profile}>
                    {isSubmitting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <span>Simpan Nama Profil</span>
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* B. Local Device Receipt Preferences */}
          <Card>
            <CardHeader>
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink">
                  <Printer className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Preferensi Cetak Struk (Perangkat Ini)</CardTitle>
                  <CardDescription>
                    Pengaturan tampilan cetak struk thermal 80mm yang disimpan secara lokal di
                    browser perangkat kasir ini.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              <label
                htmlFor="pref-show-cashier"
                className="flex items-start justify-between gap-4 rounded-lg border border-border bg-canvas p-3.5"
              >
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-ink">
                    Tampilkan nama kasir pada struk
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-muted">
                    Menampilkan baris nama kasir yang memproses transaksi pada struk cetak.
                  </span>
                </div>
                <input
                  id="pref-show-cashier"
                  type="checkbox"
                  checked={receiptShowCashierName}
                  onChange={(event) => {
                    setReceiptShowCashierName(event.target.checked);
                    addToast({
                      title: 'Preferensi struk disimpan',
                      description: 'Pengaturan cetak diterapkan pada perangkat ini.',
                      variant: 'info',
                    });
                  }}
                  className="mt-1 size-4 shrink-0 accent-accent"
                />
              </label>

              <label
                htmlFor="pref-show-footer"
                className="flex items-start justify-between gap-4 rounded-lg border border-border bg-canvas p-3.5"
              >
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-ink">
                    Tampilkan pesan terima kasih di bagian bawah struk
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-muted">
                    Mencetak kalimat penutup standar pada bagian akhir struk pembayaran.
                  </span>
                </div>
                <input
                  id="pref-show-footer"
                  type="checkbox"
                  checked={receiptShowFooterNote}
                  onChange={(event) => {
                    setReceiptShowFooterNote(event.target.checked);
                    addToast({
                      title: 'Preferensi struk disimpan',
                      description: 'Pengaturan cetak diterapkan pada perangkat ini.',
                      variant: 'info',
                    });
                  }}
                  className="mt-1 size-4 shrink-0 accent-accent"
                />
              </label>

              <div className="flex justify-end pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    resetPreferences();
                    addToast({
                      title: 'Preferensi dikembalikan ke bawaan',
                      variant: 'info',
                    });
                  }}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Reset ke Bawaan</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Read-Only Operational & Application Profile */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader>
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <Store className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Profil Aplikasi &amp; Operasional</CardTitle>
                  <CardDescription>
                    Konfigurasi aktif yang digunakan seluruh transaksi, invoice, dan laporan.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-3 text-sm">
              <dl className="divide-y divide-border rounded-lg border border-border bg-canvas">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <dt className="text-xs text-ink-muted">Nama Aplikasi</dt>
                  <dd className="font-semibold text-ink">{appEnv.appName}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <dt className="text-xs text-ink-muted">Zona Waktu Bisnis</dt>
                  <dd className="font-mono text-xs font-medium text-ink">
                    {appEnv.appTimezone} (WIB)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <dt className="text-xs text-ink-muted">Mata Uang</dt>
                  <dd className="font-mono text-xs font-medium text-ink">IDR (Integer Rupiah)</dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <dt className="text-xs text-ink-muted">Format Waktu</dt>
                  <dd className="font-mono text-xs font-medium text-ink">DD/MM/YYYY HH:mm WIB</dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <dt className="text-xs text-ink-muted">Status Backend</dt>
                  <dd>
                    <Badge variant={appEnv.isSupabaseConfigured ? 'success' : 'warning'}>
                      {appEnv.isSupabaseConfigured ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                          Terhubung
                        </span>
                      ) : (
                        'Belum dikonfigurasi'
                      )}
                    </Badge>
                  </dd>
                </div>
              </dl>

              <div
                role="note"
                className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-subtle/60 px-3.5 py-3 text-xs leading-relaxed text-ink-muted"
              >
                <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  Pengaturan global toko (seperti alamat toko pada header struk atau batas stok
                  rendah kustom) belum memiliki tabel database khusus pada skema saat ini dan
                  dijadwalkan sebagai pengembangan lanjutan agar tersinkronisasi aman antar
                  perangkat.
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

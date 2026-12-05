import * as React from 'react';
import { Loader2, Search, UserCheck, UserRound, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePosActiveMembersQuery } from '@/features/cashier/usePosQueries';
import type { PosActiveMember } from '@/services/checkoutService';

interface MemberSelectorProps {
  selectedMember: PosActiveMember | null;
  onSelectMember: (member: PosActiveMember | null) => void;
  disabled?: boolean;
}

export function MemberSelector({
  selectedMember,
  onSelectMember,
  disabled = false,
}: MemberSelectorProps) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const membersQuery = usePosActiveMembersQuery(debouncedSearch, pickerOpen);
  const members = membersQuery.data ?? [];

  if (selectedMember) {
    return (
      <div className="rounded-lg border border-accent-border bg-accent-soft/45 px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <UserCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{selectedMember.name}</p>
              <p className="truncate font-mono text-[11px] text-ink-muted tabular-nums">
                {selectedMember.phone}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelectMember(null)}
            aria-label="Hapus pilihan member"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-ink disabled:opacity-50"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
          <UserRound className="size-3.5" aria-hidden="true" />
          <span>Pelanggan: Pembeli umum</span>
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => setPickerOpen((prev) => !prev)}
          className="h-8 min-h-[34px] px-2.5 text-xs"
        >
          {pickerOpen ? 'Tutup' : 'Pilih Member'}
        </Button>
      </div>

      {pickerOpen && (
        <div className="rounded-lg border border-border bg-canvas p-2.5 space-y-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari member aktif"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Cari nama atau no. telepon member aktif..."
              disabled={disabled}
              className="flex min-h-[38px] w-full rounded-md border border-border-strong/70 bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted/80 focus-visible:border-accent"
            />
          </div>

          <div className="max-h-40 overflow-y-auto rounded-md border border-border bg-surface">
            {membersQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-ink-muted">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                <span>Memuat member aktif...</span>
              </div>
            ) : membersQuery.isError ? (
              <p className="px-3 py-3 text-xs text-danger">
                Gagal memuat daftar member aktif.
              </p>
            ) : members.length === 0 ? (
              <p className="px-3 py-3 text-xs text-ink-muted">
                {debouncedSearch
                  ? 'Member aktif tidak ditemukan.'
                  : 'Belum ada member berstatus aktif.'}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {members.map((member) => (
                  <li key={member.id}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        onSelectMember(member);
                        setPickerOpen(false);
                        setSearchInput('');
                        setDebouncedSearch('');
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-surface-subtle"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium text-ink">
                          {member.name}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-ink-muted tabular-nums">
                          {member.phone}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold text-accent">
                        Pilih
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

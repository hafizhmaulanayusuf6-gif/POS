import { cn } from '@/lib/utils';

interface BrandMarkProps {
  collapsed?: boolean;
  className?: string;
}

export function BrandMark({ collapsed = false, className }: BrandMarkProps) {
  return (
    <div className={cn('flex items-center gap-2.5 min-w-0', className)}>
      <div
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white font-semibold tracking-tight shadow-[0_1px_2px_rgba(22,101,75,0.28)]"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M5 6.5h14L7 17.5h12" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <span className="block truncate text-[15px] font-bold tracking-[-0.02em] text-ink leading-tight">
            ZieMarket
          </span>
          <span className="block truncate text-[11px] font-medium text-ink-muted leading-tight mt-0.5">
            POS &amp; Manajemen Toko
          </span>
        </div>
      )}
    </div>
  );
}

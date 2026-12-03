import * as React from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, meta, actions, className }: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="text-[clamp(1.375rem,1.8vw,1.625rem)] font-semibold tracking-[-0.02em] text-ink leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-[65ch] text-sm text-ink-muted leading-relaxed">{description}</p>
        )}
        {meta && <div className="mt-1.5 text-xs text-ink-muted">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

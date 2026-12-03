import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface StateCardProps {
  variant: 'empty' | 'error';
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function StateCard({
  variant,
  title,
  description,
  actionLabel,
  onAction,
  className,
}: StateCardProps) {
  const isError = variant === 'error';
  const Icon = isError ? AlertCircle : Inbox;

  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border px-5 py-8 text-center',
        isError
          ? 'border-danger-border bg-danger-soft/50 text-ink'
          : 'border-dashed border-border-strong/50 bg-surface-subtle/50 text-ink',
        className,
      )}
    >
      <div
        className={cn(
          'mb-3 flex size-11 items-center justify-center rounded-xl border',
          isError
            ? 'border-danger-border bg-surface text-danger'
            : 'border-border bg-surface text-ink-muted',
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-xs sm:text-sm text-ink-muted leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <Button
          variant={isError ? 'outline' : 'secondary'}
          size="sm"
          onClick={onAction}
          className="mt-4"
        >
          {isError && <RefreshCw className="size-3.5" aria-hidden="true" />}
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

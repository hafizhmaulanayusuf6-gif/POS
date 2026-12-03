import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/lib/utils';
import type { ToastVariant } from '@/types/domain';

const variantStyles: Record<ToastVariant, { container: string; icon: typeof Info }> = {
  info: {
    container: 'border-border bg-surface text-ink',
    icon: Info,
  },
  success: {
    container: 'border-success-border bg-success-soft text-success',
    icon: CheckCircle2,
  },
  warning: {
    container: 'border-warning-border bg-warning-soft text-warning',
    icon: TriangleAlert,
  },
  danger: {
    container: 'border-danger-border bg-danger-soft text-danger',
    icon: AlertCircle,
  },
};

export function ToastViewport() {
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifikasi"
      className="fixed bottom-20 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 md:bottom-5"
    >
      {toasts.map((toast) => {
        const style = variantStyles[toast.variant];
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'flex items-start gap-3 rounded-xl border p-3.5 shadow-md',
              style.container,
            )}
          >
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs opacity-90">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="-mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-md opacity-75 hover:opacity-100"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

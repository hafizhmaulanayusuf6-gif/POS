import * as React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { BrandMark } from '@/components/layout/BrandMark';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Keep error boundary silent in production logs without exposing sensitive state.
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false });
    window.location.assign('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-dvh w-full items-center justify-center bg-canvas px-4 py-10 text-ink">
          <div
            role="alert"
            className="w-full max-w-md rounded-xl border border-danger-border bg-surface p-6 text-center"
          >
            <div className="mb-4 flex justify-center">
              <BrandMark />
            </div>
            <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl border border-danger-border bg-danger-soft text-danger">
              <AlertCircle className="size-5" aria-hidden="true" />
            </div>
            <h1 className="text-base font-bold text-ink">Terjadi kesalahan pada tampilan</h1>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-ink-muted">
              Halaman tidak dapat ditampilkan untuk sementara. Muat ulang halaman atau kembali ke
              beranda untuk melanjutkan.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button variant="primary" onClick={this.handleReload}>
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>Muat Ulang</span>
              </Button>
              <Button variant="outline" onClick={this.handleGoHome}>
                <span>Kembali ke Beranda</span>
              </Button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

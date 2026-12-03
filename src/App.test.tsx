import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from '@/app/AppRoutes';
import { queryClient } from '@/lib/queryClient';
import { useUiStore } from '@/stores/uiStore';

function renderApp(initialEntries: string[] = ['/']) {
  useUiStore.setState({
    sidebarCollapsed: false,
    mobileDrawerOpen: false,
    previewRole: 'admin',
    dashboardViewState: 'preview',
    toasts: [],
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ZieMarket Phase 1 Shell & Dashboard', () => {
  it('renders dashboard focal metrics, preview notice, and navigation', () => {
    renderApp(['/']);

    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText(/Pratinjau UI Fase 1:/i)).toBeInTheDocument();
    expect(screen.getByText(/Omzet Hari Ini/i)).toBeInTheDocument();
    expect(screen.getByText(/Pergerakan Omzet 7 Hari Terakhir/i)).toBeInTheDocument();
  });

  it('switches between loading, empty, error, and preview UI states', () => {
    renderApp(['/']);

    fireEvent.click(screen.getByRole('button', { name: 'Memuat' }));
    expect(screen.getByText(/Memuat ringkasan operasional toko/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Kosong' }));
    expect(screen.getByText(/Belum ada transaksi tercatat/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Gagal Muat' }));
    expect(screen.getByText(/Ringkasan toko gagal dimuat/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Coba Lagi' }));
    expect(screen.getAllByText(/INV-20261203-00105/i).length).toBeGreaterThan(0);
  });

  it('filters recent transactions and opens receipt preview dialog', () => {
    renderApp(['/']);

    const search = screen.getByRole('searchbox', { name: /Cari transaksi terbaru/i });
    fireEvent.change(search, { target: { value: '00104' } });
    expect(screen.getAllByText('INV-20261203-00104').length).toBeGreaterThan(0);

    const receiptButtons = screen.getAllByRole('button', {
      name: /Lihat struk INV-20261203-00104/i,
    });
    fireEvent.click(receiptButtons[0]);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Struk Pembayaran \(Pratinjau\)/i)).toBeInTheDocument();
  });

  it('redirects kasir preview role to /cashier roadmap view', () => {
    useUiStore.setState({ previewRole: 'kasir' });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Kasir / POS' })).toBeInTheDocument();
    expect(screen.getByText(/Belum Diintegrasikan/i)).toBeInTheDocument();
  });
});

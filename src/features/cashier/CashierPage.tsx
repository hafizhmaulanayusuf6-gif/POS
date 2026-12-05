import * as React from 'react';
import { ShoppingBag } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { CartPanel } from '@/features/cashier/CartPanel';
import { CheckoutPaymentDialog } from '@/features/cashier/CheckoutPaymentDialog';
import { ProductCatalogPanel } from '@/features/cashier/ProductCatalogPanel';
import { SaleReceiptDialog } from '@/features/cashier/SaleReceiptDialog';
import { calculateCartSummary, usePosStore } from '@/features/cashier/posStore';
import { useCreateSaleMutation, usePosCatalogQuery } from '@/features/cashier/usePosQueries';
import { useCategoryOptionsQuery } from '@/features/categories/useCategories';
import { AppError } from '@/lib/errors';
import { formatIdr, formatNumber } from '@/lib/format';
import { isAmbiguousCheckoutError, mapCheckoutError } from '@/services/checkoutService';
import type { ProductWithCategory } from '@/services/productService';
import { useUiStore } from '@/stores/uiStore';
import type { CreateSaleResult } from '@/types/database.types';

const POS_PAGE_SIZE = 12;

export function CashierPage() {
  const addToast = useUiStore((state) => state.addToast);

  const items = usePosStore((s) => s.items);
  const selectedMember = usePosStore((s) => s.selectedMember);
  const pendingAttempt = usePosStore((s) => s.pendingAttempt);
  const addItem = usePosStore((s) => s.addItem);
  const incrementItem = usePosStore((s) => s.incrementItem);
  const decrementItem = usePosStore((s) => s.decrementItem);
  const removeItem = usePosStore((s) => s.removeItem);
  const setSelectedMember = usePosStore((s) => s.setSelectedMember);
  const clearCart = usePosStore((s) => s.clearCart);
  const beginCheckoutAttempt = usePosStore((s) => s.beginCheckoutAttempt);
  const markAttemptAmbiguous = usePosStore((s) => s.markAttemptAmbiguous);
  const markAttemptDefinitiveFailure = usePosStore((s) => s.markAttemptDefinitiveFailure);
  const completeCheckoutSuccess = usePosStore((s) => s.completeCheckoutSuccess);
  const abandonPendingAttempt = usePosStore((s) => s.abandonPendingAttempt);
  const syncCatalogSnapshots = usePosStore((s) => s.syncCatalogSnapshots);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<number | null>(null);
  const [page, setPage] = React.useState(1);

  const [mobileCartOpen, setMobileCartOpen] = React.useState(false);
  const [paymentDialogOpen, setPaymentDialogOpen] = React.useState(false);
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] = React.useState<CreateSaleResult | null>(null);
  const [abandonConfirmOpen, setAbandonConfirmOpen] = React.useState(false);

  // Synchronous ref guard prevents rapid double-clicks before React re-renders.
  const inFlightRef = React.useRef(false);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const categoriesQuery = useCategoryOptionsQuery();
  const catalogQuery = usePosCatalogQuery({
    search: debouncedSearch,
    categoryId: selectedCategoryId,
    stockFilter: 'all',
    page,
    pageSize: POS_PAGE_SIZE,
  });
  const createSaleMutation = useCreateSaleMutation();

  const products = React.useMemo(() => catalogQuery.data?.items ?? [], [catalogQuery.data?.items]);
  const totalCount = catalogQuery.data?.totalCount ?? 0;

  React.useEffect(() => {
    if (products.length > 0) {
      syncCatalogSnapshots(products);
    }
  }, [products, syncCatalogSnapshots]);

  const cartQuantities = React.useMemo(() => {
    const map = new Map<number, number>();
    for (const item of items) {
      map.set(item.productId, item.quantity);
    }
    return map;
  }, [items]);

  const { totalUnits, subtotal } = calculateCartSummary(items);
  const isLocked =
    pendingAttempt?.status === 'submitting' ||
    pendingAttempt?.status === 'ambiguous_network_error';

  function notifyIfBlocked(result: { ok: boolean; reason?: string }) {
    if (!result.ok && result.reason) {
      addToast({
        title: 'Tidak dapat mengubah keranjang',
        description: result.reason,
        variant: 'warning',
      });
    }
  }

  function handleAddProduct(product: ProductWithCategory) {
    const res = addItem(product);
    notifyIfBlocked(res);
  }

  async function executeCheckout(payload: {
    items: Array<{ product_id: number; quantity: number }>;
    member_id: number | null;
    paid_amount: number;
  }) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setCheckoutError(null);

    try {
      const attemptStart = beginCheckoutAttempt(payload);
      if (!attemptStart.ok) {
        setCheckoutError(attemptStart.reason);
        return;
      }

      const result = await createSaleMutation.mutateAsync({
        items: attemptStart.attempt.payload.items,
        member_id: attemptStart.attempt.payload.member_id,
        paid_amount: attemptStart.attempt.payload.paid_amount,
        idempotency_key: attemptStart.attempt.idempotencyKey,
      });

      completeCheckoutSuccess();
      setPaymentDialogOpen(false);
      setMobileCartOpen(false);
      setCompletedReceipt(result);

      addToast({
        title: `Transaksi ${result.invoice_number} berhasil`,
        description: result.idempotent_replay
          ? 'Transaksi dipulihkan secara aman tanpa duplikasi.'
          : `Total ${formatIdr(result.total)} telah tercatat.`,
        variant: 'success',
      });
    } catch (rawErr) {
      const mapped = mapCheckoutError(rawErr);
      setCheckoutError(mapped.message);

      if (isAmbiguousCheckoutError(mapped)) {
        markAttemptAmbiguous(mapped.message);
      } else {
        markAttemptDefinitiveFailure(mapped.message);
        if (mapped instanceof AppError && mapped.code === 'INSUFFICIENT_STOCK') {
          void catalogQuery.refetch();
        }
      }
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleConfirmPayment(paidAmount: number) {
    await executeCheckout({
      items: items.map((item) => ({
        product_id: item.productId,
        quantity: item.quantity,
      })),
      member_id: selectedMember?.id ?? null,
      paid_amount: paidAmount,
    });
  }

  async function handleRetryAmbiguous() {
    if (!pendingAttempt) return;
    await executeCheckout(pendingAttempt.payload);
  }

  function openPaymentDialog() {
    setCheckoutError(null);
    setPaymentDialogOpen(true);
  }

  const cartPanelNode = (
    <CartPanel
      items={items}
      selectedMember={selectedMember}
      pendingAttempt={pendingAttempt}
      onSelectMember={(member) => notifyIfBlocked(setSelectedMember(member))}
      onIncrement={(id) => notifyIfBlocked(incrementItem(id))}
      onDecrement={(id) => notifyIfBlocked(decrementItem(id))}
      onRemove={(id) => notifyIfBlocked(removeItem(id))}
      onClearCart={() => notifyIfBlocked(clearCart())}
      onProceedToPayment={openPaymentDialog}
      onRetryAmbiguous={() => {
        setPaymentDialogOpen(true);
        void handleRetryAmbiguous();
      }}
      onAbandonAmbiguous={() => setAbandonConfirmOpen(true)}
    />
  );

  return (
    <div className="flex flex-col gap-5 pb-20 lg:pb-0">
      <PageHeader
        title="Kasir / POS"
        description="Pilih produk ke keranjang, pilih member opsional, lalu proses checkout atomik melalui RPC database."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Product Catalog */}
        <div className="lg:col-span-7 xl:col-span-8">
          <ProductCatalogPanel
            search={searchInput}
            onSearchChange={setSearchInput}
            selectedCategoryId={selectedCategoryId}
            onCategoryChange={(id) => {
              setSelectedCategoryId(id);
              setPage(1);
            }}
            categories={categoriesQuery.data ?? []}
            products={products}
            totalCount={totalCount}
            page={page}
            pageSize={POS_PAGE_SIZE}
            onPageChange={setPage}
            isLoading={catalogQuery.isLoading}
            isError={catalogQuery.isError}
            errorMessage={
              catalogQuery.error instanceof Error ? catalogQuery.error.message : undefined
            }
            onRetry={() => void catalogQuery.refetch()}
            onResetFilters={() => {
              setSearchInput('');
              setDebouncedSearch('');
              setSelectedCategoryId(null);
              setPage(1);
            }}
            cartQuantities={cartQuantities}
            isLocked={isLocked}
            onAddProduct={handleAddProduct}
          />
        </div>

        {/* Right: Sticky Desktop Cart */}
        <aside
          aria-label="Panel keranjang belanja"
          className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-[76px]"
        >
          <Card className="max-h-[calc(100dvh-96px)] overflow-hidden">{cartPanelNode}</Card>
        </aside>
      </div>

      {/* Mobile Floating Cart Bar */}
      <div className="fixed inset-x-0 bottom-16 z-20 border-t border-border bg-surface/95 px-4 py-2.5 backdrop-blur-xs md:bottom-0 lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-ink-muted tabular-nums">
              {formatNumber(totalUnits)} unit di keranjang
            </p>
            <p className="font-mono text-sm font-bold text-accent tabular-nums">
              {formatIdr(subtotal)}
            </p>
          </div>
          <Button size="md" onClick={() => setMobileCartOpen(true)}>
            <ShoppingBag className="size-4" aria-hidden="true" />
            <span>Keranjang ({formatNumber(totalUnits)})</span>
          </Button>
        </div>
      </div>

      {/* Mobile Cart Sheet */}
      <Sheet open={mobileCartOpen} onOpenChange={setMobileCartOpen}>
        <SheetContent side="right" title="Keranjang Belanja ZieMarket" className="w-[min(92vw,380px)]">
          <div className="h-full pt-10">{cartPanelNode}</div>
        </SheetContent>
      </Sheet>

      {/* Payment Confirmation Dialog */}
      <CheckoutPaymentDialog
        open={paymentDialogOpen}
        onOpenChange={(nextOpen) => {
          setPaymentDialogOpen(nextOpen);
          if (!nextOpen) setCheckoutError(null);
        }}
        items={items}
        selectedMember={selectedMember}
        pendingAttempt={pendingAttempt}
        errorMessage={checkoutError}
        onConfirmPayment={handleConfirmPayment}
        onRetryAmbiguous={handleRetryAmbiguous}
      />

      {/* Real Printable Sale Receipt Dialog */}
      <SaleReceiptDialog
        receipt={completedReceipt}
        onNewTransaction={() => {
          setCompletedReceipt(null);
          setCheckoutError(null);
        }}
      />

      {/* Explicit Confirmation before abandoning an unresolved network attempt */}
      <ConfirmDialog
        open={abandonConfirmOpen}
        onOpenChange={setAbandonConfirmOpen}
        title="Batalkan Kunci Transaksi Belum Terkonfirmasi?"
        description="Hanya batalkan apabila Anda sudah memastikan transaksi sebelumnya belum tercatat di riwayat transaksi. Jika ragu, pilih Coba Lagi Transaksi agar sistem menggunakan kunci idempotensi yang sama."
        confirmLabel="Ya, Batalkan Kunci"
        cancelLabel="Kembali"
        variant="danger"
        onConfirm={() => {
          abandonPendingAttempt();
          setCheckoutError(null);
          setAbandonConfirmOpen(false);
        }}
      />
    </div>
  );
}

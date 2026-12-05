import { create } from 'zustand';
import {
  buildCheckoutPayloadSignature,
  type CheckoutPayloadCore,
  type PosActiveMember,
} from '@/services/checkoutService';
import type { ProductWithCategory } from '@/services/productService';

export interface PosCartItem {
  productId: number;
  name: string;
  categoryName: string;
  price: number;
  maxStock: number;
  imageUrl: string | null;
  quantity: number;
}

export type PendingAttemptStatus = 'submitting' | 'ambiguous_network_error' | 'failed';

export interface PendingCheckoutAttempt {
  idempotencyKey: string;
  payloadSignature: string;
  payload: CheckoutPayloadCore;
  status: PendingAttemptStatus;
  lastError: string | null;
  startedAt: string;
}

export interface CartMutationResult {
  ok: boolean;
  reason?: string;
}

interface PosStoreState {
  items: PosCartItem[];
  selectedMember: PosActiveMember | null;
  pendingAttempt: PendingCheckoutAttempt | null;
  addItem: (product: ProductWithCategory) => CartMutationResult;
  incrementItem: (productId: number) => CartMutationResult;
  decrementItem: (productId: number) => CartMutationResult;
  setItemQuantity: (productId: number, quantity: number) => CartMutationResult;
  removeItem: (productId: number) => CartMutationResult;
  setSelectedMember: (member: PosActiveMember | null) => CartMutationResult;
  clearCart: () => CartMutationResult;
  /**
   * Prepares or reuses an idempotency key for a checkout payload.
   * - Reuses the existing key when retrying the exact same payload.
   * - Blocks creating a new payload while an ambiguous network error is unresolved.
   * - Generates a new UUID when submitting a clean new payload.
   */
  beginCheckoutAttempt: (
    payload: CheckoutPayloadCore,
    generateKey?: () => string,
  ) =>
    | { ok: true; attempt: PendingCheckoutAttempt; isRetry: boolean }
    | { ok: false; reason: string };
  markAttemptAmbiguous: (errorMessage: string) => void;
  markAttemptDefinitiveFailure: (errorMessage: string) => void;
  completeCheckoutSuccess: () => void;
  abandonPendingAttempt: () => void;
  syncCatalogSnapshots: (products: ProductWithCategory[]) => void;
}

const LOCKED_BY_AMBIGUOUS_MSG =
  'Masih ada transaksi yang statusnya belum terkonfirmasi karena gangguan jaringan. Coba ulangi transaksi tersebut atau batalkan secara eksplisit terlebih dahulu.';

const LOCKED_BY_SUBMITTING_MSG = 'Transaksi sedang diproses. Mohon tunggu hingga selesai.';

function isCartLocked(attempt: PendingCheckoutAttempt | null): string | null {
  if (!attempt) return null;
  if (attempt.status === 'submitting') return LOCKED_BY_SUBMITTING_MSG;
  if (attempt.status === 'ambiguous_network_error') return LOCKED_BY_AMBIGUOUS_MSG;
  return null;
}

export function calculateCartSummary(items: PosCartItem[]): {
  totalLines: number;
  totalUnits: number;
  subtotal: number;
} {
  let totalUnits = 0;
  let subtotal = 0;
  for (const item of items) {
    totalUnits += item.quantity;
    subtotal += item.price * item.quantity;
  }
  return {
    totalLines: items.length,
    totalUnits,
    subtotal,
  };
}

export const usePosStore = create<PosStoreState>((set, get) => ({
  items: [],
  selectedMember: null,
  pendingAttempt: null,

  addItem: (product) => {
    const lockReason = isCartLocked(get().pendingAttempt);
    if (lockReason) return { ok: false, reason: lockReason };

    if (product.stock <= 0) {
      return { ok: false, reason: `Stok ${product.name} sedang habis.` };
    }

    const existing = get().items.find((item) => item.productId === product.id);
    if (existing) {
      if (existing.quantity >= product.stock) {
        return {
          ok: false,
          reason: `Jumlah ${product.name} sudah mencapai batas stok tersedia (${product.stock} unit).`,
        };
      }
      set((state) => ({
        items: state.items.map((item) =>
          item.productId === product.id
            ? {
                ...item,
                name: product.name,
                categoryName: product.categoryName,
                price: product.price,
                maxStock: product.stock,
                imageUrl: product.imageUrl,
                quantity: item.quantity + 1,
              }
            : item,
        ),
        // Clear any definitive failed attempt when cart payload changes.
        pendingAttempt:
          state.pendingAttempt?.status === 'failed' ? null : state.pendingAttempt,
      }));
      return { ok: true };
    }

    set((state) => ({
      items: [
        ...state.items,
        {
          productId: product.id,
          name: product.name,
          categoryName: product.categoryName,
          price: product.price,
          maxStock: product.stock,
          imageUrl: product.imageUrl,
          quantity: 1,
        },
      ],
      pendingAttempt: state.pendingAttempt?.status === 'failed' ? null : state.pendingAttempt,
    }));
    return { ok: true };
  },

  incrementItem: (productId) => {
    const lockReason = isCartLocked(get().pendingAttempt);
    if (lockReason) return { ok: false, reason: lockReason };

    const target = get().items.find((item) => item.productId === productId);
    if (!target) return { ok: false, reason: 'Produk tidak ada di keranjang.' };

    if (target.quantity >= target.maxStock) {
      return {
        ok: false,
        reason: `Stok ${target.name} hanya tersisa ${target.maxStock} unit.`,
      };
    }

    set((state) => ({
      items: state.items.map((item) =>
        item.productId === productId ? { ...item, quantity: item.quantity + 1 } : item,
      ),
      pendingAttempt: state.pendingAttempt?.status === 'failed' ? null : state.pendingAttempt,
    }));
    return { ok: true };
  },

  decrementItem: (productId) => {
    const lockReason = isCartLocked(get().pendingAttempt);
    if (lockReason) return { ok: false, reason: lockReason };

    const target = get().items.find((item) => item.productId === productId);
    if (!target) return { ok: false, reason: 'Produk tidak ada di keranjang.' };

    if (target.quantity <= 1) {
      return { ok: false, reason: 'Jumlah minimal 1. Gunakan tombol hapus untuk mengeluarkan item.' };
    }

    set((state) => ({
      items: state.items.map((item) =>
        item.productId === productId ? { ...item, quantity: item.quantity - 1 } : item,
      ),
      pendingAttempt: state.pendingAttempt?.status === 'failed' ? null : state.pendingAttempt,
    }));
    return { ok: true };
  },

  setItemQuantity: (productId, rawQuantity) => {
    const lockReason = isCartLocked(get().pendingAttempt);
    if (lockReason) return { ok: false, reason: lockReason };

    const target = get().items.find((item) => item.productId === productId);
    if (!target) return { ok: false, reason: 'Produk tidak ada di keranjang.' };

    const quantity = Math.trunc(rawQuantity);
    if (!Number.isFinite(quantity) || quantity < 1) {
      return { ok: false, reason: 'Jumlah produk minimal 1.' };
    }
    if (quantity > target.maxStock) {
      return {
        ok: false,
        reason: `Jumlah melebihi stok tersedia (${target.maxStock} unit).`,
      };
    }

    set((state) => ({
      items: state.items.map((item) =>
        item.productId === productId ? { ...item, quantity } : item,
      ),
      pendingAttempt: state.pendingAttempt?.status === 'failed' ? null : state.pendingAttempt,
    }));
    return { ok: true };
  },

  removeItem: (productId) => {
    const lockReason = isCartLocked(get().pendingAttempt);
    if (lockReason) return { ok: false, reason: lockReason };

    set((state) => ({
      items: state.items.filter((item) => item.productId !== productId),
      pendingAttempt: state.pendingAttempt?.status === 'failed' ? null : state.pendingAttempt,
    }));
    return { ok: true };
  },

  setSelectedMember: (member) => {
    const lockReason = isCartLocked(get().pendingAttempt);
    if (lockReason) return { ok: false, reason: lockReason };

    set((state) => ({
      selectedMember: member,
      pendingAttempt: state.pendingAttempt?.status === 'failed' ? null : state.pendingAttempt,
    }));
    return { ok: true };
  },

  clearCart: () => {
    const lockReason = isCartLocked(get().pendingAttempt);
    if (lockReason) return { ok: false, reason: lockReason };

    set({ items: [], selectedMember: null, pendingAttempt: null });
    return { ok: true };
  },

  beginCheckoutAttempt: (payload, generateKey = () => crypto.randomUUID()) => {
    const existing = get().pendingAttempt;
    if (existing?.status === 'submitting') {
      return { ok: false, reason: LOCKED_BY_SUBMITTING_MSG };
    }

    const nextSignature = buildCheckoutPayloadSignature(payload);

    if (existing) {
      if (existing.payloadSignature === nextSignature) {
        const retried: PendingCheckoutAttempt = {
          ...existing,
          status: 'submitting',
          lastError: null,
        };
        set({ pendingAttempt: retried });
        return { ok: true, attempt: retried, isRetry: true };
      }

      if (existing.status === 'ambiguous_network_error') {
        return { ok: false, reason: LOCKED_BY_AMBIGUOUS_MSG };
      }
    }

    const fresh: PendingCheckoutAttempt = {
      idempotencyKey: generateKey(),
      payloadSignature: nextSignature,
      payload,
      status: 'submitting',
      lastError: null,
      startedAt: new Date().toISOString(),
    };
    set({ pendingAttempt: fresh });
    return { ok: true, attempt: fresh, isRetry: false };
  },

  markAttemptAmbiguous: (errorMessage) => {
    set((state) => ({
      pendingAttempt: state.pendingAttempt
        ? {
            ...state.pendingAttempt,
            status: 'ambiguous_network_error',
            lastError: errorMessage,
          }
        : null,
    }));
  },

  markAttemptDefinitiveFailure: (errorMessage) => {
    set((state) => ({
      pendingAttempt: state.pendingAttempt
        ? {
            ...state.pendingAttempt,
            status: 'failed',
            lastError: errorMessage,
          }
        : null,
    }));
  },

  completeCheckoutSuccess: () => {
    set({
      items: [],
      selectedMember: null,
      pendingAttempt: null,
    });
  },

  abandonPendingAttempt: () => {
    set({ pendingAttempt: null });
  },

  syncCatalogSnapshots: (products) => {
    const byId = new Map(products.map((p) => [p.id, p]));
    set((state) => {
      if (state.items.length === 0) return state;
      let changed = false;
      const nextItems = state.items.map((item) => {
        const fresh = byId.get(item.productId);
        if (!fresh) return item;
        if (
          fresh.price !== item.price ||
          fresh.stock !== item.maxStock ||
          fresh.name !== item.name ||
          fresh.imageUrl !== item.imageUrl
        ) {
          changed = true;
          return {
            ...item,
            name: fresh.name,
            categoryName: fresh.categoryName,
            price: fresh.price,
            maxStock: fresh.stock,
            imageUrl: fresh.imageUrl,
          };
        }
        return item;
      });
      return changed ? { items: nextItems } : state;
    });
  },
}));

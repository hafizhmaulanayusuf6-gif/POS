import { create } from 'zustand';
import type { ToastItem, ToastVariant, UiPreviewState } from '@/types/domain';

interface UiStoreState {
  sidebarCollapsed: boolean;
  mobileDrawerOpen: boolean;
  dashboardViewState: UiPreviewState;
  toasts: ToastItem[];
  toggleSidebarCollapsed: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setDashboardViewState: (state: UiPreviewState) => void;
  addToast: (toast: { title: string; description?: string; variant?: ToastVariant }) => void;
  dismissToast: (id: string) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  sidebarCollapsed: false,
  mobileDrawerOpen: false,
  dashboardViewState: 'preview',
  toasts: [],

  toggleSidebarCollapsed: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),
  setDashboardViewState: (dashboardViewState) => set({ dashboardViewState }),

  addToast: ({ title, description, variant = 'info' }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { id, title, description, variant }],
    }));
    window.setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((item) => item.id !== id),
      }));
    }, 4500);
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((item) => item.id !== id),
    })),
}));

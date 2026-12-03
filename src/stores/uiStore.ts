import { create } from 'zustand';
import type { ToastItem, ToastVariant, UiPreviewState, UserRole } from '@/types/domain';

interface UiStoreState {
  sidebarCollapsed: boolean;
  mobileDrawerOpen: boolean;
  previewRole: UserRole;
  dashboardViewState: UiPreviewState;
  toasts: ToastItem[];
  toggleSidebarCollapsed: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setPreviewRole: (role: UserRole) => void;
  setDashboardViewState: (state: UiPreviewState) => void;
  addToast: (toast: { title: string; description?: string; variant?: ToastVariant }) => void;
  dismissToast: (id: string) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  sidebarCollapsed: false,
  mobileDrawerOpen: false,
  previewRole: 'admin',
  dashboardViewState: 'preview',
  toasts: [],

  toggleSidebarCollapsed: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),
  setPreviewRole: (role) => set({ previewRole: role }),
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

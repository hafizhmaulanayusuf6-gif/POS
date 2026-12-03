import { Outlet } from 'react-router-dom';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { MobileNavDrawer } from '@/components/layout/MobileNavDrawer';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { ToastViewport } from '@/components/ui/toast';

export function AppShell() {
  return (
    <div className="flex min-h-dvh w-full bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      <Sidebar />
      <MobileNavDrawer />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-6 md:pb-8 focus:outline-none"
        >
          <Outlet />
        </main>
      </div>

      <MobileBottomNav />
      <ToastViewport />
    </div>
  );
}

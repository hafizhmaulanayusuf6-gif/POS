import { BrandMark } from '@/components/layout/BrandMark';
import { NavigationList } from '@/components/layout/Sidebar';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useUiStore } from '@/stores/uiStore';

export function MobileNavDrawer() {
  const open = useUiStore((state) => state.mobileDrawerOpen);
  const setOpen = useUiStore((state) => state.setMobileDrawerOpen);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent title="Menu navigasi ZieMarket">
        <div className="flex h-[60px] items-center border-b border-border px-4 pr-14">
          <BrandMark />
        </div>
        <NavigationList onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

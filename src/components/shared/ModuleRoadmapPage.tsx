import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Database, Layers } from 'lucide-react';
import type { NavItem } from '@/app/navigation';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useUiStore } from '@/stores/uiStore';

interface ModuleRoadmapPageProps {
  item: NavItem;
}

/**
 * Honest Phase 3 module status screen so every navigation route has a real,
 * informative destination without pretending unbuilt CRUD pages are complete.
 */
export function ModuleRoadmapPage({ item }: ModuleRoadmapPageProps) {
  const previewRole = useUiStore((state) => state.previewRole);
  const Icon = item.icon;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title={item.label}
        description={item.description}
        actions={
          previewRole === 'admin' ? (
            <Button asChild variant="outline" size="md">
              <Link to="/">
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Kembali ke Dashboard</span>
              </Link>
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Dijadwalkan pada Fase 3 (Integrasi Modul Bisnis)</CardTitle>
                <Badge variant="warning">Belum Diintegrasikan</Badge>
              </div>
              <CardDescription className="mt-1">
                Halaman ini sengaja belum menampilkan form atau tabel tiruan hingga skema PostgreSQL, RLS, dan RPC pada Fase 2 aktif.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
          <div className="rounded-lg border border-border bg-canvas p-4">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.02em] text-ink uppercase">
              <Layers className="size-4 text-accent" aria-hidden="true" />
              <span>Aturan Bisnis yang Dipertahankan</span>
            </div>
            <ul className="mt-3 space-y-2 text-sm text-ink-muted">
              {item.preservedRules.map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-border bg-canvas p-4">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.02em] text-ink uppercase">
              <Database className="size-4 text-accent" aria-hidden="true" />
              <span>Target Integrasi Supabase</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {item.supabaseTargets.map((target) => (
                <code
                  key={target}
                  className="rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-xs text-ink"
                >
                  {target}
                </code>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

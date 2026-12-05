import { Check, Copy, Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ReportExportActionsProps {
  disabled: boolean;
  isExportingExcel: boolean;
  isCopyingWhatsapp?: boolean;
  copiedRecently?: boolean;
  onExportExcel: () => void;
  onExportCsv: () => void;
  onCopyWhatsapp: () => void;
}

export function ReportExportActions({
  disabled,
  isExportingExcel,
  isCopyingWhatsapp = false,
  copiedRecently = false,
  onExportExcel,
  onExportCsv,
  onCopyWhatsapp,
}: ReportExportActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        disabled={disabled || isExportingExcel}
        onClick={onExportExcel}
      >
        {isExportingExcel ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <FileSpreadsheet className="size-4" aria-hidden="true" />
        )}
        <span>{isExportingExcel ? 'Menyiapkan Excel...' : 'Export Excel'}</span>
      </Button>

      <Button variant="outline" disabled={disabled} onClick={onExportCsv}>
        <Download className="size-4" aria-hidden="true" />
        <span>Export CSV</span>
      </Button>

      <Button
        variant="outline"
        disabled={disabled || isCopyingWhatsapp}
        onClick={onCopyWhatsapp}
      >
        {isCopyingWhatsapp ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : copiedRecently ? (
          <Check className="size-4 text-success" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
        <span>{copiedRecently ? 'Tersalin' : 'Salin untuk WhatsApp'}</span>
      </Button>
    </div>
  );
}

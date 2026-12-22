import { WifiOff, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './ui';

interface OfflineStateProps {
  /** Dipanggil saat pengguna menekan "Coba lagi". */
  onRetry?: () => void;
  /** Pesan kustom; default menjelaskan kondisi offline. */
  message?: string;
  className?: string;
}

/**
 * Tampilan pengganti spinner saat perangkat offline dan data tidak dapat dimuat.
 * Mencegah spinner berputar tanpa akhir ketika koneksi terputus.
 */
export default function OfflineState({
  onRetry,
  message = 'Data tidak dapat dimuat. Periksa jaringan Anda lalu coba lagi.',
  className,
}: OfflineStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-4 py-12 text-center', className)}>
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
        <WifiOff className="h-6 w-6" />
      </div>
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-gray-700">Anda sedang offline</p>
        <p className="mx-auto max-w-xs text-xs text-gray-500">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Coba lagi
        </Button>
      )}
    </div>
  );
}

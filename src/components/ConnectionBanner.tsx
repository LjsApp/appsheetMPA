import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

/** Banner peringatan saat perangkat kehilangan koneksi internet. */
export default function ConnectionBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div className="flex items-center gap-2 bg-amber-100 border-b border-amber-200 px-3 sm:px-6 py-2 text-xs sm:text-sm text-amber-800 print:hidden">
      <WifiOff className="w-4 h-4 flex-shrink-0" />
      <span>
        Anda sedang offline. Isian form tetap tersimpan sebagai draft di perangkat ini dan dapat
        dikirim ulang setelah koneksi kembali.
      </span>
    </div>
  );
}

import { Save, Trash2 } from 'lucide-react';

interface DraftIndicatorProps {
  savedAt: number | null;
  restored: boolean;
  onClear: () => void;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/** Penanda kecil bahwa isian form tersimpan otomatis secara lokal (anti-putus koneksi). */
export default function DraftIndicator({ savedAt, restored, onClear }: DraftIndicatorProps) {
  if (!restored && savedAt === null) return null;

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <span className="flex items-center gap-1.5">
        <Save className="w-3.5 h-3.5 flex-shrink-0" />
        {restored ? 'Draft isian dipulihkan otomatis' : 'Draft tersimpan otomatis'}
        {savedAt !== null && <span className="text-amber-600">· {formatTime(savedAt)}</span>}
      </span>
      <button
        type="button"
        onClick={onClear}
        className="flex items-center gap-1 font-medium text-amber-700 hover:text-amber-900"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Hapus draft
      </button>
    </div>
  );
}

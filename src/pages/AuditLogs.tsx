import { useState } from 'react';
import { PageHeader, Button } from '@/components/ui';
import { useAuditLogs } from '@/hooks/useData';
import { Loader2, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import OfflineState from '@/components/OfflineState';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

const PAGE_SIZE = 50;

const ACTION_LABELS: Record<string, string> = {
  login_success: 'Login sukses',
  login_failed: 'Login gagal',
  login_locked: 'Login terkunci',
  create_user: 'Tambah pegawai',
  save_user: 'Ubah pegawai',
  delete_user: 'Hapus pegawai',
  create_role: 'Tambah role',
  save_role: 'Ubah role',
  delete_role: 'Hapus role',
  save_document_settings: 'Ubah pengaturan dokumen',
};

const actionLabel = (action: string) => ACTION_LABELS[action] || action || '-';

const actionColor = (action: string) => {
  if (action === 'login_failed' || action === 'login_locked') return 'bg-red-100 text-red-700';
  if (action === 'login_success') return 'bg-green-100 text-green-700';
  if (action.startsWith('delete')) return 'bg-amber-100 text-amber-700';
  return 'bg-blue-100 text-blue-700';
};

const formatTime = (iso: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
};

export default function AuditLogs() {
  const [page, setPage] = useState(0);
  const limit = PAGE_SIZE;
  const offset = page * limit;

  const { data, isLoading, isFetching, refetch } = useAuditLogs(limit, offset);
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const hasMore = data?.has_more ?? false;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const online = useOnlineStatus();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        subtitle={`${total} aktivitas tercatat`}
        action={
          <Button variant="secondary" onClick={() => refetch()} className="gap-2" disabled={isFetching}>
            <RefreshCw className={isFetching ? 'w-4 h-4 animate-spin' : 'w-4 h-4'} />
            Muat ulang
          </Button>
        }
      />

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        {isLoading ? (
          online ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            </div>
          ) : (
            <OfflineState onRetry={refetch} />
          )
        ) : items.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-gray-500">
            Belum ada aktivitas
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-gray-600 font-medium border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide whitespace-nowrap">Waktu</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">Pengguna</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">Aktivitas</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">Target</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50/50">
                    <td className="px-6 py-3 text-gray-600 whitespace-nowrap">{formatTime(log.timestamp)}</td>
                    <td className="px-6 py-3 text-gray-800">{log.user_name || '-'}</td>
                    <td className="px-6 py-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${actionColor(log.action)}`}>
                        {actionLabel(log.action)}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-gray-600 break-all">{log.target || '-'}</td>
                    <td className="px-6 py-3 text-gray-500 text-xs break-all">{log.detail || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!isLoading && total > 0 && (
          <div className="flex items-center justify-between px-6 py-3 border-t border-gray-200">
            <span className="text-sm text-gray-500">
              Halaman {page + 1} dari {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0 || isFetching}
                className="gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                Sebelumnya
              </Button>
              <Button
                variant="secondary"
                onClick={() => setPage((p) => p + 1)}
                disabled={!hasMore || isFetching}
                className="gap-1"
              >
                Berikutnya
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

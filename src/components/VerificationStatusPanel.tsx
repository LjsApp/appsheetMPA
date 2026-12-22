import { AlertCircle, Check, CheckCircle, Clock, Loader2, X, XCircle } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { useDocumentSettings, useUsers } from '@/hooks/useData';
import { getDocVerificationSummary } from '@/lib/documentSettings';
import { useAuthStore } from '@/store/authStore';
import type { VerifiableDocType } from '@/types';

interface VerificationStatusBadgesProps {
  doc: {
    verification_status?: string;
    verified_by?: string;
    verified_date?: string;
    verification_note?: string;
    verifications?: string;
  };
  docType: VerifiableDocType;
  compact?: boolean;
}

export function VerificationVerifierList({ doc, docType, compact = false }: VerificationStatusBadgesProps) {
  const { settings } = useDocumentSettings();
  const { data: users = [] } = useUsers();
  const summary = getDocVerificationSummary(doc, docType, settings, users);

  if (summary.entries.length === 0) return null;

  return (
    <div className={`flex flex-wrap gap-1.5 ${compact ? 'mt-1' : 'mt-1.5'}`}>
      {summary.entries.map((entry) => {
        if (entry.status === 'Terverifikasi') {
          return (
            <span
              key={entry.user_id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"
            >
              <Check className="w-3 h-3 shrink-0" />
              <span>{entry.user_name} sudah verifikasi</span>
            </span>
          );
        }
        if (entry.status === 'Ditolak') {
          return (
            <span
              key={entry.user_id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-50 text-red-700 border border-red-200 whitespace-nowrap"
            >
              <X className="w-3 h-3 shrink-0" />
              <span>{entry.user_name} menolak</span>
            </span>
          );
        }
        return (
          <span
            key={entry.user_id}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap"
          >
            <Clock className="w-3 h-3 shrink-0" />
            <span>{entry.user_name} belum verifikasi</span>
          </span>
        );
      })}
    </div>
  );
}

interface VerificationStatusBannerProps {
  doc: {
    verification_status?: string;
    verified_by?: string;
    verified_date?: string;
    verification_note?: string;
    verifications?: string;
  };
  docType: VerifiableDocType;
  onRequestVerification?: () => void;
  isRequesting?: boolean;
  onOpenVerifyPage?: () => void;
  onApproveDirect?: () => void;
  onRejectDirect?: () => void;
}

export default function VerificationStatusBanner({
  doc,
  docType,
  onRequestVerification,
  isRequesting = false,
  onOpenVerifyPage,
  onApproveDirect,
  onRejectDirect,
}: VerificationStatusBannerProps) {
  const user = useAuthStore((s) => s.user);
  const { settings } = useDocumentSettings();
  const { data: users = [] } = useUsers();

  const summary = getDocVerificationSummary(doc, docType, settings, users);
  const canVerifyThis = summary.canUserVerifyNow(user?.id);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl px-4 sm:px-5 py-3 shadow-sm">
      <div className="flex items-start gap-3">
        {doc.verification_status === 'Terverifikasi' ? (
          <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
        ) : doc.verification_status === 'Ditolak' ? (
          <XCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
        ) : doc.verification_status === 'Menunggu Verifikasi' ? (
          <Clock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        ) : (
          <AlertCircle className="w-5 h-5 text-gray-400 shrink-0 mt-0.5" />
        )}

        <div className="min-w-0">
          <div className="text-sm font-semibold">
            {doc.verification_status === 'Terverifikasi' ? (
              <span className="text-emerald-700">Terverifikasi</span>
            ) : doc.verification_status === 'Ditolak' ? (
              <span className="text-red-700">Ditolak</span>
            ) : doc.verification_status === 'Menunggu Verifikasi' ? (
              <span className="text-amber-700">Menunggu Verifikasi</span>
            ) : (
              <span className="text-gray-600">Perlu Verifikasi</span>
            )}
          </div>

          {doc.verification_status === 'Terverifikasi' && doc.verified_by && (
            <p className="text-xs text-gray-500">
              oleh {doc.verified_by} {doc.verified_date ? `· ${formatDate(doc.verified_date)}` : ''}
            </p>
          )}
          {doc.verification_status === 'Ditolak' && doc.verification_note && (
            <p className="text-xs text-gray-500">Alasan: {doc.verification_note}</p>
          )}

          <VerificationVerifierList doc={doc} docType={docType} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {onRequestVerification &&
          (doc.verification_status === 'Perlu Verifikasi' ||
            doc.verification_status === 'Ditolak' ||
            !doc.verification_status) && (
            <button
              onClick={onRequestVerification}
              disabled={isRequesting}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors"
            >
              {isRequesting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Minta Verifikasi
            </button>
          )}

        {canVerifyThis && onApproveDirect && onRejectDirect && (
          <>
            <button
              onClick={onRejectDirect}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
            >
              <XCircle className="w-4 h-4" /> Tolak
            </button>
            <button
              onClick={onApproveDirect}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
            >
              <CheckCircle className="w-4 h-4" /> Setuju
            </button>
          </>
        )}

        {canVerifyThis && onOpenVerifyPage && !onApproveDirect && (
          <button
            onClick={onOpenVerifyPage}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
          >
            Buka Halaman Verifikasi →
          </button>
        )}
      </div>
    </div>
  );
}

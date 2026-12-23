import type {
  AppUser,
  Company,
  DocumentSettingRow,
  HeaderFooterDocConfig,
  HeaderFooterSettingsConfig,
  LayoutDocType,
  NeracaQuotation,
  QrBarcodeDocType,
  SignatureDocType,
  SignatureSettingsConfig,
  VerifiableDocType,
  VerificationSettingsConfig,
  VerifierApproval,
  WhatsAppBarcodeSettingsConfig,
} from '@/types';
import { toWhatsAppDigits } from '@/lib/utils';
import type { User } from '@/store/authStore';

export const DEFAULT_VERIFICATION_SETTINGS: VerificationSettingsConfig = {
  po_out: [],
  internal_letter: [],
  invoice: [],
};

// Jenis surat yang WAJIB diverifikasi. Bila belum ada verifikator dikonfigurasi,
// dokumen baru tetap berstatus 'Perlu Verifikasi' (TIDAK otomatis Terverifikasi).
// PO Out dikecualikan agar perilaku lamanya (tanpa verifikator = langsung sah) tetap.
const REQUIRES_VERIFICATION_DOC_TYPES: VerifiableDocType[] = ['internal_letter', 'invoice'];

function requiresConfiguredVerifier_(docType: VerifiableDocType): boolean {
  return REQUIRES_VERIFICATION_DOC_TYPES.indexOf(docType) !== -1;
}

export const DEFAULT_SIGNATURE_SETTINGS: SignatureSettingsConfig = {
  quotation: '',
  po_out: '',
  internal_letter: '',
  surat_jalan: '',
  invoice: '',
};

export const DEFAULT_WHATSAPP_BARCODE_SETTINGS: WhatsAppBarcodeSettingsConfig = {
  default_user_id: '',
  quotation: '',
  po_out: '',
  surat_jalan: '',
  invoice: '',
};

export function getDefaultHeaderFooterDocConfig(docType: LayoutDocType): HeaderFooterDocConfig {
  return {
    show_top_watermark: true,
    top_image_url: '/watermark.png',
    top_position: 'top-left',
    top_width_px: 320,
    top_opacity: 0.15,
    top_flip_h: false,
    top_flip_v: false,

    show_bottom_watermark: true,
    bottom_image_url: '/watermark.png',
    bottom_position: 'bottom-right',
    bottom_width_px: 360,
    bottom_opacity: 0.15,
    bottom_flip_h: false,
    bottom_flip_v: false,

    show_footer: true,
    footer_logo_url: docType === 'belanja' ? '' : '/watermark2.png',
    footer_logo_position: 'left',
    footer_logo_height_px: 28,
    footer_flip_h: false,
    footer_flip_v: false,
    footer_show_contact: true,
  };
}

export const DEFAULT_HEADER_FOOTER_SETTINGS: HeaderFooterSettingsConfig = {
  quotation: getDefaultHeaderFooterDocConfig('quotation'),
  po_out: getDefaultHeaderFooterDocConfig('po_out'),
  internal_letter: getDefaultHeaderFooterDocConfig('internal_letter'),
  surat_jalan: getDefaultHeaderFooterDocConfig('surat_jalan'),
  invoice: getDefaultHeaderFooterDocConfig('invoice'),
  belanja: getDefaultHeaderFooterDocConfig('belanja'),
};

export interface ParsedDocumentSettings {
  verification: VerificationSettingsConfig;
  signature: SignatureSettingsConfig;
  headerFooter: HeaderFooterSettingsConfig;
  whatsappBarcode: WhatsAppBarcodeSettingsConfig;
}

export function parseDocumentSettings(rows: DocumentSettingRow[] | undefined | null): ParsedDocumentSettings {
  const verification: VerificationSettingsConfig = { ...DEFAULT_VERIFICATION_SETTINGS };
  const signature: SignatureSettingsConfig = { ...DEFAULT_SIGNATURE_SETTINGS };
  const headerFooter: HeaderFooterSettingsConfig = {
    quotation: { ...DEFAULT_HEADER_FOOTER_SETTINGS.quotation },
    po_out: { ...DEFAULT_HEADER_FOOTER_SETTINGS.po_out },
    internal_letter: { ...DEFAULT_HEADER_FOOTER_SETTINGS.internal_letter },
    surat_jalan: { ...DEFAULT_HEADER_FOOTER_SETTINGS.surat_jalan },
    invoice: { ...DEFAULT_HEADER_FOOTER_SETTINGS.invoice },
    belanja: { ...DEFAULT_HEADER_FOOTER_SETTINGS.belanja },
  };
  const whatsappBarcode: WhatsAppBarcodeSettingsConfig = { ...DEFAULT_WHATSAPP_BARCODE_SETTINGS };

  if (!Array.isArray(rows)) {
    return { verification, signature, headerFooter, whatsappBarcode };
  }

  for (const row of rows) {
    if (!row?.setting_key || !row.setting_value) continue;
    try {
      const parsed = JSON.parse(row.setting_value);
      if (row.setting_key === 'verifikasi_surat' && parsed && typeof parsed === 'object') {
        verification.po_out = Array.isArray(parsed.po_out) ? parsed.po_out.map(String) : [];
        verification.internal_letter = Array.isArray(parsed.internal_letter) ? parsed.internal_letter.map(String) : [];
        verification.invoice = Array.isArray(parsed.invoice) ? parsed.invoice.map(String) : [];
      } else if (row.setting_key === 'tanda_tangan' && parsed && typeof parsed === 'object') {
        signature.quotation = typeof parsed.quotation === 'string' ? parsed.quotation : '';
        signature.po_out = typeof parsed.po_out === 'string' ? parsed.po_out : '';
        signature.internal_letter = typeof parsed.internal_letter === 'string' ? parsed.internal_letter : '';
        signature.surat_jalan = typeof parsed.surat_jalan === 'string' ? parsed.surat_jalan : '';
        signature.invoice = typeof parsed.invoice === 'string' ? parsed.invoice : '';
      } else if (row.setting_key === 'header_footer' && parsed && typeof parsed === 'object') {
        (['quotation', 'po_out', 'internal_letter', 'surat_jalan', 'invoice', 'belanja'] as LayoutDocType[]).forEach((key) => {
          if (parsed[key] && typeof parsed[key] === 'object') {
            headerFooter[key] = {
              ...getDefaultHeaderFooterDocConfig(key),
              ...parsed[key],
            };
          }
        });
      } else if (row.setting_key === 'whatsapp_barcode' && parsed && typeof parsed === 'object') {
        whatsappBarcode.default_user_id = typeof parsed.default_user_id === 'string' ? parsed.default_user_id : '';
        whatsappBarcode.quotation = typeof parsed.quotation === 'string' ? parsed.quotation : '';
        whatsappBarcode.po_out = typeof parsed.po_out === 'string' ? parsed.po_out : '';
        whatsappBarcode.surat_jalan = typeof parsed.surat_jalan === 'string' ? parsed.surat_jalan : '';
        whatsappBarcode.invoice = typeof parsed.invoice === 'string' ? parsed.invoice : '';
      }
    } catch {
      // Ignore malformed JSON row
    }
  }

  return { verification, signature, headerFooter, whatsappBarcode };
}

export function getDocVerifiers(
  docType: VerifiableDocType,
  settings: ParsedDocumentSettings,
  users: AppUser[]
): AppUser[] {
  const ids = settings.verification[docType] || [];
  const activeUsersMap = new Map(
    users
      .filter((u) => String(u.status || 'Active').toLowerCase() === 'active')
      .map((u) => [u.id, u])
  );
  return ids.map((id) => activeUsersMap.get(id)).filter((u): u is AppUser => Boolean(u));
}

export function isUserVerifierFor(
  userId: string | undefined | null,
  docType: VerifiableDocType,
  settings: ParsedDocumentSettings
): boolean {
  if (!userId) return false;
  return (settings.verification[docType] || []).includes(userId);
}

export function isUserAnyVerifier(
  userId: string | undefined | null,
  settings: ParsedDocumentSettings
): boolean {
  if (!userId) return false;
  return (
    isUserVerifierFor(userId, 'po_out', settings) ||
    isUserVerifierFor(userId, 'internal_letter', settings) ||
    isUserVerifierFor(userId, 'invoice', settings)
  );
}

export function parseVerifications(raw?: string | null): VerifierApproval[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface DocVerificationSummary {
  verifiers: AppUser[];
  entries: VerifierApproval[];
  isFullyVerified: boolean;
  hasRejected: boolean;
  hasUserApproved: (userId?: string) => boolean;
  canUserVerifyNow: (userId?: string) => boolean;
  pendingVerifiers: AppUser[];
}

export function getDocVerificationSummary(
  doc: {
    verification_status?: string;
    verified_by?: string;
    verified_date?: string;
    verification_note?: string;
    verifications?: string;
  },
  docType: VerifiableDocType,
  settings: ParsedDocumentSettings,
  users: AppUser[]
): DocVerificationSummary {
  const verifiers = getDocVerifiers(docType, settings, users);
  const storedEntries = parseVerifications(doc.verifications);

  const entries: VerifierApproval[] = verifiers.map((v) => {
    const found = storedEntries.find((e) => e.user_id === v.id);
    if (found) {
      return { ...found, user_name: v.name || found.user_name };
    }
    // Backward compatibility: if document was already verified before multi-verifier tracking
    if (doc.verification_status === 'Terverifikasi') {
      return {
        user_id: v.id,
        user_name: v.name,
        status: 'Terverifikasi',
        verified_date: doc.verified_date,
      };
    }
    return {
      user_id: v.id,
      user_name: v.name,
      status: 'Menunggu',
    };
  });

  // Include any legacy entries whose user might have been removed from settings later
  storedEntries.forEach((e) => {
    if (!entries.some((x) => x.user_id === e.user_id)) {
      entries.push(e);
    }
  });

  const hasRejected = doc.verification_status === 'Ditolak' || entries.some((e) => e.status === 'Ditolak');
  const isFullyVerified =
    verifiers.length > 0
      ? verifiers.every((v) => entries.some((e) => e.user_id === v.id && e.status === 'Terverifikasi'))
      : doc.verification_status === 'Terverifikasi';

  const hasUserApproved = (userId?: string) => {
    if (!userId) return false;
    return entries.some((e) => e.user_id === userId && e.status === 'Terverifikasi');
  };

  const canUserVerifyNow = (userId?: string) => {
    if (!userId) return false;
    if (!isUserVerifierFor(userId, docType, settings)) return false;
    if (doc.verification_status !== 'Menunggu Verifikasi') return false;
    return !hasUserApproved(userId);
  };

  const pendingVerifiers = verifiers.filter((v) => !hasUserApproved(v.id));

  return {
    verifiers,
    entries,
    isFullyVerified,
    hasRejected,
    hasUserApproved,
    canUserVerifyNow,
    pendingVerifiers,
  };
}

export function buildInitialVerificationState(
  docType: VerifiableDocType,
  creator: User | null | undefined,
  settings: ParsedDocumentSettings,
  users: AppUser[]
): {
  verification_status: 'Perlu Verifikasi' | 'Menunggu Verifikasi' | 'Terverifikasi';
  verifications: string;
  verified_by?: string;
  verified_date?: string;
  notifyUserIds: string[];
  autoVerifiedByCreator: boolean;
} {
  const verifiers = getDocVerifiers(docType, settings, users);
  const creatorId = creator?.id;
  const creatorName = creator?.name || 'User';

  if (verifiers.length === 0) {
    if (requiresConfiguredVerifier_(docType)) {
      // Surat wajib diverifikasi namun belum ada verifikator dikonfigurasi:
      // biarkan berstatus 'Perlu Verifikasi' (tidak otomatis Terverifikasi).
      return {
        verification_status: 'Perlu Verifikasi',
        verifications: '[]',
        notifyUserIds: [],
        autoVerifiedByCreator: false,
      };
    }
    return {
      verification_status: 'Terverifikasi',
      verifications: '[]',
      verified_by: 'Otomatis',
      verified_date: new Date().toISOString(),
      notifyUserIds: [],
      autoVerifiedByCreator: true,
    };
  }

  if (creatorId && verifiers.some((v) => v.id === creatorId)) {
    const now = new Date().toISOString();
    const initialEntries: VerifierApproval[] = verifiers.map((v) =>
      v.id === creatorId
        ? { user_id: v.id, user_name: v.name, status: 'Terverifikasi', verified_date: now }
        : { user_id: v.id, user_name: v.name, status: 'Menunggu' }
    );
    const remainingIds = verifiers.filter((v) => v.id !== creatorId).map((v) => v.id);
    const allApproved = remainingIds.length === 0;
    return {
      verification_status: allApproved ? 'Terverifikasi' : 'Menunggu Verifikasi',
      verifications: JSON.stringify(initialEntries),
      verified_by: creatorName,
      verified_date: now,
      notifyUserIds: remainingIds,
      autoVerifiedByCreator: true,
    };
  }

  const initialEntries: VerifierApproval[] = verifiers.map((v) => ({
    user_id: v.id,
    user_name: v.name,
    status: 'Menunggu',
  }));
  return {
    verification_status: 'Perlu Verifikasi',
    verifications: JSON.stringify(initialEntries),
    notifyUserIds: [],
    autoVerifiedByCreator: false,
  };
}

export function applyVerifierApproval(
  doc: {
    verification_status?: string;
    verified_by?: string;
    verified_date?: string;
    verifications?: string;
  },
  docType: VerifiableDocType,
  approver: User | null | undefined,
  settings: ParsedDocumentSettings,
  users: AppUser[],
  note?: string
): {
  verification_status: 'Menunggu Verifikasi' | 'Terverifikasi';
  verifications: string;
  verified_by: string;
  verified_date: string;
  isFullyVerified: boolean;
} {
  const verifiers = getDocVerifiers(docType, settings, users);
  const existing = parseVerifications(doc.verifications);
  const now = new Date().toISOString();
  const approverId = approver?.id || 'system';
  const approverName = approver?.name || 'Verifikator';

  const map = new Map<string, VerifierApproval>();
  verifiers.forEach((v) => {
    const prev = existing.find((e) => e.user_id === v.id);
    map.set(
      v.id,
      prev && prev.status === 'Terverifikasi'
        ? { ...prev, user_name: v.name }
        : { user_id: v.id, user_name: v.name, status: 'Menunggu' }
    );
  });

  map.set(approverId, {
    user_id: approverId,
    user_name: approverName,
    status: 'Terverifikasi',
    note: note || undefined,
    verified_date: now,
  });

  const entries = Array.from(map.values());
  const isFullyVerified =
    verifiers.length > 0
      ? verifiers.every((v) => entries.some((e) => e.user_id === v.id && e.status === 'Terverifikasi'))
      : true;

  const approvedNames = entries
    .filter((e) => e.status === 'Terverifikasi')
    .map((e) => e.user_name)
    .join(', ');

  return {
    verification_status: isFullyVerified ? 'Terverifikasi' : 'Menunggu Verifikasi',
    verifications: JSON.stringify(entries),
    verified_by: approvedNames || approverName,
    verified_date: now,
    isFullyVerified,
  };
}

export function applyVerifierRejection(
  doc: {
    verifications?: string;
  },
  docType: VerifiableDocType,
  rejector: User | null | undefined,
  reason: string,
  settings: ParsedDocumentSettings,
  users: AppUser[]
): {
  verification_status: 'Ditolak';
  verification_note: string;
  verifications: string;
  verified_by: string;
  verified_date: string;
} {
  const verifiers = getDocVerifiers(docType, settings, users);
  const existing = parseVerifications(doc.verifications);
  const now = new Date().toISOString();
  const rejectorId = rejector?.id || 'system';
  const rejectorName = rejector?.name || 'Verifikator';

  const map = new Map<string, VerifierApproval>();
  verifiers.forEach((v) => {
    const prev = existing.find((e) => e.user_id === v.id);
    map.set(v.id, prev ? { ...prev, user_name: v.name } : { user_id: v.id, user_name: v.name, status: 'Menunggu' });
  });

  map.set(rejectorId, {
    user_id: rejectorId,
    user_name: rejectorName,
    status: 'Ditolak',
    note: reason,
    verified_date: now,
  });

  return {
    verification_status: 'Ditolak',
    verification_note: reason,
    verifications: JSON.stringify(Array.from(map.values())),
    verified_by: rejectorName,
    verified_date: now,
  };
}

export function resetVerificationOnRequest(
  docType: VerifiableDocType,
  requester: User | null | undefined,
  settings: ParsedDocumentSettings,
  users: AppUser[]
): {
  verification_status: 'Perlu Verifikasi' | 'Menunggu Verifikasi' | 'Terverifikasi';
  verifications: string;
  verification_note: string;
  verified_by?: string;
  verified_date?: string;
  notifyUserIds: string[];
} {
  const verifiers = getDocVerifiers(docType, settings, users);
  const requesterId = requester?.id;
  const now = new Date().toISOString();

  if (verifiers.length === 0) {
    if (requiresConfiguredVerifier_(docType)) {
      return {
        verification_status: 'Perlu Verifikasi',
        verifications: '[]',
        verification_note: '',
        notifyUserIds: [],
      };
    }
    return {
      verification_status: 'Terverifikasi',
      verifications: '[]',
      verification_note: '',
      verified_by: 'Otomatis',
      verified_date: now,
      notifyUserIds: [],
    };
  }

  const entries: VerifierApproval[] = verifiers.map((v) =>
    requesterId && v.id === requesterId
      ? { user_id: v.id, user_name: v.name, status: 'Terverifikasi', verified_date: now }
      : { user_id: v.id, user_name: v.name, status: 'Menunggu' }
  );

  const remaining = verifiers.filter((v) => v.id !== requesterId).map((v) => v.id);
  const allApproved = remaining.length === 0;

  return {
    verification_status: allApproved ? 'Terverifikasi' : 'Menunggu Verifikasi',
    verifications: JSON.stringify(entries),
    verification_note: '',
    notifyUserIds: remaining,
  };
}

export function resolveSigner(
  docType: SignatureDocType,
  settings: ParsedDocumentSettings,
  users: AppUser[],
  _company?: Company | null
): { name: string; position: string } {
  const userId = settings.signature[docType];
  if (userId) {
    const found = users.find((u) => u.id === userId);
    if (found) {
      return {
        name: found.name,
        position: found.position ? String(found.position).trim() : '',
      };
    }
  }
  return {
    name: 'Admin',
    position: 'Direktur',
  };
}

export function resolveQuotationCreator(
  quotation: NeracaQuotation | undefined | null,
  users: AppUser[]
): { name: string; position: string } {
  const raw = quotation?.created_by?.trim();
  if (!raw) return { name: '-', position: '' };
  const found = users.find((u) => u.id === raw || u.name === raw);
  if (found) {
    return {
      name: found.name,
      position: found.position ? String(found.position).trim() : '',
    };
  }
  return { name: raw, position: '' };
}

export function resolveWhatsAppBarcodePhone(
  docType: QrBarcodeDocType,
  settings: ParsedDocumentSettings,
  users: AppUser[]
): string {
  const userId = settings.whatsappBarcode?.[docType] || settings.whatsappBarcode?.default_user_id || '';
  if (!userId) return '';
  const found = users.find((u) => u.id === userId);
  return toWhatsAppDigits(found?.phone);
}

export function buildWhatsAppQrUrl(
  docType: QrBarcodeDocType,
  message: string,
  settings: ParsedDocumentSettings,
  users: AppUser[],
  size: number = 150
): string {
  const waDigits = resolveWhatsAppBarcodePhone(docType, settings, users);
  if (!waDigits) return '';
  const target = `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(target)}`;
}

import { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  Circle,
  CircleDot,
  FileCheck2,
  FlipHorizontal2,
  FlipVertical2,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  PenTool,
  RotateCcw,
  Save,
  Square,
  Upload,
} from 'lucide-react';
import { PageHeader, Button } from '@/components/ui';
import DocumentWatermarkFooter from '@/components/DocumentWatermarkFooter';
import {
  useCompany,
  useDocumentSettings,
  useSaveDocumentSetting,
  useUploadFile,
  useUsers,
} from '@/hooks/useData';
import {
  DEFAULT_HEADER_FOOTER_SETTINGS,
  DEFAULT_SIGNATURE_SETTINGS,
  DEFAULT_VERIFICATION_SETTINGS,
  DEFAULT_WHATSAPP_BARCODE_SETTINGS,
  buildWhatsAppQrUrl,
  getDefaultHeaderFooterDocConfig,
} from '@/lib/documentSettings';
import { prepareUploadPayload } from '@/lib/mobile';
import {
  formatIndonesianPhone,
  getDriveImageUrl,
  normalizeIndonesianPhoneDigits,
} from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import { toast } from '@/store/toastStore';
import OfflineState from '@/components/OfflineState';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import type {
  HeaderFooterDocConfig,
  HeaderFooterSettingsConfig,
  LayoutDocType,
  QrBarcodeDocType,
  SignatureDocType,
  SignatureSettingsConfig,
  VerifiableDocType,
  VerificationSettingsConfig,
  WhatsAppBarcodeSettingsConfig,
} from '@/types';

type ActiveTab = 'verifikasi' | 'tanda_tangan' | 'whatsapp_barcode' | 'header_footer';

const VERIFIABLE_DOCS: { key: VerifiableDocType; label: string; desc: string }[] = [
  {
    key: 'po_out',
    label: 'Surat PO Out',
    desc: 'Verifikator yang dipilih harus menyetujui PO Out sebelum QR Code tampil.',
  },
  {
    key: 'internal_letter',
    label: 'Surat Internal Letter',
    desc: 'Hanya 1 verifikator yang boleh dipilih. Verifikator menyetujui pengajuan RAB & mengunggah bukti transfer.',
  },
  {
    key: 'invoice',
    label: 'Surat Invoice',
    desc: 'Verifikator yang dipilih harus menyetujui Invoice sebelum QR Code tampil.',
  },
];

// Jenis surat yang hanya boleh memiliki 1 verifikator (pilihan tunggal / radio button).
const SINGLE_VERIFIER_DOCS: VerifiableDocType[] = ['internal_letter'];

const SIGNATURE_DOCS: { key: SignatureDocType; label: string; desc: string }[] = [
  {
    key: 'quotation',
    label: 'Quotation',
    desc: 'Penandatangan pada bagian "Regards" surat Quotation.',
  },
  {
    key: 'po_out',
    label: 'PO Out',
    desc: 'Penandatangan pada bagian "Regards" surat PO Out.',
  },
  {
    key: 'internal_letter',
    label: 'Internal Letter (Menyetujui)',
    desc: 'Bagian "Menyetujui" (kiri). Bagian "Mengetahui" otomatis diisi pembuat Quotation pertama kali.',
  },
  {
    key: 'surat_jalan',
    label: 'Surat Jalan',
    desc: 'Penandatangan perusahaan pada bagian "Hormat kami" Surat Jalan.',
  },
  {
    key: 'invoice',
    label: 'Invoice & Kwitansi',
    desc: 'Penandatangan pada bagian "Hormat kami" Invoice, SPP, dan Kwitansi.',
  },
];

const LAYOUT_DOCS: { key: LayoutDocType; label: string; badge: string }[] = [
  { key: 'quotation', label: 'Quotation', badge: 'QUOTATION' },
  { key: 'po_out', label: 'PO Out', badge: 'PURCHASE ORDER' },
  { key: 'internal_letter', label: 'Internal Letter', badge: 'INTERNAL LETTER' },
  { key: 'surat_jalan', label: 'Surat Jalan', badge: 'SURAT JALAN' },
  { key: 'invoice', label: 'Invoice', badge: 'INVOICE' },
  { key: 'belanja', label: 'Laporan Belanja', badge: 'LAPORAN BELANJA' },
];

const QR_BARCODE_DOCS: { key: QrBarcodeDocType; label: string; desc: string }[] = [
  { key: 'quotation', label: 'Quotation', desc: 'Nomor WhatsApp tujuan saat QR Code pada surat Quotation discan.' },
  { key: 'po_out', label: 'PO Out', desc: 'Nomor WhatsApp tujuan saat QR Code pada surat PO Out discan.' },
  { key: 'surat_jalan', label: 'Surat Jalan', desc: 'Nomor WhatsApp tujuan saat QR Code pada Surat Jalan discan.' },
  { key: 'invoice', label: 'Invoice & Kwitansi', desc: 'Nomor WhatsApp tujuan saat QR Code pada Invoice & Kwitansi discan.' },
];

function FlipControls({
  flipH,
  flipV,
  onToggleH,
  onToggleV,
}: {
  flipH?: boolean;
  flipV?: boolean;
  onToggleH: () => void;
  onToggleV: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <span className="text-[11px] text-gray-500 mr-1">Orientasi:</span>
      <button
        type="button"
        onClick={onToggleH}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
          flipH
            ? 'border-blue-500 bg-blue-50 text-blue-700'
            : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
        }`}
      >
        <FlipHorizontal2 className="w-3.5 h-3.5" />
        Flip Horizontal
      </button>
      <button
        type="button"
        onClick={onToggleV}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
          flipV
            ? 'border-blue-500 bg-blue-50 text-blue-700'
            : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
        }`}
      >
        <FlipVertical2 className="w-3.5 h-3.5" />
        Flip Vertikal
      </button>
    </div>
  );
}

export default function DocumentSettings() {
  const currentUser = useAuthStore((s) => s.user);
  const { data: users = [], isLoading: loadingUsers, refetch: refetchUsers } = useUsers();
  const { data: company } = useCompany();
  const { settings, isLoading: loadingSettings, refetch: refetchSettings } = useDocumentSettings();
  const saveSetting = useSaveDocumentSetting();
  const uploadFile = useUploadFile();

  const online = useOnlineStatus();

  const refetchAll = () => { void refetchUsers(); void refetchSettings(); };

  const [activeTab, setActiveTab] = useState<ActiveTab>('verifikasi');
  const [verifState, setVerifState] = useState<VerificationSettingsConfig>(DEFAULT_VERIFICATION_SETTINGS);
  const [sigState, setSigState] = useState<SignatureSettingsConfig>(DEFAULT_SIGNATURE_SETTINGS);
  const [waState, setWaState] = useState<WhatsAppBarcodeSettingsConfig>(DEFAULT_WHATSAPP_BARCODE_SETTINGS);
  const [hfState, setHfState] = useState<HeaderFooterSettingsConfig>(DEFAULT_HEADER_FOOTER_SETTINGS);
  const [selectedLayoutDoc, setSelectedLayoutDoc] = useState<LayoutDocType>('quotation');
  const [uploadingField, setUploadingField] = useState<'top' | 'bottom' | 'footer' | null>(null);

  const syncedSettingsRef = useRef<typeof settings | null>(null);

  useEffect(() => {
    if (loadingSettings) return;
    if (syncedSettingsRef.current === settings) return;
    syncedSettingsRef.current = settings;
    setVerifState(settings.verification);
    setSigState(settings.signature);
    setWaState(settings.whatsappBarcode);
    setHfState(settings.headerFooter);
  }, [loadingSettings, settings]);

  const activeUsers = users.filter((u) => String(u.status || 'Active').toLowerCase() === 'active');

  const toggleVerifier = (docKey: VerifiableDocType, userId: string) => {
    setVerifState((prev) => {
      const current = prev[docKey] || [];
      if (SINGLE_VERIFIER_DOCS.includes(docKey)) {
        // Pilihan tunggal (radio): pilih 1 orang, klik lagi untuk mengosongkan.
        const isOnlySelected = current.length === 1 && current[0] === userId;
        return { ...prev, [docKey]: isOnlySelected ? [] : [userId] };
      }
      const exists = current.includes(userId);
      return {
        ...prev,
        [docKey]: exists ? current.filter((id) => id !== userId) : [...current, userId],
      };
    });
  };

  const handleSaveVerification = async () => {
    try {
      await saveSetting.mutateAsync({
        setting_key: 'verifikasi_surat',
        setting_value: JSON.stringify(verifState),
        updated_by: currentUser?.name || '',
      });
      toast.success('Pengaturan verifikasi surat berhasil disimpan');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyimpan pengaturan verifikasi');
    }
  };

  const handleSaveSignatures = async () => {
    try {
      await saveSetting.mutateAsync({
        setting_key: 'tanda_tangan',
        setting_value: JSON.stringify(sigState),
        updated_by: currentUser?.name || '',
      });
      toast.success('Pengaturan tanda tangan berhasil disimpan');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyimpan pengaturan tanda tangan');
    }
  };

  const handleSaveWhatsAppBarcode = async () => {
    try {
      await saveSetting.mutateAsync({
        setting_key: 'whatsapp_barcode',
        setting_value: JSON.stringify(waState),
        updated_by: currentUser?.name || '',
      });
      toast.success('Pengaturan WhatsApp barcode berhasil disimpan');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyimpan pengaturan WhatsApp barcode');
    }
  };

  const currentHf = hfState[selectedLayoutDoc] || getDefaultHeaderFooterDocConfig(selectedLayoutDoc);

  const updateCurrentHf = (patch: Partial<HeaderFooterDocConfig>) => {
    setHfState((prev) => ({
      ...prev,
      [selectedLayoutDoc]: {
        ...(prev[selectedLayoutDoc] || getDefaultHeaderFooterDocConfig(selectedLayoutDoc)),
        ...patch,
      },
    }));
  };

  const handleImageUpload = async (field: 'top' | 'bottom' | 'footer', file: File) => {
    setUploadingField(field);
    try {
      const payload = await prepareUploadPayload(file);
      const url = await uploadFile.mutateAsync({
        ...payload,
        module: 'Settings',
        entityName: 'HeaderFooter',
        docReference: `${selectedLayoutDoc}_${field}`,
      });
      const finalUrl = typeof url === 'string' ? url : (url as any)?.url || '';
      if (!finalUrl) throw new Error('URL upload kosong');

      if (field === 'top') updateCurrentHf({ top_image_url: finalUrl, show_top_watermark: true });
      if (field === 'bottom') updateCurrentHf({ bottom_image_url: finalUrl, show_bottom_watermark: true });
      if (field === 'footer') updateCurrentHf({ footer_logo_url: finalUrl, show_footer: true });
      toast.success('Gambar berhasil diupload');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengupload gambar');
    } finally {
      setUploadingField(null);
    }
  };

  const applyLayoutToAll = () => {
    setHfState((prev) => {
      const source = prev[selectedLayoutDoc];
      const next = { ...prev };
      (Object.keys(next) as LayoutDocType[]).forEach((k) => {
        next[k] = { ...source };
      });
      return next;
    });
    toast.info('Pengaturan gambar & tata letak diterapkan ke semua jenis surat (klik Simpan untuk menyimpan)');
  };

  const handleSaveHeaderFooter = async () => {
    try {
      await saveSetting.mutateAsync({
        setting_key: 'header_footer',
        setting_value: JSON.stringify(hfState),
        updated_by: currentUser?.name || '',
      });
      toast.success('Pengaturan gambar header & footer berhasil disimpan');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyimpan pengaturan header & footer');
    }
  };

  if (loadingUsers || loadingSettings) {
    return online ? (
      <div className="flex h-[50vh] items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    ) : (
      <div className="flex h-[50vh] items-center justify-center">
        <OfflineState onRetry={refetchAll} />
      </div>
    );
  }

  const previewSignerUser =
    selectedLayoutDoc === 'quotation' ||
    selectedLayoutDoc === 'po_out' ||
    selectedLayoutDoc === 'internal_letter' ||
    selectedLayoutDoc === 'surat_jalan' ||
    selectedLayoutDoc === 'invoice'
      ? users.find((u) => u.id === sigState[selectedLayoutDoc])
      : null;
  const previewSignerName = previewSignerUser?.name || 'Admin';
  const previewSignerPos = previewSignerUser
    ? (previewSignerUser.position ? String(previewSignerUser.position).trim() : '')
    : 'Direktur';
  const previewBadge = LAYOUT_DOCS.find((d) => d.key === selectedLayoutDoc)?.badge || 'DOKUMEN';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Dokumen"
        subtitle="Atur verifikator surat, penandatangan dokumen, serta gambar header & footer surat."
      />

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {/* Tabs */}
        <div className="flex items-center border-b border-gray-200 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('verifikasi')}
            className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap shrink-0 relative transition-colors ${
              activeTab === 'verifikasi' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >
            <FileCheck2 className="w-4 h-4" />
            <span>Verifikasi Surat</span>
            {activeTab === 'verifikasi' && <div className="absolute bottom-0 inset-x-0 h-0.5 bg-blue-600" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('tanda_tangan')}
            className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap shrink-0 relative transition-colors ${
              activeTab === 'tanda_tangan' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span>Tanda Tangan</span>
            {activeTab === 'tanda_tangan' && <div className="absolute bottom-0 inset-x-0 h-0.5 bg-blue-600" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('whatsapp_barcode')}
            className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap shrink-0 relative transition-colors ${
              activeTab === 'whatsapp_barcode' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp Barcode</span>
            {activeTab === 'whatsapp_barcode' && <div className="absolute bottom-0 inset-x-0 h-0.5 bg-blue-600" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('header_footer')}
            className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap shrink-0 relative transition-colors ${
              activeTab === 'header_footer' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>Gambar Header & Footer</span>
            {activeTab === 'header_footer' && <div className="absolute bottom-0 inset-x-0 h-0.5 bg-blue-600" />}
          </button>
        </div>

        {/* TAB 1: VERIFIKASI SURAT */}
        {activeTab === 'verifikasi' && (
          <div className="p-4 sm:p-6 space-y-6">
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-xs sm:text-sm text-blue-900 space-y-1">
              <p className="font-semibold">Aturan Verifikasi Multi-User:</p>
              <ul className="list-disc list-inside space-y-0.5 text-blue-800">
                <li><strong>Internal Letter</strong> dan <strong>Invoice</strong> wajib diverifikasi: bila belum ada verifikator yang dipilih, dokumen baru tetap berstatus <strong>Perlu Verifikasi</strong> (tidak otomatis Terverifikasi). Untuk <strong>PO Out</strong>, bila belum ada verifikator, dokumen baru otomatis berstatus <strong>Terverifikasi</strong>.</li>
                <li>Menu <strong>Verifikasi</strong> hanya tampil untuk user yang dipilih di bawah ini. Jika tidak ada user yang dipilih, halaman Verifikasi tidak ditampilkan.</li>
                <li><strong>Internal Letter</strong> hanya boleh memiliki <strong>1 verifikator</strong> (pilihan tunggal).</li>
                <li>Jika dipilih 1 atau lebih verifikator, surat akan berstatus <strong>Perlu Verifikasi</strong> / <strong>Menunggu Verifikasi</strong> dan baru berstatus <strong>Terverifikasi</strong> (serta QR Code tampil) setelah <strong>semua verifikator menyetujui</strong>.</li>
                <li>Jika pembuat surat juga merupakan verifikator untuk jenis surat tersebut, persetujuannya tercatat otomatis tanpa perlu klik minta verifikasi (untuk Internal Letter tetap wajib upload bukti transfer).</li>
              </ul>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {VERIFIABLE_DOCS.map((doc) => {
                const selectedIds = verifState[doc.key] || [];
                const isSingle = SINGLE_VERIFIER_DOCS.includes(doc.key);
                return (
                  <div key={doc.key} className="border border-gray-200 rounded-xl overflow-hidden flex flex-col">
                    <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-sm text-gray-900">{doc.label}</h3>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                          {isSingle
                            ? selectedIds.length > 0
                              ? '1 dipilih'
                              : 'Belum dipilih'
                            : `${selectedIds.length} dipilih`}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">{doc.desc}</p>
                    </div>
                    <div className="p-3 space-y-1.5 max-h-72 overflow-y-auto flex-1">
                      {activeUsers.length === 0 ? (
                        <p className="text-xs text-gray-400 text-center py-6">Tidak ada pegawai aktif</p>
                      ) : (
                        activeUsers.map((u) => {
                          const checked = selectedIds.includes(u.id);
                          return (
                            <label
                              key={u.id}
                              onClick={isSingle ? () => toggleVerifier(doc.key, u.id) : undefined}
                              className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                                checked ? 'border-blue-300 bg-blue-50/70' : 'border-transparent hover:bg-gray-50'
                              }`}
                            >
                              {isSingle ? (
                                <input
                                  type="radio"
                                  name={`verifier-${doc.key}`}
                                  className="hidden"
                                  checked={checked}
                                  readOnly
                                />
                              ) : (
                                <input
                                  type="checkbox"
                                  className="hidden"
                                  checked={checked}
                                  onChange={() => toggleVerifier(doc.key, u.id)}
                                />
                              )}
                              {isSingle ? (
                                checked ? (
                                  <CircleDot className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                                ) : (
                                  <Circle className="w-4 h-4 text-gray-300 shrink-0 mt-0.5" />
                                )
                              ) : checked ? (
                                <CheckSquare className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                              ) : (
                                <Square className="w-4 h-4 text-gray-300 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-gray-900 truncate">{u.name}</div>
                                <div className="text-[11px] text-gray-500 truncate">
                                  {u.position || u.role_name || u.email}
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end pt-2 border-t border-gray-100">
              <Button onClick={handleSaveVerification} loading={saveSetting.isPending} requiresConnection className="gap-2">
                <Save className="w-4 h-4" />
                Simpan Pengaturan Verifikasi
              </Button>
            </div>
          </div>
        )}

        {/* TAB 2: TANDA TANGAN */}
        {activeTab === 'tanda_tangan' && (
          <div className="p-4 sm:p-6 space-y-6">
            <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 text-xs sm:text-sm text-amber-900">
              Nama dan jabatan diambil dari data karyawan di menu <strong>Pegawai</strong>. Pastikan kolom <strong>Jabatan</strong> pada pegawai terkait sudah diisi. Jika belum dipilih, surat akan memakai nama & jabatan default (<strong>Admin</strong> / <strong>Direktur</strong>).
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {SIGNATURE_DOCS.map((doc) => {
                const selectedUserId = sigState[doc.key] || '';
                const selectedUser = users.find((u) => u.id === selectedUserId);
                return (
                  <div key={doc.key} className="border border-gray-200 rounded-xl p-4 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-gray-900">{doc.label}</h3>
                      <p className="text-xs text-gray-500 mt-0.5">{doc.desc}</p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">Pilih Penandatangan</label>
                      <select
                        value={selectedUserId}
                        onChange={(e) => setSigState((prev) => ({ ...prev, [doc.key]: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-400"
                      >
                        <option value="">-- Default (Admin / Direktur) --</option>
                        {activeUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} {u.position ? `— ${u.position}` : '— (Jabatan belum diisi)'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-700 border border-gray-100">
                      <span className="text-gray-400 block mb-0.5">Tampilan di surat:</span>
                      <div className="font-bold text-gray-900 underline">
                        {selectedUser?.name || 'Admin'}
                      </div>
                      <div className={selectedUser && !selectedUser.position ? 'text-amber-600 italic' : 'text-gray-600'}>
                        {selectedUser
                          ? selectedUser.position || '(Jabatan belum diisi di menu Pegawai)'
                          : 'Direktur'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end pt-2 border-t border-gray-100">
              <Button onClick={handleSaveSignatures} loading={saveSetting.isPending} requiresConnection className="gap-2">
                <Save className="w-4 h-4" />
                Simpan Pengaturan Tanda Tangan
              </Button>
            </div>
          </div>
        )}

        {/* TAB 3: WHATSAPP BARCODE */}
        {activeTab === 'whatsapp_barcode' && (() => {
          const defaultUser = users.find((u) => u.id === waState.default_user_id);
          const defaultHasPhone = Boolean(normalizeIndonesianPhoneDigits(defaultUser?.phone));

          return (
            <div className="p-4 sm:p-6 space-y-6">
              <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 text-xs sm:text-sm text-emerald-900">
                Pilih <strong>Pegawai</strong> dari menu <strong>Pegawai</strong> yang nomor HP-nya akan dihubungkan ke WhatsApp saat QR Code pada surat <strong>Quotation</strong>, <strong>PO Out</strong>, <strong>Surat Jalan</strong>, maupun <strong>Invoice & Kwitansi</strong> discan. Pastikan kolom <strong>No. HP</strong> pada pegawai tersebut sudah diisi.
              </div>

              {/* Default Employee */}
              <div className="border border-gray-200 rounded-xl p-4 sm:p-5 bg-gray-50/50 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">Pegawai Utama (Default Semua Surat)</h3>
                    <p className="text-xs text-gray-500 mt-0.5">Dipakai otomatis jika pilihan pegawai per jenis surat di bawah tidak dipilih.</p>
                  </div>
                  {defaultUser && (
                    <span className={`text-xs font-mono font-medium px-2.5 py-1 rounded-full w-fit ${
                      defaultHasPhone ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {defaultHasPhone ? formatIndonesianPhone(defaultUser.phone) : 'No. HP belum diisi'}
                    </span>
                  )}
                </div>
                <div className="max-w-md space-y-2">
                  <select
                    value={waState.default_user_id || ''}
                    onChange={(e) => setWaState((prev) => ({ ...prev, default_user_id: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-400"
                  >
                    <option value="">-- Pilih Pegawai --</option>
                    {activeUsers.map((u) => {
                      const hasPhone = Boolean(normalizeIndonesianPhoneDigits(u.phone));
                      return (
                        <option key={u.id} value={u.id}>
                          {u.name} {u.position ? `(${u.position})` : ''} — {hasPhone ? formatIndonesianPhone(u.phone) : 'No. HP belum diisi'}
                        </option>
                      );
                    })}
                  </select>
                  {defaultUser && !defaultHasPhone && (
                    <p className="text-xs text-amber-700">
                      Pegawai <strong>{defaultUser.name}</strong> belum memiliki No. HP. Silakan isi di menu <strong>Pegawai</strong> agar QR Code aktif.
                    </p>
                  )}
                </div>
              </div>

              {/* Per-Document Overrides */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {QR_BARCODE_DOCS.map((doc) => {
                  const selectedUserId = waState[doc.key] || '';
                  const effectiveUserId = selectedUserId || waState.default_user_id || '';
                  const effectiveUser = users.find((u) => u.id === effectiveUserId);
                  const effectiveHasPhone = Boolean(normalizeIndonesianPhoneDigits(effectiveUser?.phone));
                  const previewQrUrl = buildWhatsAppQrUrl(
                    doc.key,
                    `Halo, izin konfirmasi terkait ${doc.label}`,
                    { ...settings, whatsappBarcode: waState },
                    users,
                    120
                  );

                  return (
                    <div key={doc.key} className="border border-gray-200 rounded-xl p-4 space-y-3">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900">{doc.label}</h3>
                        <p className="text-xs text-gray-500 mt-0.5">{doc.desc}</p>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1.5">
                          Pilih Pegawai Khusus <span className="text-gray-400 font-normal">(opsional)</span>
                        </label>
                        <select
                          value={selectedUserId}
                          onChange={(e) => setWaState((prev) => ({ ...prev, [doc.key]: e.target.value }))}
                          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-400"
                        >
                          <option value="">-- Ikuti Pegawai Utama --</option>
                          {activeUsers.map((u) => {
                            const hasPhone = Boolean(normalizeIndonesianPhoneDigits(u.phone));
                            return (
                              <option key={u.id} value={u.id}>
                                {u.name} {u.position ? `(${u.position})` : ''} — {hasPhone ? formatIndonesianPhone(u.phone) : 'No. HP belum diisi'}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div className="flex items-center justify-between gap-3 bg-gray-50 rounded-lg p-3 border border-gray-100">
                        <div className="text-xs min-w-0">
                          <span className="text-gray-400 block mb-0.5">Pegawai & Nomor aktif di QR Code:</span>
                          <div className="font-semibold text-gray-900 truncate">
                            {effectiveUser ? effectiveUser.name : 'Belum dipilih'}
                          </div>
                          <div className={`font-mono truncate mt-0.5 ${effectiveUser && !effectiveHasPhone ? 'text-amber-600' : 'text-gray-600'}`}>
                            {effectiveUser
                              ? effectiveHasPhone
                                ? formatIndonesianPhone(effectiveUser.phone)
                                : 'No. HP belum diisi di menu Pegawai'
                              : '-'}
                          </div>
                        </div>
                        {previewQrUrl ? (
                          <div className="w-16 h-16 border border-gray-200 bg-white p-1 rounded shrink-0">
                            <img src={previewQrUrl} alt={`QR ${doc.label}`} className="w-full h-full object-contain" />
                          </div>
                        ) : (
                          <div className="w-16 h-16 border border-dashed border-gray-300 bg-white rounded flex items-center justify-center text-[10px] text-gray-400 text-center p-1 shrink-0">
                            Belum aktif
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2 border-t border-gray-100">
                <Button onClick={handleSaveWhatsAppBarcode} loading={saveSetting.isPending} requiresConnection className="gap-2">
                  <Save className="w-4 h-4" />
                  Simpan Pengaturan WhatsApp
                </Button>
              </div>
            </div>
          );
        })()}

        {/* TAB 4: GAMBAR HEADER & FOOTER */}
        {activeTab === 'header_footer' && (
          <div className="p-4 sm:p-6 space-y-6">
            {/* Document selector */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {LAYOUT_DOCS.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setSelectedLayoutDoc(d.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      selectedLayoutDoc === d.key
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => updateCurrentHf(getDefaultHeaderFooterDocConfig(selectedLayoutDoc))}
                  className="gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Default
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={applyLayoutToAll}>
                  Terapkan ke Semua Surat
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Controls */}
              <div className="xl:col-span-5 space-y-4">
                {/* Top Watermark / Header */}
                <div className="border border-gray-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-gray-900">Gambar Header / Watermark Atas</h4>
                    <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentHf.show_top_watermark}
                        onChange={(e) => updateCurrentHf({ show_top_watermark: e.target.checked })}
                      />
                      Tampilkan
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium cursor-pointer hover:bg-blue-100">
                      {uploadingField === 'top' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      Upload Gambar
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleImageUpload('top', f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {(['/watermark.png', '/watermark2.png', '/watermark3.png'] as const).map((preset, i) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateCurrentHf({ top_image_url: preset, show_top_watermark: true })}
                        className={`px-2 py-1 text-[11px] rounded border ${
                          currentHf.top_image_url === preset ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600'
                        }`}
                      >
                        Preset {i + 1}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Posisi</label>
                      <select
                        value={currentHf.top_position}
                        onChange={(e) => updateCurrentHf({ top_position: e.target.value as HeaderFooterDocConfig['top_position'] })}
                        className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs bg-white"
                      >
                        <option value="top-left">Kiri Atas</option>
                        <option value="top-center">Tengah Atas</option>
                        <option value="top-right">Kanan Atas</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Lebar ({currentHf.top_width_px}px)</label>
                      <input
                        type="range"
                        min={120}
                        max={480}
                        step={10}
                        value={currentHf.top_width_px}
                        onChange={(e) => updateCurrentHf({ top_width_px: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Opacity ({Math.round(currentHf.top_opacity * 100)}%)</label>
                      <input
                        type="range"
                        min={0.05}
                        max={0.85}
                        step={0.05}
                        value={currentHf.top_opacity}
                        onChange={(e) => updateCurrentHf({ top_opacity: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <FlipControls
                    flipH={currentHf.top_flip_h}
                    flipV={currentHf.top_flip_v}
                    onToggleH={() => updateCurrentHf({ top_flip_h: !currentHf.top_flip_h })}
                    onToggleV={() => updateCurrentHf({ top_flip_v: !currentHf.top_flip_v })}
                  />
                </div>

                {/* Bottom Watermark */}
                <div className="border border-gray-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-gray-900">Gambar Watermark Bawah</h4>
                    <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentHf.show_bottom_watermark}
                        onChange={(e) => updateCurrentHf({ show_bottom_watermark: e.target.checked })}
                      />
                      Tampilkan
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium cursor-pointer hover:bg-blue-100">
                      {uploadingField === 'bottom' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      Upload Gambar
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleImageUpload('bottom', f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {(['/watermark.png', '/watermark2.png', '/watermark3.png'] as const).map((preset, i) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateCurrentHf({ bottom_image_url: preset, show_bottom_watermark: true })}
                        className={`px-2 py-1 text-[11px] rounded border ${
                          currentHf.bottom_image_url === preset ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600'
                        }`}
                      >
                        Preset {i + 1}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Posisi</label>
                      <select
                        value={currentHf.bottom_position}
                        onChange={(e) => updateCurrentHf({ bottom_position: e.target.value as HeaderFooterDocConfig['bottom_position'] })}
                        className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs bg-white"
                      >
                        <option value="bottom-right">Kanan Bawah</option>
                        <option value="bottom-center">Tengah Bawah</option>
                        <option value="bottom-left">Kiri Bawah</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Lebar ({currentHf.bottom_width_px}px)</label>
                      <input
                        type="range"
                        min={120}
                        max={480}
                        step={10}
                        value={currentHf.bottom_width_px}
                        onChange={(e) => updateCurrentHf({ bottom_width_px: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Opacity ({Math.round(currentHf.bottom_opacity * 100)}%)</label>
                      <input
                        type="range"
                        min={0.05}
                        max={0.85}
                        step={0.05}
                        value={currentHf.bottom_opacity}
                        onChange={(e) => updateCurrentHf({ bottom_opacity: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <FlipControls
                    flipH={currentHf.bottom_flip_h}
                    flipV={currentHf.bottom_flip_v}
                    onToggleH={() => updateCurrentHf({ bottom_flip_h: !currentHf.bottom_flip_h })}
                    onToggleV={() => updateCurrentHf({ bottom_flip_v: !currentHf.bottom_flip_v })}
                  />
                </div>

                {/* Footer Logo */}
                <div className="border border-gray-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-gray-900">Footer Surat</h4>
                    <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentHf.show_footer}
                        onChange={(e) => updateCurrentHf({ show_footer: e.target.checked })}
                      />
                      Tampilkan
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium cursor-pointer hover:bg-blue-100">
                      {uploadingField === 'footer' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      Upload Logo Footer
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleImageUpload('footer', f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {(['/watermark2.png', '/watermark3.png', '/watermark.png'] as const).map((preset, i) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateCurrentHf({ footer_logo_url: preset, show_footer: true })}
                        className={`px-2 py-1 text-[11px] rounded border ${
                          currentHf.footer_logo_url === preset ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600'
                        }`}
                      >
                        Preset {i + 1}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => updateCurrentHf({ footer_logo_url: '' })}
                      className="px-2 py-1 text-[11px] rounded border border-gray-200 text-gray-500 hover:bg-gray-50"
                    >
                      Tanpa Logo
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Posisi Logo Footer</label>
                      <select
                        value={currentHf.footer_logo_position}
                        onChange={(e) => updateCurrentHf({ footer_logo_position: e.target.value as HeaderFooterDocConfig['footer_logo_position'] })}
                        className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs bg-white"
                      >
                        <option value="left">Kiri</option>
                        <option value="center">Tengah</option>
                        <option value="right">Kanan</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-500 mb-1">Tinggi Logo ({currentHf.footer_logo_height_px}px)</label>
                      <input
                        type="range"
                        min={16}
                        max={72}
                        step={2}
                        value={currentHf.footer_logo_height_px}
                        onChange={(e) => updateCurrentHf({ footer_logo_height_px: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <FlipControls
                    flipH={currentHf.footer_flip_h}
                    flipV={currentHf.footer_flip_v}
                    onToggleH={() => updateCurrentHf({ footer_flip_h: !currentHf.footer_flip_h })}
                    onToggleV={() => updateCurrentHf({ footer_flip_v: !currentHf.footer_flip_v })}
                  />

                  <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={currentHf.footer_show_contact}
                      onChange={(e) => updateCurrentHf({ footer_show_contact: e.target.checked })}
                    />
                    Tampilkan alamat & kontak perusahaan di footer
                  </label>
                </div>
              </div>

              {/* Live Preview */}
              <div className="xl:col-span-7">
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                  Preview Tampilan Surat ({LAYOUT_DOCS.find((d) => d.key === selectedLayoutDoc)?.label})
                </div>
                <div className="border border-gray-200 rounded-xl bg-gray-100 p-3 sm:p-5 overflow-x-auto">
                  <div
                    className="preview-doc-container bg-white mx-auto shadow-md relative overflow-hidden text-gray-800"
                    style={{ width: '640px', minHeight: '780px' }}
                  >
                    <DocumentWatermarkFooter docType={selectedLayoutDoc} configOverride={currentHf} isPreview />

                    <div className="relative z-10 px-8 pt-7 pb-28">
                      {/* Header Kop */}
                      <div className="flex justify-between items-center pb-4">
                        <div className="flex items-center gap-3">
                          {company?.logo_url ? (
                            <img
                              src={getDriveImageUrl(company.logo_url)}
                              alt="Logo"
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 object-contain"
                            />
                          ) : (
                            <div className="w-16 h-16 border border-gray-200 rounded flex items-center justify-center text-[10px] text-gray-300">
                              Logo
                            </div>
                          )}
                          <div>
                            <div className="text-blue-900 font-bold text-sm">{company?.name || 'PT. Morgan Powerindo Amerta'}</div>
                            <div className="text-[11px] text-gray-500 max-w-[300px]">{company?.address || 'Alamat Perusahaan'}</div>
                          </div>
                        </div>
                        <span className="inline-block bg-blue-800 text-white font-bold tracking-widest text-[10px] uppercase px-2.5 py-1 rounded">
                          {previewBadge}
                        </span>
                      </div>

                      {/* Mock Info */}
                      <div className="grid grid-cols-2 gap-4 my-4 text-xs">
                        <div className="space-y-1">
                          <div><span className="text-gray-500">Customer / Vendor:</span> <span className="font-semibold">PT Contoh Mitra</span></div>
                          <div className="text-gray-500">Jl. Raya Contoh No. 123, Surabaya</div>
                        </div>
                        <div className="space-y-1">
                          <div><span className="text-gray-500">No:</span> <span className="font-bold">001/MPA/2026</span></div>
                          <div><span className="text-gray-500">Tanggal:</span> 20 Des 2026</div>
                        </div>
                      </div>

                      {/* Mock Table */}
                      <table className="w-full border-collapse border border-black text-xs my-5">
                        <thead>
                          <tr className="bg-blue-900 text-white">
                            <th className="py-2 px-2.5 border border-black text-center w-10">No</th>
                            <th className="py-2 px-2.5 border border-black text-left">Item / Spesifikasi</th>
                            <th className="py-2 px-2.5 border border-black text-right w-14">Qty</th>
                            <th className="py-2 px-2.5 border border-black text-right w-28">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="py-2 px-2.5 border border-black text-center">1</td>
                            <td className="py-2 px-2.5 border border-black">Contoh Item Pengadaan Barang</td>
                            <td className="py-2 px-2.5 border border-black text-right">2</td>
                            <td className="py-2 px-2.5 border border-black text-right font-semibold">Rp 2.500.000</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Mock Signature */}
                      <div className="flex justify-between items-end mt-10 text-xs">
                        <div className="w-20 h-20 border border-dashed border-gray-300 flex items-center justify-center text-[10px] text-gray-400 text-center p-1">
                          QR Verifikasi
                        </div>
                        <div className="text-center min-w-[160px]">
                          <p>Hormat kami,</p>
                          <p className="font-semibold">{company?.name || 'PT. Morgan Powerindo Amerta'}</p>
                          <div className="h-14" />
                          <p className="font-bold underline">{previewSignerName}</p>
                          <p className="text-gray-600">{previewSignerPos}</p>
                        </div>
                      </div>
                    </div>

                    {/* Footer styling inside preview */}
                    <style>{`
                      .preview-doc-container .print-page-footer {
                        position: absolute;
                        bottom: 0;
                        left: 0;
                        right: 0;
                        padding: 10px 32px;
                        pointer-events: none;
                      }
                    `}</style>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-gray-100">
              <Button onClick={handleSaveHeaderFooter} loading={saveSetting.isPending} requiresConnection className="gap-2">
                <Save className="w-4 h-4" />
                Simpan Pengaturan Header & Footer
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

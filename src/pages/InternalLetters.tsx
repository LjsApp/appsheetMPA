import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Printer, Plus, Pencil, SendHorizonal, X, FileText } from "lucide-react";
import { PageHeader, Button } from "@/components/ui";
import { useInternalLetters, useSaveInternalLetter, useDeleteInternalLetter, usePoIns, useVendors, useCompany, useSaveNotification, useUploadFile, useDocumentSettings, useUsers } from "@/hooks/useData";
import { generateAndUploadPdf } from "@/lib/pdfGenerator";
import { resetVerificationOnRequest, isUserVerifierFor } from "@/lib/documentSettings";
import { VerificationVerifierList } from "@/components/VerificationStatusPanel";
import { useAuthStore } from "@/store/authStore";
import { formatCurrency, formatDate, getDriveImageUrl } from "@/lib/utils";
import AddInternalLetterModal from "@/components/AddInternalLetterModal";
import TableToolbar from "@/components/TableToolbar";
import type { InternalLetter } from "@/types";
import { toast } from '@/store/toastStore';

const toDateInput = (d?: string | null) => {
  if (!d) return "";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return "";
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

function TypeBadge({ type }: { type?: string }) {
  if (!type || type === "Full") return null;
  return (
    <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide ${type === "DP" ? "bg-orange-100 text-orange-700" : "bg-blue-100 text-blue-700"}`}>
      {type}
    </span>
  );
}

export default function InternalLetters() {
  const navigate = useNavigate();
  const user = useAuthStore(state => state.user);
  const { data: letters = [], isLoading, refetch } = useInternalLetters();
  const { data: poIns = [] } = usePoIns();
  const { data: vendors = [] } = useVendors();
  const { data: company } = useCompany();
  const { data: users = [] } = useUsers();
  const { settings: docSettings } = useDocumentSettings();
  const saveIL = useSaveInternalLetter();
  const deleteIL = useDeleteInternalLetter();
  const saveNotification = useSaveNotification();
  const uploadFile = useUploadFile();

  const [showAddModal, setShowAddModal] = useState(false);
  const [search, setSearch] = useState("");
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [editModal, setEditModal] = useState<{ isOpen: boolean; letter: InternalLetter | null }>({ isOpen: false, letter: null });
  const [editNumber, setEditNumber] = useState("");
  const [editTanggal, setEditTanggal] = useState("");
  const [editPerihal, setEditPerihal] = useState("");
  const [editFranco, setEditFranco] = useState("");
  const [editType, setEditType] = useState("Full");
  const [editBuktiUrl, setEditBuktiUrl] = useState<string | null>(null);
  const [editBuktiFile, setEditBuktiFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [mintaVerifId, setMintaVerifId] = useState<string | null>(null);

  const isCreatorIlVerifier = isUserVerifierFor(user?.id, 'internal_letter', docSettings);

  const handleMintaVerifikasi = async (letter: InternalLetter) => {
    if (isCreatorIlVerifier && !letter.bukti_tf_url) {
      toast.info('Karena Anda verifikator Internal Letter, silakan unggah Bukti Transfer terlebih dahulu di halaman detail atau edit surat.');
      navigate(`/internal-letters/${letter.id}`);
      return;
    }
    if (!window.confirm(`Minta verifikasi untuk IL: ${letter.internal_letter_number}?`)) return;
    setMintaVerifId(letter.id);
    const reqState = resetVerificationOnRequest('internal_letter', user, docSettings, users);
    try {
      await saveIL.mutateAsync({
        ...letter,
        verification_status: reqState.verification_status,
        verifications: reqState.verifications,
        verification_note: reqState.verification_note,
        ...(reqState.verified_by ? { verified_by: reqState.verified_by, verified_date: reqState.verified_date } : {}),
        updated_date: new Date().toISOString()
      });
      if (reqState.notifyUserIds.length > 0) {
        try {
          await saveNotification.mutateAsync({
            id: Date.now().toString(),
            from_user_id: user?.id || 'system',
            from_user_name: user?.name || 'System',
            to_user_id: reqState.notifyUserIds.join(','),
            type: 'verification_request',
            ref_type: 'internal_letter',
            ref_id: letter.id,
            ref_number: letter.internal_letter_number,
            message: `${user?.name || 'Staff'} meminta verifikasi Internal Letter: ${letter.internal_letter_number}`,
            is_read: false,
            created_date: new Date().toISOString()
          });
        } catch { /* notifikasi gagal, status sudah berubah */ }
      }
      refetch();
    } catch {
      toast.error('Gagal mengubah status verifikasi');
    } finally {
      setMintaVerifId(null);
    }
  };

  const openEdit = (letter: InternalLetter) => {
    setEditNumber(letter.internal_letter_number || "");
    setEditTanggal(toDateInput(letter.tanggal));
    setEditPerihal(letter.perihal || "");
    setEditFranco(letter.franco || "");
    setEditType(letter.type || "Full");
    setEditBuktiUrl(letter.bukti_tf_url || null);
    setEditBuktiFile(null);
    setEditModal({ isOpen: true, letter });
  };

  const handleSaveEdit = async () => {
    if (!editModal.letter) return;
    setIsSaving(true);
    try {
      let finalBuktiUrl = editBuktiUrl;
      if (editBuktiFile) {
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string).split(',')[1]);
          reader.readAsDataURL(editBuktiFile);
        });
        const res = await uploadFile.mutateAsync({
          filename: editBuktiFile.name,
          mimeType: editBuktiFile.type,
          base64,
          module: 'Internal Letter',
          entityName: editModal.letter.vendor_name || '',
          docReference: editModal.letter.internal_letter_number || editModal.letter.id
        });
        finalBuktiUrl = typeof res === 'string' ? res : (res as any)?.url || '';
      }

      const updatedLetter = {
        ...editModal.letter,
        internal_letter_number: editNumber,
        tanggal: editTanggal,
        perihal: editPerihal,
        franco: editFranco,
        type: editType as any,
        bukti_tf_url: finalBuktiUrl || undefined,
        updated_date: new Date().toISOString(),
      };
      await saveIL.mutateAsync(updatedLetter);

      // Generate updated PDF in background (replaces existing file by name)
      const typeSuffix = editType && editType !== 'Full' ? ` (${editType.toUpperCase()})` : '';
      const safeNum = String(editNumber + typeSuffix).replace(/\//g, '_');
      const pdfFilename = `PT MPA_${safeNum}_${(editModal.letter.vendor_name || '').replace(/\s+/g, '_')}.pdf`;
      generateAndUploadPdf({
        type: 'internal_letter',
        id: editModal.letter.id,
        filename: pdfFilename,
        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({ ...vars, replaceByName: true }),
        module: 'Internal Letter',
        entityName: editModal.letter.vendor_name || '',
        docReference: editModal.letter.id,
      }).then(pdfUrl => {
        saveIL.mutate({ ...updatedLetter, dokumen: pdfUrl });
      }).catch(e => console.warn('PDF generation failed:', e));

      setEditModal({ isOpen: false, letter: null });
      setEditBuktiFile(null);
      refetch();
      toast.success('Internal Letter berhasil diperbarui');
    } catch { toast.error("Gagal menyimpan"); }
    finally { setIsSaving(false); }
  };

  // handleDelete kept for future use
  const handleDelete = async (id: string) => {
    if (!confirm("Hapus Internal Letter ini?")) return;
    await deleteIL.mutateAsync(id);
    refetch();
  };
  void handleDelete; // suppress unused warning

  // Group by po_in_id — same pattern as PO Out groups by quotation_id
  const groupedLetters = useMemo(() => {
    const groups = new Map<string, InternalLetter[]>();
    letters.forEach(l => {
      const key = l.po_in_id || l.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(l);
    });
    return Array.from(groups.values());
  }, [letters]);

  const filteredGroups = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return groupedLetters;
    return groupedLetters.filter(group =>
      group.some(l =>
        l.customer_name?.toLowerCase().includes(q) ||
        l.internal_letter_number?.toLowerCase().includes(q) ||
        l.vendor_name?.toLowerCase().includes(q)
      )
    );
  }, [groupedLetters, search]);

  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / rowsPerPage));
  const paginatedGroups = filteredGroups.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Internal Letter"
        subtitle={`${letters.length} Surat Pengajuan RAB`}
        action={
          <Button onClick={() => setShowAddModal(true)} className="gap-2">
            <Plus className="w-4 h-4" />
            Tambah Internal Letter
          </Button>
        }
      />

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <TableToolbar
          search={search}
          onSearchChange={s => { setSearch(s); setCurrentPage(1); }}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={n => { setRowsPerPage(n); setCurrentPage(1); }}
          totalRows={filteredGroups.reduce((acc, g) => acc + g.length, 0)}
          searchPlaceholder="Cari customer, vendor, no. IL..."
        />

        {isLoading ? (
          <div className="flex h-32 items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          </div>
        ) : letters.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-gray-500">
            Belum ada data Internal Letter
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-gray-600 font-medium border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">CUSTOMER</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">NO. INTERNAL LETTER</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">VENDOR</th>
                  <th className="px-6 py-4 text-center text-xs uppercase tracking-wide">JML ITEM</th>
                  <th className="px-6 py-4 text-right text-xs uppercase tracking-wide">TOTAL NILAI</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">STATUS</th>
                  <th className="px-6 py-4 text-xs uppercase tracking-wide">BUKTI TF</th>
                  <th className="px-6 py-4 text-right text-xs uppercase tracking-wide">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginatedGroups.map((group) => {
                  return group.map((letter, index) => {
                    let itemsCount = letter.jumlah_item || 0;
                    const poIn = poIns.find(p => p.id === letter.po_in_id);

                    return (
                      <tr key={letter.id} className="hover:bg-gray-50/50 transition-colors">
                        {index === 0 && (
                          <td rowSpan={group.length} className="px-6 py-4 align-top border-r border-gray-100 bg-white">
                            <div className="flex flex-col">
                              <span className="font-semibold text-gray-900">{letter.customer_name || "—"}</span>
                              {poIn?.judul && (
                                <span className="text-xs text-gray-500 font-medium truncate max-w-[200px]" title={poIn.judul}>{poIn.judul}</span>
                              )}
                              <span className="text-[11px] text-gray-400 font-mono mt-0.5">{poIn?.po_in_number || "—"}</span>
                            </div>
                          </td>
                        )}

                        <td className="px-6 py-4 font-mono text-xs font-semibold text-violet-700">
                          <div className="flex items-center gap-2">
                            <span>{letter.internal_letter_number}</span>
                            <TypeBadge type={letter.type} />
                          </div>
                          {letter.tanggal && (
                            <div className="text-[11px] text-gray-400 font-sans mt-0.5">{formatDate(letter.tanggal)}</div>
                          )}
                        </td>

                        <td className="px-6 py-4 font-medium text-gray-900 whitespace-nowrap">{letter.vendor_name}</td>

                        <td className="px-6 py-4 text-center text-gray-600">{itemsCount}</td>

                        <td className="px-6 py-4 text-right font-semibold text-gray-900">
                          {formatCurrency(Number(letter.total_nilai))}
                        </td>

                        <td className="px-6 py-4">
                          {letter.verification_status === 'Terverifikasi' ? (
                            <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                              Terverifikasi
                            </span>
                          ) : letter.verification_status === 'Ditolak' ? (
                            <div className="flex flex-col gap-1">
                              <span className="inline-flex w-max items-center px-2 py-1 rounded-md text-[11px] font-medium bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20" title={letter.verification_note}>
                                Ditolak
                              </span>
                              <span className="text-[10px] text-gray-500 italic max-w-[120px] truncate" title={letter.verification_note}>Note: {letter.verification_note}</span>
                            </div>
                          ) : letter.verification_status === 'Menunggu Verifikasi' ? (
                            <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20">
                              Menunggu Verifikasi
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-medium bg-gray-50 text-gray-700 ring-1 ring-inset ring-gray-600/20">
                              Perlu Verifikasi
                            </span>
                          )}
                          <VerificationVerifierList doc={letter} docType="internal_letter" compact />
                        </td>

                        <td className="px-6 py-4">
                          {letter.bukti_tf_url ? (
                            <a
                              href={letter.bukti_tf_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-blue-600 hover:text-blue-800 hover:underline bg-blue-50 px-2 py-1 rounded-md transition-colors whitespace-nowrap"
                            >
                              Lihat Bukti
                            </a>
                          ) : (
                            <span className="text-gray-400 text-xs italic">Belum ada</span>
                          )}
                        </td>

                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Minta Verifikasi — tampil jika belum Terverifikasi / Menunggu Verifikasi */}
                            {(
                              letter.verification_status === 'Perlu Verifikasi' ||
                              letter.verification_status === 'Ditolak' ||
                              !letter.verification_status
                            ) && (
                              <button
                                onClick={() => handleMintaVerifikasi(letter)}
                                disabled={mintaVerifId === letter.id}
                                className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                                title="Minta Verifikasi Pimpinan"
                              >
                                {mintaVerifId === letter.id
                                  ? <Loader2 className="w-3 h-3 animate-spin" />
                                  : <SendHorizonal className="w-3 h-3" />
                                }
                                Minta Verifikasi
                              </button>
                            )}
                            <button
                              onClick={() => openEdit(letter)}
                              className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors"
                              title="Edit Internal Letter"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => navigate(`/internal-letters/${letter.id}`)}
                              className="p-1.5 text-gray-400 hover:text-violet-600 hover:bg-violet-50 rounded transition-colors"
                              title="Cetak / Detail"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100 text-sm">
            <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">←</button>
            <span className="text-gray-500">Hal {currentPage} / {totalPages}</span>
            <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40">→</button>
          </div>
        )}
      </div>

      <AddInternalLetterModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSuccess={() => { setShowAddModal(false); refetch(); toast.success('Internal Letter berhasil ditambahkan'); }}
      />

      {editModal.isOpen && editModal.letter && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl flex flex-col max-h-[92vh]">
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100 flex justify-between items-center shrink-0">
              <h2 className="text-base font-semibold text-gray-900">Edit Internal Letter</h2>
              <button onClick={() => setEditModal({ isOpen: false, letter: null })} className="p-1.5 hover:bg-gray-100 rounded-full transition-colors">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto">
              <div className="bg-gray-50 border border-gray-100 rounded-lg px-4 py-2 text-sm text-gray-600 mb-4">
                Vendor: <span className="font-semibold text-gray-800">{editModal.letter.vendor_name}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Kolom Kiri */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">No. Internal Letter</label>
                    <input type="text" value={editNumber} onChange={e => setEditNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">Tanggal</label>
                    <input type="date" value={editTanggal} onChange={e => setEditTanggal(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">Perihal</label>
                    <input type="text" value={editPerihal} onChange={e => setEditPerihal(e.target.value)}
                      placeholder="mis. Pengadaan Filter Element"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-400" />
                  </div>
                </div>

                {/* Kolom Kanan */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-2">Franco</label>
                    <div className="space-y-2">
                      <label className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${editFranco === company?.address ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:border-blue-300'}`}>
                        <div className="mt-0.5">
                          <input 
                            type="radio" 
                            name="franco"
                            className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500"
                            checked={editFranco === company?.address}
                            onChange={() => setEditFranco(company?.address || "")}
                          />
                        </div>
                        <div>
                          <div className="text-sm font-medium text-gray-900">Alamat Perusahaan</div>
                          <div className="text-xs text-gray-500 mt-0.5 line-clamp-2">{company?.address || "-"}</div>
                        </div>
                      </label>

                      {editModal.letter?.vendor_id && (
                        <label className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${editFranco === vendors.find(v => v.id === editModal.letter?.vendor_id)?.address ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:border-blue-300'}`}>
                          <div className="mt-0.5">
                            <input 
                              type="radio" 
                              name="franco"
                              className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500"
                              checked={editFranco === vendors.find(v => v.id === editModal.letter?.vendor_id)?.address}
                              onChange={() => setEditFranco(vendors.find(v => v.id === editModal.letter?.vendor_id)?.address || "")}
                            />
                          </div>
                          <div>
                            <div className="text-sm font-medium text-gray-900">Alamat Vendor</div>
                            <div className="text-xs text-gray-500 mt-0.5 line-clamp-2">{vendors.find(v => v.id === editModal.letter?.vendor_id)?.address || "-"}</div>
                          </div>
                        </label>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section Bukti Transfer */}
              <div className="mt-5 pt-4 border-t border-gray-100">
                <label className="block text-xs font-semibold text-gray-700 mb-2">
                  Bukti Transfer Pembayaran {editBuktiUrl ? '(Ganti File)' : '(opsional)'}
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {editBuktiUrl ? (
                    <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center flex-shrink-0 text-emerald-700">
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-emerald-950">Bukti Transfer Saat Ini</p>
                              <a
                                href={editBuktiUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] text-emerald-700 font-medium hover:underline inline-flex items-center gap-1"
                              >
                                Lihat File ↗
                              </a>
                            </div>
                          </div>
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full shrink-0">
                            Terupload
                          </span>
                        </div>

                        <div className="bg-white border border-emerald-100 rounded-lg p-2 flex items-center justify-center overflow-hidden max-h-36">
                          <img
                            src={getDriveImageUrl(editBuktiUrl)}
                            alt="Bukti Transfer Sebelumnya"
                            referrerPolicy="no-referrer"
                            className="max-h-32 max-w-full object-contain rounded"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = 'none';
                            }}
                          />
                        </div>
                      </div>
                      <p className="text-[10.5px] text-gray-500 mt-2">
                        Pilih file di samping jika ingin mengganti bukti transfer ini.
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl text-center flex flex-col items-center justify-center text-gray-400 min-h-[110px]">
                      <FileText className="w-7 h-7 mb-1 text-gray-300" />
                      <span className="text-xs">Belum ada bukti transfer terupload</span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <input
                      type="file"
                      onChange={e => setEditBuktiFile(e.target.files?.[0] || null)}
                      className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 file:mr-3 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                      accept="image/*,.pdf"
                    />
                    {editBuktiFile && (
                      <p className="text-xs text-blue-600 font-medium truncate">
                        File baru dipilih: {editBuktiFile.name}
                      </p>
                    )}
                    <p className="text-[11px] text-gray-400">
                      Format file: Gambar (JPG, PNG) atau dokumen PDF. Bukti transfer akan otomatis tercetak pada lampiran dokumen PDF.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setEditModal({ isOpen: false, letter: null })}>Batal</Button>
              <Button onClick={handleSaveEdit} loading={isSaving}>Simpan</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
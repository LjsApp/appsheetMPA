import { useState, useMemo, useEffect } from 'react';
import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Printer, Plus, Pencil, X, Upload, FileText, SendHorizonal, Trash2 } from 'lucide-react';
import { PageHeader, Button } from '@/components/ui';
import { usePurchaseOrdersPaged, usePoIns, useSavePurchaseOrder, useDeletePurchaseOrder, useUploadFile, useSaveNotification, useVendors, useDocumentSettings, useUsers } from '@/hooks/useData';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { PurchaseOrder, NeracaQuotation } from '@/types';
import { formatCurrency, formatDate, generateId } from '@/lib/utils';
import { resetVerificationOnRequest } from '@/lib/documentSettings';
import { VerificationVerifierList } from '@/components/VerificationStatusPanel';
import AddPoOutModal from '@/components/AddPoOutModal';
import GeneratePoModal from '@/components/GeneratePoModal';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import TableToolbar from '@/components/TableToolbar';
import DraftIndicator from '@/components/DraftIndicator';
import OfflineState from '@/components/OfflineState';
import { useFormDraft } from '@/hooks/useFormDraft';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useAuthStore } from '@/store/authStore';
import { generateAndUploadPdf } from '@/lib/pdfGenerator';
import { toast } from '@/store/toastStore';

interface PoOutEditDraft {
  editPoNumber: string;
  editCreatedDate: string;
  editDueDate: string;
  editSubject: string;
  editRefDate: string;
  editRef: string;
}

export default function PurchaseOrders() {
  const online = useOnlineStatus();
  const user = useAuthStore(state => state.user);
  const navigate = useNavigate();
  const { data: poIns = [], isLoading: loadingPoIns, refetch: refetchPoIns } = usePoIns();
  const { data: vendors = [] } = useVendors();
  const { data: users = [] } = useUsers();
  const { settings: docSettings } = useDocumentSettings();
  
  
  const savePO = useSavePurchaseOrder();
  const deletePO = useDeletePurchaseOrder();
  const saveNotification = useSaveNotification();

  const [requestingVerificationId, setRequestingVerificationId] = useState<string | null>(null);
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; po: PurchaseOrder | null }>({ isOpen: false, po: null });

  const [showAddModal, setShowAddModal] = useState(false);
  const [generatingPoQt, setGeneratingPoQt] = useState<NeracaQuotation | null>(null);
  const [search, setSearch] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 300);
  const { data, isLoading: loadingPOs, refetch: refetchPOs } = usePurchaseOrdersPaged({
    search: debouncedSearch || undefined,
    limit: rowsPerPage,
    offset: (currentPage - 1) * rowsPerPage,
  });
  const purchaseOrders = useMemo(() => data?.items ?? [], [data]);
  const total = data?.total ?? 0;
  const totalRows = data?.total_items ?? total;
  const isLoading = loadingPOs || loadingPoIns;
  const refetchAll = () => { void refetchPOs(); void refetchPoIns(); };

  // Edit modal state
  const [editModal, setEditModal] = useState<{ isOpen: boolean; po: PurchaseOrder | null }>({ isOpen: false, po: null });
  const [editPoNumber, setEditPoNumber] = useState('');
  const [editCreatedDate, setEditCreatedDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editRefDate, setEditRefDate] = useState('');
  const [editRef, setEditRef] = useState('');
  const [existingDocs, setExistingDocs] = useState<any[]>([]);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const uploadFile = useUploadFile();

  // Draft autosave (anti putus koneksi) — per dokumen PO Out.
  const poOutDraftKey = editModal.isOpen && editModal.po ? `po-out-edit:${editModal.po.id}` : null;
  const { load: loadPoOutDraft, save: savePoOutDraft, clear: clearPoOutDraft, savedAt: poOutSavedAt, restored: poOutRestored } =
    useFormDraft<PoOutEditDraft>(poOutDraftKey, { enabled: editModal.isOpen });

  const [prevEditOpen, setPrevEditOpen] = useState(false);
  if (prevEditOpen !== editModal.isOpen) {
    setPrevEditOpen(editModal.isOpen);
    if (editModal.isOpen) {
      const d = loadPoOutDraft();
      if (d) {
        setEditPoNumber(d.editPoNumber ?? '');
        setEditCreatedDate(d.editCreatedDate ?? '');
        setEditDueDate(d.editDueDate ?? '');
        setEditSubject(d.editSubject ?? '');
        setEditRefDate(d.editRefDate ?? '');
        setEditRef(d.editRef ?? '');
      }
    }
  }

  useEffect(() => {
    if (!editModal.isOpen) return;
    savePoOutDraft({ editPoNumber, editCreatedDate, editDueDate, editSubject, editRefDate, editRef });
  }, [editModal.isOpen, savePoOutDraft, editPoNumber, editCreatedDate, editDueDate, editSubject, editRefDate, editRef]);

  const handleContinueAdd = (qt: NeracaQuotation) => {
    setShowAddModal(false);
    setGeneratingPoQt(qt);
  };

  // Helper: convert any date string to yyyy-MM-dd for input[type=date]
  const toDateInput = (dateStr?: string | null): string => {
    if (!dateStr || dateStr === '-' || dateStr === 'null' || dateStr === 'undefined') return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const openEdit = (po: PurchaseOrder) => {
    setEditPoNumber(po.po_number || '');
    setEditCreatedDate(toDateInput(po.created_date));
    setEditDueDate(toDateInput(po.due_date));
    setEditSubject(po.subject || '');
    setEditRefDate(toDateInput(po.ref_date));
    setEditRef(po.ref || '');
    let docs: any[] = [];
    if (po.dokumen) {
      try {
        const parsed = JSON.parse(po.dokumen);
        if (Array.isArray(parsed)) {
          docs = parsed.filter(d => {
            const name = typeof d === 'string' ? d : d?.name || '';
            return !(name.startsWith('PT MPA_') && (name.includes('/PO/') || name.includes('_PO_')));
          });
        }
      } catch {}
    }
    setExistingDocs(docs);
    setNewFiles([]);

    setEditModal({ isOpen: true, po });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setNewFiles(prev => [...prev, ...Array.from(e.target.files as FileList)]);
    }
  };

  const removeExistingDoc = (idx: number) => {
    setExistingDocs(prev => prev.filter((_, i) => i !== idx));
  };

  const removeNewFile = (idx: number) => {
    setNewFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSaveEdit = async () => {
    if (!editModal.po) return;
    setIsSaving(true);
    try {
      let finalDocs = [...existingDocs];
      if (newFiles.length > 0) {
        let fileIdx = 1;
        for (const file of newFiles) {
          const finalFilename = file.name;
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve((reader.result as string).split(',')[1]);
            reader.readAsDataURL(file);
          });
          const res = await uploadFile.mutateAsync({ 
            filename: finalFilename, 
            mimeType: file.type, 
            base64,
            module: 'PO Out',
            entityName: editModal.po.vendor_name || editModal.po.vendor_id || '',
            docReference: editModal.po.po_number || editModal.po.id
          });
          const fileUrl = typeof res === 'string' ? res : (res as any)?.url;
          if (fileUrl) finalDocs.push({ name: finalFilename, url: fileUrl });
          fileIdx++;
        }
      }

      await savePO.mutateAsync({
        ...editModal.po,
        po_number: editPoNumber,
        created_date: editCreatedDate ? new Date(editCreatedDate).toISOString() : editModal.po.created_date,
        due_date: editDueDate || undefined,
        subject: editSubject,
        ref_date: editRefDate || undefined,
        ref: editRef,
        dokumen: JSON.stringify(finalDocs),
        updated_date: new Date().toISOString(),
      });

      // Generate updated PDF in background (replaces existing file by name)
      const vCode = vendors.find(v => v.id === editModal.po?.vendor_id)?.code || '';
      const safeNum = String(editPoNumber).replace(/\//g, '_');
      const pdfFilename = `PT MPA_${safeNum}_${vCode}.pdf`;
      const poData = { ...editModal.po, po_number: editPoNumber, dokumen: JSON.stringify(finalDocs) };
      generateAndUploadPdf({
        type: 'po_out',
        id: editModal.po.id,
        filename: pdfFilename,
        uploadFileMutateAsync: (vars) => uploadFile.mutateAsync({ ...vars, replaceByName: true }),
        module: 'PO Out',
        entityName: editModal.po.vendor_name || '',
        docReference: editModal.po.id,
      }).then(pdfUrl => {
        savePO.mutate({ ...poData, pdf_url: pdfUrl });
      }).catch(e => console.warn('PDF generation failed:', e));

      clearPoOutDraft();
      setEditModal({ isOpen: false, po: null });
      setNewFiles([]);
      toast.success('PO Out berhasil diperbarui');
    } catch {
      toast.error('Gagal menyimpan perubahan PO Out');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestVerification = async (po: PurchaseOrder) => {
    if (!window.confirm(`Minta verifikasi untuk PO: ${po.po_number}?`)) return;
    setRequestingVerificationId(po.id);
    const reqState = resetVerificationOnRequest('po_out', user, docSettings, users);
    try {
      await savePO.mutateAsync({
        ...po,
        verification_status: reqState.verification_status,
        verifications: reqState.verifications,
        verification_note: reqState.verification_note,
        ...(reqState.verified_by ? { verified_by: reqState.verified_by, verified_date: reqState.verified_date } : {}),
        updated_date: new Date().toISOString()
      });
    } catch {
      toast.error('Gagal mengubah status PO');
      setRequestingVerificationId(null);
      return;
    }

    if (reqState.notifyUserIds.length > 0) {
      try {
        await saveNotification.mutateAsync({
          id: generateId('NOTIF'),
          from_user_id: user?.id || 'system',
          from_user_name: user?.name || 'System',
          to_user_id: reqState.notifyUserIds.join(','),
          type: 'verification_request',
          ref_type: 'po',
          ref_id: po.id,
          ref_number: po.po_number,
          message: `User ${user?.name} meminta verifikasi PO: ${po.po_number}`,
          is_read: false,
          created_date: new Date().toISOString()
        });
      } catch (e) {
        console.warn('Notifikasi gagal dikirim, tapi status PO sudah diubah:', e);
      }
    }
    setRequestingVerificationId(null);
  };

  // Data dari server sudah terpaginasi per GRUP (satu halaman = sejumlah grup).
  // Kita hanya mengelompokkan ulang baris flat per quotation_id||id untuk rowSpan.
  const groupedPOs = useMemo(() => {
    const groups: PurchaseOrder[][] = [];
    const indexByKey = new Map<string, number>();
    purchaseOrders.forEach(po => {
      const key = po.quotation_id || po.id;
      let idx = indexByKey.get(key);
      if (idx === undefined) {
        idx = groups.length;
        indexByKey.set(key, idx);
        groups.push([]);
      }
      groups[idx].push(po);
    });
    return groups;
  }, [purchaseOrders]);

  const totalPages = Math.max(1, Math.ceil(total / rowsPerPage));

  return (
    <div className="space-y-6">
      <PageHeader
        title="PO Out"
        subtitle={`${totalRows} PO Out`}
        action={
          <Button requiresConnection onClick={() => setShowAddModal(true)} className="gap-2">
            <Plus className="w-4 h-4" />
            Tambah PO Out
          </Button>
        }
      />

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <TableToolbar
          search={search}
          onSearchChange={v => { setSearch(v); setCurrentPage(1); }}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={v => { setRowsPerPage(v); setCurrentPage(1); }}
          totalRows={totalRows}
          searchPlaceholder="Cari customer, vendor, no. PO..."
        />
        {isLoading ? (
          online ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            </div>
          ) : (
            <OfflineState onRetry={refetchAll} />
          )
        ) : purchaseOrders.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-gray-500">
            Belum ada data PO Out
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-gray-600 font-medium border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4">CUSTOMER</th>
                  <th className="px-6 py-4">NO. PO OUT</th>
                  <th className="px-6 py-4">VENDOR</th>
                  <th className="px-6 py-4 text-center">JML ITEM</th>
                  <th className="px-6 py-4 text-right">TOTAL NILAI</th>
                  <th className="px-6 py-4">STATUS</th>
                  <th className="px-6 py-4">DOKUMEN</th>
                  {user?.is_super_admin && <th className="px-6 py-4">DIKERJAKAN OLEH</th>}
                  <th className="px-6 py-4 text-right">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {groupedPOs.map((group) => {
                  return group.map((po, index) => {
                    const poIn = poIns.find(p => p.quotation_id === po.quotation_id);
                    const customerName = po._customer_name || poIn?.customer_name || '';
                    const judulPo = po._judul_po || poIn?.judul || '';
                    const poInNumber = po._po_in_number || poIn?.po_in_number || '';

                    return (
                      <tr key={po.id} className="hover:bg-gray-50/50 transition-colors">
                        {index === 0 && (
                          <td rowSpan={group.length} className="px-6 py-4 align-top border-r border-gray-100 bg-white">
                            <div className="flex flex-col">
                              <span className="font-semibold text-gray-900">{customerName || '—'}</span>
                              <span className="text-xs text-gray-500 font-medium truncate max-w-[200px]" title={judulPo}>{judulPo || '—'}</span>
                              <span className="text-[11px] text-gray-400 font-mono mt-0.5">{poInNumber || '—'}</span>
                            </div>
                          </td>
                        )}
                        <td className="px-6 py-4 font-mono text-xs font-semibold text-violet-700">
                          <div className="flex items-center gap-2">
                            <span>{po.po_number}</span>
                            {po.type && po.type !== 'Full' && (
                              <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide ${po.type === 'DP' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                                {po.type}
                              </span>
                            )}
                          </div>
                          {po.created_date && <div className="text-[11px] text-gray-400 font-sans mt-0.5">{formatDate(po.created_date)}</div>}
                        </td>
                        <td className="px-6 py-4 font-medium text-gray-900 whitespace-nowrap">
                          {po.vendor_name}
                        </td>
                        <td className="px-6 py-4 text-center text-gray-600">
                          {po.jumlah_item}
                        </td>
                        <td className="px-6 py-4 text-right font-semibold text-gray-900">
                          {formatCurrency(Number(po.total_nilai))}
                        </td>
                        <td className="px-6 py-4">
                          <VerificationVerifierList doc={po} docType="po_out" compact />
                        </td>
                        <td className="px-6 py-4">
                          {(() => {
                            let docs: any[] = [];
                            try {
                              const parsed = JSON.parse(po.dokumen);
                              if (Array.isArray(parsed)) {
                                docs = parsed.filter(d => {
                                  const name = typeof d === 'string' ? d : d?.name || '';
                                  return !(name.startsWith('PT MPA_') && (name.includes('/PO/') || name.includes('_PO_')));
                                });
                              }
                            } catch {}
                            if (docs.length === 0) return <span className="text-gray-400 text-xs italic">Tidak ada dokumen</span>;
                            return (
                              <div className="flex gap-2 flex-wrap">
                                {docs.map((d: any, idx: number) => (
                                  <a
                                    key={`${po.id}-doc-${idx}`}
                                    href={d.url || d}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-xs text-blue-600 hover:text-blue-800 hover:underline bg-blue-50 px-2 py-1 rounded-md transition-colors"
                                  >
                                    Dok.{idx + 1}
                                  </a>
                                ))}
                              </div>
                            );
                          })()}
                        </td>
                        {user?.is_super_admin && <td className="px-6 py-4 text-xs italic text-gray-500">{po.created_by || '-'}</td>}
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-3">
                            {(po.verification_status === 'Perlu Verifikasi' || po.verification_status === 'Ditolak') && (
                              <button
                                onClick={() => handleRequestVerification(po)}
                                disabled={requestingVerificationId === po.id}
                                className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap"
                                title="Minta Verifikasi"
                              >
                                {requestingVerificationId === po.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <SendHorizonal className="w-3 h-3" />}
                                Minta Verifikasi
                              </button>
                            )}
                            <button
                              onClick={() => openEdit(po)}
                              className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors"
                              title="Edit PO Out"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => navigate(`/po/${po.id}`)}
                              className="p-1.5 text-gray-400 hover:text-violet-600 hover:bg-violet-50 rounded transition-colors"
                              title="Cetak / Detail PO"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setDeleteModal({ isOpen: true, po })}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                              title="Hapus PO Out"
                            >
                              <Trash2 className="w-4 h-4" />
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

      {/* Edit Modal */}
      {editModal.isOpen && editModal.po && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl flex flex-col max-h-[92vh] sm:max-h-[90vh]">
            <div className="flex items-center justify-between p-4 sm:p-6 border-b border-gray-100 shrink-0">
              <h2 className="text-base font-semibold text-gray-900">Edit Dokumen Vendor</h2>
              <button onClick={() => setEditModal({ isOpen: false, po: null })} className="p-1.5 hover:bg-gray-100 rounded-full transition-colors">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto">
              <DraftIndicator savedAt={poOutSavedAt} restored={poOutRestored} onClear={clearPoOutDraft} />
              <div className="bg-gray-50 border border-gray-100 rounded-lg px-4 py-2 text-sm text-gray-600 mb-4">
                Vendor: <span className="font-semibold text-gray-800">{editModal.po.vendor_name}</span>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Kolom Kiri */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">No. PO Out</label>
                    <input
                      value={editPoNumber}
                      onChange={e => setEditPoNumber(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400"
                      placeholder="No. PO Out"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">Date</label>
                    <input
                      type="date"
                      value={editCreatedDate}
                      onChange={e => setEditCreatedDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">Due Date</label>
                    <input
                      type="date"
                      value={editDueDate}
                      onChange={e => setEditDueDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">Subject / Perihal</label>
                    <input
                      value={editSubject}
                      onChange={e => setEditSubject(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400"
                      placeholder="Perihal pengadaan..."
                    />
                  </div>
                </div>

                {/* Kolom Kanan */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">Ref Date</label>
                    <input
                      type="date"
                      value={editRefDate}
                      onChange={e => setEditRefDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-2">Ref (No Dok Vendor)</label>
                    <input
                      value={editRef}
                      onChange={e => setEditRef(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400"
                      placeholder="Ref"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-2">Dokumen Vendor</label>
                  
                  {/* Existing docs */}
                  {existingDocs.length > 0 && (
                    <ul className="mb-2 space-y-1">
                      {existingDocs.map((d, i) => (
                        <li key={i} className="flex items-center gap-2 text-xs text-gray-700 bg-blue-50 rounded px-2 py-1.5">
                          <FileText className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                          <a href={d.url} target="_blank" rel="noreferrer" className="flex-1 truncate text-blue-600 hover:underline">{d.name}</a>
                          <button type="button" onClick={() => removeExistingDoc(i)} className="text-gray-400 hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Upload zone */}
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-gray-200 rounded-lg p-3 text-center cursor-pointer hover:border-violet-300 hover:bg-violet-50/30 transition-colors"
                  >
                    <Upload className="w-5 h-5 text-gray-400 mx-auto mb-1" />
                    <p className="text-xs text-gray-500">Klik untuk unggah dokumen</p>
                    <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileChange} />
                  </div>

                  {/* New files list */}
                  {newFiles.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {newFiles.map((f, i) => (
                        <li key={i} className="flex items-center gap-2 text-xs text-gray-700 bg-gray-50 rounded px-2 py-1.5">
                          <FileText className="w-3.5 h-3.5 text-violet-500 flex-shrink-0" />
                          <span className="flex-1 truncate">{f.name}</span>
                          <button type="button" onClick={() => removeNewFile(i)} className="text-gray-400 hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                  </div>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setEditModal({ isOpen: false, po: null })}>Batal</Button>
              <Button variant="primary" requiresConnection onClick={handleSaveEdit} disabled={isSaving}>
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                Simpan
              </Button>
            </div>
          </div>
        </div>
      )}

      <AddPoOutModal 
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onContinue={handleContinueAdd}
      />

      <GeneratePoModal 
        quotation={generatingPoQt}
        skipPoInForm={true}
        onClose={() => setGeneratingPoQt(null)}
        onSuccess={() => {
          refetchPOs();
          setGeneratingPoQt(null);
        }}
      />

      <DeleteConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, po: null })}
        onConfirm={() => {
          if (!deleteModal.po) return;
          deletePO.mutate(deleteModal.po.id, {
            onSuccess: () => {
              toast.success('PO Out berhasil dihapus');
              setDeleteModal({ isOpen: false, po: null });
              refetchPOs();
            },
            onError: () => toast.error('Gagal menghapus PO Out'),
          });
        }}
        title={deleteModal.po ? `Hapus PO Out ${deleteModal.po.po_number}` : 'Hapus PO Out'}
        description={
          deleteModal.po?.type && deleteModal.po.type !== 'Full'
            ? `PO Out ini bertipe ${deleteModal.po.type}. Hanya baris ini yang akan dihapus; dokumen pasangannya (DP/Sisa) tetap ada. Aksi ini tidak dapat dibatalkan.`
            : 'Yakin ingin menghapus PO Out ini? Aksi ini tidak dapat dibatalkan.'
        }
        isLoading={deletePO.isPending}
      />
    </div>
  );
}

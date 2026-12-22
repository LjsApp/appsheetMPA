import { useState, useMemo, useRef, useEffect } from 'react';
import { Upload, X, FileText } from 'lucide-react';
import Modal from '@/components/Modal';
import { Button } from '@/components/ui';
import DraftIndicator from '@/components/DraftIndicator';
import { useFormDraft } from '@/hooks/useFormDraft';
import { useNeracaQuotations, useSavePoIn, useUploadFile, usePurchaseOrders, useInquiries } from '@/hooks/useData';
import type { POIn } from '@/types';

interface PoInEditDraft {
  selectedQtId: string;
  poInNumber: string;
  judul: string;
  tanggal: string;
  tanggalBatas: string;
}

interface EditPoInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  poIn: POIn | null;
  usedQuotationIds: Set<string>;
}

function parseDocs(raw: string | undefined | null): { name: string; url: string }[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      if (typeof parsed === 'string') {
        const parsed2 = JSON.parse(parsed);
        if (Array.isArray(parsed2)) return parsed2;
      }
      return [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function EditPoInModal({ isOpen, onClose, onSuccess, poIn, usedQuotationIds }: EditPoInModalProps) {
  const { data: quotations = [] } = useNeracaQuotations();
  const { data: inquiries = [] } = useInquiries();
  const savePoIn = useSavePoIn();
  const uploadFile = useUploadFile();
  const { data: pos = [] } = usePurchaseOrders();
  const hasPoOut = poIn ? pos.some(p => p.neraca_id === poIn.neraca_id) : false;

  const [selectedQtId, setSelectedQtId] = useState('');
  
  const [poInNumber, setPoInNumber] = useState('');
  const [judul, setJudul] = useState('');
  const [tanggal, setTanggal] = useState('');

  const [tanggalBatas, setTanggalBatas] = useState('');
  const [existingDocs, setExistingDocs] = useState<{ name: string; url: string }[]>([]);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Draft autosave (anti putus koneksi) — per dokumen PO In.
  const draftKey = poIn && isOpen ? `po-in-edit:${poIn.id}` : null;
  const { load: loadDraft, save: saveDraft, clear: clearDraft, savedAt, restored } =
    useFormDraft<PoInEditDraft>(draftKey, { enabled: isOpen });

  useEffect(() => {
    if (!isOpen || !poIn) return;
    saveDraft({ selectedQtId, poInNumber, judul, tanggal, tanggalBatas });
  }, [isOpen, poIn, saveDraft, selectedQtId, poInNumber, judul, tanggal, tanggalBatas]);

  const selectedQt = useMemo(() => quotations.find(q => q.id === selectedQtId), [quotations, selectedQtId]);

  // Sinkronisasi data form saat modal dibuka atau saat quotation terpilih berubah.
  // Menggunakan pola React "adjusting state during render" agar tidak perlu effect + setState
  // (menghindari cascading render), sekaligus memastikan perilaku tetap sama.
  const sessionKey = `${poIn?.id ?? ''}|${isOpen}`;
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);
  const [prevQtId, setPrevQtId] = useState(selectedQtId);

  if (poIn && isOpen) {
    const sessionChanged = sessionKey !== prevSessionKey;
    const qtChanged = selectedQtId !== prevQtId;

    if (sessionChanged) {
      // Sesi edit baru: pilih quotation awal milik PO In lalu muat data aslinya.
      const targetQtId = poIn.quotation_id || '';
      setPrevSessionKey(sessionKey);
      setPrevQtId(targetQtId);
      setSelectedQtId(targetQtId);
      setPoInNumber(poIn.po_in_number || '');
      setJudul(poIn.judul || '');
      setTanggal(poIn.tanggal ? String(poIn.tanggal).split('T')[0] : '');
      setTanggalBatas(poIn.tanggal_batas ? String(poIn.tanggal_batas).split('T')[0] : '');
      setExistingDocs(parseDocs(poIn.dokumen));
      setNewFiles([]);
      // Pulihkan draft isian yang belum tersimpan (bila ada).
      const d = loadDraft();
      if (d) {
        if (d.selectedQtId) setSelectedQtId(d.selectedQtId);
        setPoInNumber(d.poInNumber ?? poIn.po_in_number ?? '');
        setJudul(d.judul ?? poIn.judul ?? '');
        if (d.tanggal) setTanggal(d.tanggal);
        setTanggalBatas(d.tanggalBatas ?? '');
      }
    } else if (qtChanged) {
      setPrevQtId(selectedQtId);
      if (selectedQtId === poIn.quotation_id) {
        // Kembali ke quotation asli: pulihkan data asli.
        setPoInNumber(poIn.po_in_number || '');
        setJudul(poIn.judul || '');
        setTanggal(poIn.tanggal ? String(poIn.tanggal).split('T')[0] : '');
        setTanggalBatas(poIn.tanggal_batas ? String(poIn.tanggal_batas).split('T')[0] : '');
        setExistingDocs(parseDocs(poIn.dokumen));
      } else {
        // Quotation berbeda: reset form untuk data baru.
        setPoInNumber('');
        setJudul(selectedQt?.inquiry_id ? (inquiries?.find((i: any) => i.id === selectedQt.inquiry_id)?.request_title || '') : '');
        setTanggal(new Date().toISOString().split('T')[0]);
        setTanggalBatas('');
        setExistingDocs([]);
      }
      setNewFiles([]);
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setNewFiles(prev => [...prev, ...Array.from(e.target.files!)]);
    }
  };

  const removeNewFile = (idx: number) => {
    setNewFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const removeExistingDoc = (idx: number) => {
    setExistingDocs(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    if (!poIn || !selectedQt) return;
    if (!poInNumber.trim() || !judul.trim() || !tanggalBatas) {
      alert('Harap lengkapi field wajib: No PO Customer, Judul PO, dan Batas Waktu.');
      return;
    }

    setIsSaving(true);
    try {
      const uploadedDocs = [...existingDocs];
      let fileIdx = uploadedDocs.length + 1;
      const custName = selectedQt?.customer_name || poIn.customer_name || '';
      for (const file of newFiles) {
        const ext = file.name.includes('.') ? file.name.split('.').pop() : '';
        const dateObj = new Date();
        const dateStr = `${String(dateObj.getDate()).padStart(2, '0')}.${String(dateObj.getMonth() + 1).padStart(2, '0')}.${dateObj.getFullYear()}`;
        const safePoNum = String(poInNumber).replace(/[/\\?%*:|"<>]/g, '_');
        const finalFilename = `${safePoNum}_dok${fileIdx}_${dateStr}${ext ? '.' + ext : ''}`;

        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onload = () => resolve((reader.result as string).split(',')[1]);
          reader.onerror = reject;
        });
        const res = await uploadFile.mutateAsync({ 
          filename: finalFilename, 
          mimeType: file.type, 
          base64,
          module: 'PO In',
          entityName: custName,
          docReference: poIn.id
        });
        const fileUrl = typeof res === 'string' ? res : res?.url;
        if (fileUrl) uploadedDocs.push({ name: finalFilename, url: fileUrl });
        fileIdx++;
      }

      await savePoIn.mutateAsync({
        ...poIn,
        quotation_id: selectedQt.id,
        neraca_id: selectedQt.neraca_id,
        customer_id: selectedQt.customer_id,
        customer_name: selectedQt.customer_name,
        po_in_number: poInNumber,
        judul,
        tanggal,
        tanggal_batas: tanggalBatas,
        dokumen: JSON.stringify(uploadedDocs),
        updated_date: new Date().toISOString(),
      });

      clearDraft();
      if (onSuccess) onSuccess();
      handleClose();
    } catch (e: any) {
      alert('Gagal menyimpan PO In: ' + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleClose = () => {
    setNewFiles([]);
    onClose();
  };

  if (!poIn) return null;

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Edit PO In" size="lg">
      <div className="space-y-4">

        <DraftIndicator savedAt={savedAt} restored={restored} onClear={clearDraft} />

        {/* Pilih Quotation */}
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Pilih Quotation <span className="text-red-500">*</span></label>
          <select
            value={selectedQtId}
            onChange={e => setSelectedQtId(e.target.value)}
            disabled={hasPoOut}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-purple-400"
          >
            <option value="">-- Pilih Quotation --</option>
            {hasPoOut && (
              <option disabled className="text-amber-600 bg-amber-50">
                ⚠️ Tidak dapat diubah karena sudah ada PO Out
              </option>
            )}
            {quotations.map(q => {
              // Jika ini quotation_id asli milik poIn, biarkan tetap bisa dipilih.
              // Jika bukan, disable jika sudah ada PO In.
              const isUsed = q.id !== poIn.quotation_id && usedQuotationIds.has(q.id);
              return (
                <option key={q.id} value={q.id} disabled={isUsed}>
                  {q.quotation_number} — {q.customer_name} {isUsed ? ' ✓ Sudah PO In' : ''}
                </option>
              );
            })}
          </select>
        </div>

        {selectedQt && (
          <div className="border border-gray-200 rounded-xl overflow-hidden mt-4">
            <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200">
              <h3 className="text-sm font-semibold text-gray-800">Data PO In (dari Customer)</h3>
            </div>
            <div className="p-4 space-y-3">

              {/* Row 1 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Nomor PO Customer <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={poInNumber}
                    onChange={e => setPoInNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-purple-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Judul PO <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={judul}
                    onChange={e => setJudul(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-purple-400"
                  />
                </div>
              </div>

              {/* Row 2 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Tanggal PO</label>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={e => setTanggal(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-purple-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Batas Pengerjaan <span className="text-red-500">*</span></label>
                  <input
                    type="date"
                    value={tanggalBatas}
                    onChange={e => setTanggalBatas(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-purple-400"
                  />
                </div>
              </div>

              {/* Alamat */}


              {/* Dokumen */}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">Dokumen PO In</label>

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
                  className="border-2 border-dashed border-gray-200 rounded-lg p-3 text-center cursor-pointer hover:border-purple-300 hover:bg-purple-50/30 transition-colors"
                >
                  <Upload className="w-5 h-5 text-gray-400 mx-auto mb-1" />
                  <p className="text-xs text-gray-500">Klik untuk unggah dokumen baru</p>
                  <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileChange} />
                </div>

                {newFiles.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {newFiles.map((f, i) => (
                      <li key={i} className="flex items-center gap-2 text-xs text-gray-700 bg-gray-50 rounded px-2 py-1.5">
                        <FileText className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
                        <span className="flex-1 truncate">{f.name}</span>
                        <button type="button" onClick={() => removeNewFile(i)} className="text-gray-400 hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
          <Button variant="secondary" onClick={handleClose} disabled={isSaving}>Batal</Button>
          <Button onClick={handleSave} loading={isSaving} disabled={!selectedQtId}>
            Simpan Perubahan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

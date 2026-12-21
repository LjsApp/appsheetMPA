import { useState, useMemo, useEffect } from "react";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui";
import SearchableSelect from "@/components/SearchableSelect";
import CameraUploadControls from "@/components/CameraUploadControls";
import DraftIndicator from "@/components/DraftIndicator";
import { useFormDraft } from "@/hooks/useFormDraft";
import {
  usePoIns,
  useInternalLetters,
  useNeracaItems,
  useVendorDiscounts,
  useSaveInternalLetter,
  useGetNextInternalLetterNumber,
  useNeracaQuotations,
  usePurchaseOrders,
  useUploadFile,
  useDocumentSettings,
  useUsers,
  useSaveNotification,
} from "@/hooks/useData";
import { generateAndUploadPdf } from "@/lib/pdfGenerator";
import { buildInitialVerificationState, isUserVerifierFor } from "@/lib/documentSettings";
import { prepareUploadPayload } from "@/lib/mobile";
import { generateId } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { toast } from "@/store/toastStore";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function AddInternalLetterModal({ isOpen, onClose, onSuccess }: Props) {
  const user = useAuthStore((s) => s.user);
  const { data: poIns = [] } = usePoIns();
  const { data: internalLetters = [] } = useInternalLetters();
  const { data: quotations = [] } = useNeracaQuotations();
  const { data: purchaseOrders = [] } = usePurchaseOrders();
  const { data: users = [] } = useUsers();
  const { settings: docSettings } = useDocumentSettings();
  const saveInternalLetter = useSaveInternalLetter();
  const getNextNumber = useGetNextInternalLetterNumber();
  const uploadFile = useUploadFile();
  const saveNotification = useSaveNotification();

  const [selectedPoInId, setSelectedPoInId] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [buktiFiles, setBuktiFiles] = useState<Record<string, File | null>>({});

  const { load: loadDraft, save: saveDraft, clear: clearDraft, savedAt, restored } = useFormDraft<{ selectedPoInId: string }>("internal-letter", { enabled: isOpen });

  // Saat modal dibuka: pulihkan draft pilihan PO In bila ada.
  const [prevOpen, setPrevOpen] = useState(isOpen);
  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      const d = loadDraft();
      if (d?.selectedPoInId) setSelectedPoInId(d.selectedPoInId);
    }
  }

  // Simpan draft otomatis
  useEffect(() => {
    if (!isOpen) return;
    saveDraft({ selectedPoInId });
  }, [isOpen, saveDraft, selectedPoInId]);

  // ID dokumen stabil per PO In agar retry setelah koneksi putus tidak membuat dokumen ganda.
  // Memo di-reset saat pilihan PO In berubah (lihat dependency) supaya dokumen baru dapat ID baru.
  const ilIds = useMemo(() => {
    const byVendor = new Map<string, string>();
    return {
      basedOnPoInId: selectedPoInId,
      ilIdFor: (vendorId: string): string => {
        let id = byVendor.get(vendorId);
        if (!id) {
          id = generateId("IL");
          byVendor.set(vendorId, id);
        }
        return id;
      },
    };
  }, [selectedPoInId]);

  const isCreatorIlVerifier = isUserVerifierFor(user?.id, "internal_letter", docSettings);

  const usedPoInIds = useMemo(() => {
    return new Set(internalLetters.map((il) => il.po_in_id).filter(Boolean));
  }, [internalLetters]);

  const selectedPoIn = useMemo(() => poIns.find((p) => p.id === selectedPoInId), [poIns, selectedPoInId]);
  const selectedQuotation = useMemo(() => quotations.find((q) => q.id === selectedPoIn?.quotation_id), [quotations, selectedPoIn]);

  const { data: items = [] } = useNeracaItems(selectedQuotation?.neraca_id || "");
  const { data: vds = [] } = useVendorDiscounts(selectedQuotation?.neraca_id || "");

  const uniqueVendors = useMemo(() => {
    const vendorMap = new Map<string, { id: string; name: string }>();
    items.forEach((item) => {
      if (item.vendor_id && item.vendor_name) {
        vendorMap.set(item.vendor_id, { id: item.vendor_id, name: item.vendor_name });
      }
    });
    return Array.from(vendorMap.values());
  }, [items]);

  const calculatedLetters = useMemo(() => {
    const letters: { key: string; vendorId: string; vendorName: string; type: "Full" | "DP" | "Sisa" }[] = [];
    uniqueVendors.forEach((vendor) => {
      const vd = vds.find((d) => d.vendor_id === vendor.id);
      const vItems = items.filter((i) => i.vendor_id === vendor.id);
      let totalBeli = 0;
      vItems.forEach((item) => {
        totalBeli += (Number(item.harga_beli) || 0) * (Number(item.qty) || 1);
      });
      let totalDisc = 0;
      if (vd) {
        if ((vd.discount_pct || 0) > 0) totalDisc = totalBeli * ((vd.discount_pct || 0) / 100);
        else if ((vd.discount_cash || 0) > 0) totalDisc = vd.discount_cash || 0;
      }
      const totalNilai = totalBeli - totalDisc;

      let dpVal = 0;
      if (vd) {
        if (vd.dp_pct && vd.dp_pct > 0) dpVal = totalNilai * (vd.dp_pct / 100);
        else if (vd.dp_nominal && vd.dp_nominal > 0) dpVal = vd.dp_nominal;
      }

      if (dpVal > 0) {
        letters.push({ key: `${vendor.id}-DP`, vendorId: vendor.id, vendorName: vendor.name, type: "DP" });
        letters.push({ key: `${vendor.id}-SISA`, vendorId: vendor.id, vendorName: vendor.name, type: "Sisa" });
      } else {
        letters.push({ key: `${vendor.id}-FULL`, vendorId: vendor.id, vendorName: vendor.name, type: "Full" });
      }
    });
    return letters;
  }, [uniqueVendors, vds, items]);

  const missingRequiredBukti = isCreatorIlVerifier && calculatedLetters.some((l) => !buktiFiles[l.key]);

  const uploadBuktiForLetter = async (file: File | null | undefined, vendorName: string, docRef: string) => {
    if (!file) return "";
    const prepared = await prepareUploadPayload(file);
    const res = await uploadFile.mutateAsync({
      ...prepared,
      module: "Internal Letter",
      entityName: vendorName,
      docReference: docRef,
    });
    return typeof res === "string" ? res : (res as any)?.url || "";
  };

  const handleGenerate = async () => {
    if (!selectedPoIn || !selectedQuotation) return;
    if (missingRequiredBukti) {
      toast.error("Anda adalah verifikator Internal Letter. Harap unggah bukti transfer untuk semua surat terlebih dahulu.");
      return;
    }

    setIsGenerating(true);
    try {
      const nextNumRes = await getNextNumber.mutateAsync();
      const parts = String(nextNumRes).split("/");
      let counter = parseInt(parts[0], 10);
      const suffix = parts.slice(1).join("/");

      const initVerif = buildInitialVerificationState("internal_letter", user, docSettings, users);

      for (const vendor of uniqueVendors) {
        const ilNumber = `${counter}/${suffix}`;
        counter++;

        const vItems = items.filter((i) => i.vendor_id === vendor.id);
        const vd = vds.find((d) => d.vendor_id === vendor.id);

        let totalBeli = 0;
        vItems.forEach((item) => {
          totalBeli += (Number(item.harga_beli) || 0) * (Number(item.qty) || 1);
        });

        let totalDisc = 0;
        if (vd) {
          if ((vd.discount_pct || 0) > 0) totalDisc = totalBeli * ((vd.discount_pct || 0) / 100);
          else if ((vd.discount_cash || 0) > 0) totalDisc = vd.discount_cash || 0;
        }
        const totalNilai = totalBeli - totalDisc;

        let dpVal = 0;
        if (vd) {
          if (vd.dp_pct && vd.dp_pct > 0) dpVal = totalNilai * (vd.dp_pct / 100);
          else if (vd.dp_nominal && vd.dp_nominal > 0) dpVal = vd.dp_nominal;
        }

        const baseIlId = ilIds.ilIdFor(vendor.id);

        if (dpVal > 0) {
          const ilDpId = baseIlId + "-DP";
          const ilSisaId = baseIlId + "-SISA";

          const linkedPoOutDp = purchaseOrders.find(
            (po) => po.quotation_id === selectedQuotation.id && po.vendor_id === vendor.id && po.type === "DP"
          );
          const linkedPoOutSisa = purchaseOrders.find(
            (po) => po.quotation_id === selectedQuotation.id && po.vendor_id === vendor.id && po.type === "Sisa"
          );

          const buktiDpUrl = isCreatorIlVerifier
            ? await uploadBuktiForLetter(buktiFiles[`${vendor.id}-DP`], vendor.name, ilNumber)
            : "";
          const buktiSisaUrl = isCreatorIlVerifier
            ? await uploadBuktiForLetter(buktiFiles[`${vendor.id}-SISA`], vendor.name, ilNumber)
            : "";

          const ilDpPayload = {
            id: ilDpId,
            po_in_id: selectedPoIn.id,
            po_out_id: linkedPoOutDp?.id || "",
            quotation_id: selectedQuotation.id,
            neraca_id: selectedQuotation.neraca_id,
            vendor_id: vendor.id,
            vendor_name: vendor.name,
            customer_id: selectedQuotation.customer_id,
            customer_name: selectedQuotation.customer_name,
            internal_letter_number: ilNumber,
            tanggal: new Date().toISOString().split("T")[0],
            perihal: "-",
            franco: "-",
            jumlah_item: vItems.length,
            total_nilai: dpVal,
            type: "DP",
            dokumen: "",
            bukti_tf_url: buktiDpUrl || undefined,
            created_by: user?.name || user?.id || "",
            verification_status: initVerif.verification_status,
            verifications: initVerif.verifications,
            verified_by: initVerif.verified_by,
            verified_date: initVerif.verified_date,
            created_date: new Date().toISOString(),
            updated_date: new Date().toISOString(),
          };
          await saveInternalLetter.mutateAsync(ilDpPayload);

          const safeNumDp = String(ilNumber + " (DP)").replace(/\//g, "_");
          const pdfFilenameDp = `PT MPA_${safeNumDp}_${(vendor.name || "").replace(/\s+/g, "_")}.pdf`;
          generateAndUploadPdf({
            type: "internal_letter",
            id: ilDpId,
            filename: pdfFilenameDp,
            uploadFileMutateAsync: uploadFile.mutateAsync,
            module: "Internal Letter",
            entityName: vendor.name || "",
            docReference: ilDpId,
          })
            .then((pdfUrl) => {
              saveInternalLetter.mutate({ ...ilDpPayload, dokumen: pdfUrl });
            })
            .catch((e) => console.warn("IL DP PDF upload failed:", e));

          const ilSisaPayload = {
            id: ilSisaId,
            po_in_id: selectedPoIn.id,
            po_out_id: linkedPoOutSisa?.id || "",
            quotation_id: selectedQuotation.id,
            neraca_id: selectedQuotation.neraca_id,
            vendor_id: vendor.id,
            vendor_name: vendor.name,
            customer_id: selectedQuotation.customer_id,
            customer_name: selectedQuotation.customer_name,
            internal_letter_number: ilNumber,
            tanggal: new Date().toISOString().split("T")[0],
            perihal: "-",
            franco: "-",
            jumlah_item: vItems.length,
            total_nilai: totalNilai - dpVal,
            type: "Sisa",
            dp_reference_id: ilDpId,
            dokumen: "",
            bukti_tf_url: buktiSisaUrl || undefined,
            created_by: user?.name || user?.id || "",
            verification_status: initVerif.verification_status,
            verifications: initVerif.verifications,
            verified_by: initVerif.verified_by,
            verified_date: initVerif.verified_date,
            created_date: new Date().toISOString(),
            updated_date: new Date().toISOString(),
          };
          await saveInternalLetter.mutateAsync(ilSisaPayload);

          const safeNumSisa = String(ilNumber + " (SISA)").replace(/\//g, "_");
          const pdfFilenameSisa = `PT MPA_${safeNumSisa}_${(vendor.name || "").replace(/\s+/g, "_")}.pdf`;
          generateAndUploadPdf({
            type: "internal_letter",
            id: ilSisaId,
            filename: pdfFilenameSisa,
            uploadFileMutateAsync: uploadFile.mutateAsync,
            module: "Internal Letter",
            entityName: vendor.name || "",
            docReference: ilSisaId,
          })
            .then((pdfUrl) => {
              saveInternalLetter.mutate({ ...ilSisaPayload, dokumen: pdfUrl });
            })
            .catch((e) => console.warn("IL Sisa PDF upload failed:", e));

          if (initVerif.notifyUserIds.length > 0) {
            try {
              await saveNotification.mutateAsync({
                id: generateId('NOTIF'),
                from_user_id: user?.id || "system",
                from_user_name: user?.name || "System",
                to_user_id: initVerif.notifyUserIds.join(","),
                type: "verification_request",
                ref_type: "internal_letter",
                ref_id: ilDpId,
                ref_number: ilNumber,
                message: `${user?.name || "Verifikator"} membuat Internal Letter ${ilNumber} dan menunggu verifikasi lanjutan`,
                is_read: false,
                created_date: new Date().toISOString(),
              });
            } catch { /* ignore */ }
          }
        } else {
          const linkedPoOut = purchaseOrders.find(
            (po) => po.quotation_id === selectedQuotation.id && po.vendor_id === vendor.id && (po.type === "Full" || !po.type)
          );

          const buktiFullUrl = isCreatorIlVerifier
            ? await uploadBuktiForLetter(buktiFiles[`${vendor.id}-FULL`], vendor.name, ilNumber)
            : "";

          const ilFullPayload = {
            id: baseIlId,
            po_in_id: selectedPoIn.id,
            po_out_id: linkedPoOut?.id || "",
            quotation_id: selectedQuotation.id,
            neraca_id: selectedQuotation.neraca_id,
            vendor_id: vendor.id,
            vendor_name: vendor.name,
            customer_id: selectedQuotation.customer_id,
            customer_name: selectedQuotation.customer_name,
            internal_letter_number: ilNumber,
            tanggal: new Date().toISOString().split("T")[0],
            perihal: "-",
            franco: "-",
            jumlah_item: vItems.length,
            total_nilai: totalNilai,
            type: "Full",
            dokumen: "",
            bukti_tf_url: buktiFullUrl || undefined,
            created_by: user?.name || user?.id || "",
            verification_status: initVerif.verification_status,
            verifications: initVerif.verifications,
            verified_by: initVerif.verified_by,
            verified_date: initVerif.verified_date,
            created_date: new Date().toISOString(),
            updated_date: new Date().toISOString(),
          };
          await saveInternalLetter.mutateAsync(ilFullPayload);

          if (initVerif.notifyUserIds.length > 0) {
            try {
              await saveNotification.mutateAsync({
                id: generateId('NOTIF'),
                from_user_id: user?.id || "system",
                from_user_name: user?.name || "System",
                to_user_id: initVerif.notifyUserIds.join(","),
                type: "verification_request",
                ref_type: "internal_letter",
                ref_id: baseIlId,
                ref_number: ilNumber,
                message: `${user?.name || "Verifikator"} membuat Internal Letter ${ilNumber} dan menunggu verifikasi lanjutan`,
                is_read: false,
                created_date: new Date().toISOString(),
              });
            } catch { /* ignore */ }
          }

          const safeNumFull = String(ilNumber).replace(/\//g, "_");
          const pdfFilenameFull = `PT MPA_${safeNumFull}_${(vendor.name || "").replace(/\s+/g, "_")}.pdf`;
          generateAndUploadPdf({
            type: "internal_letter",
            id: baseIlId,
            filename: pdfFilenameFull,
            uploadFileMutateAsync: uploadFile.mutateAsync,
            module: "Internal Letter",
            entityName: vendor.name || "",
            docReference: baseIlId,
          })
            .then((pdfUrl) => {
              saveInternalLetter.mutate({ ...ilFullPayload, dokumen: pdfUrl });
            })
            .catch((e) => console.warn("IL Full PDF upload failed:", e));
        }
      }

      onSuccess();
      clearDraft();
      handleClose();
    } catch (e) {
      console.error(e);
      alert("Terjadi kesalahan saat membuat Internal Letter");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClose = () => {
    setSelectedPoInId("");
    setBuktiFiles({});
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Tambah Internal Letter" size="md">
      <div className="space-y-4">
        <DraftIndicator savedAt={savedAt} restored={restored} onClear={clearDraft} />
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Pilih PO In <span className="text-red-500">*</span>
          </label>
          <SearchableSelect
            options={poIns.map((p) => {
              const isUsed = usedPoInIds.has(p.id);
              return {
                value: p.id,
                label: `${p.po_in_number || p.id} - ${p.customer_name}${isUsed ? " (Sudah dibuat)" : ""}`,
                disabled: isUsed,
              };
            })}
            value={selectedPoInId}
            onChange={(val) => {
              setSelectedPoInId(val);
              setBuktiFiles({});
            }}
            placeholder="-- Pilih PO In --"
          />
        </div>

        {selectedPoIn && calculatedLetters.length > 0 && (
          <div className="space-y-3">
            <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
              <p className="text-xs font-semibold text-blue-800 mb-1">
                Akan dibuat {calculatedLetters.length} Internal Letter untuk:
              </p>
              <ul className="list-disc list-inside text-xs text-blue-700 space-y-0.5">
                {calculatedLetters.map((l) => (
                  <li key={l.key}>
                    {l.vendorName} {l.type !== "Full" ? `(${l.type})` : ""}
                  </li>
                ))}
              </ul>
            </div>

            {isCreatorIlVerifier && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 space-y-3">
                <p className="text-xs font-semibold text-emerald-800">
                  Anda terdaftar sebagai verifikator Internal Letter. Unggah Bukti Transfer agar surat otomatis terverifikasi:
                </p>
                {calculatedLetters.map((l) => (
                  <div key={l.key} className="bg-white rounded-lg p-2.5 border border-emerald-100 space-y-1.5">
                    <label className="block text-xs font-medium text-gray-800">
                      Bukti Transfer — {l.vendorName} {l.type !== "Full" ? `(${l.type})` : ""} <span className="text-red-500">*</span>
                    </label>
                    <CameraUploadControls
                      compact
                      accept="image/*,.pdf"
                      fileName={buktiFiles[l.key]?.name || null}
                      onFileSelect={(file) => setBuktiFiles((prev) => ({ ...prev, [l.key]: file }))}
                      onClear={() => setBuktiFiles((prev) => ({ ...prev, [l.key]: null }))}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {selectedPoIn && uniqueVendors.length === 0 && (
          <p className="text-xs text-amber-600">Tidak ada vendor ditemukan pada neraca PO In ini.</p>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
          <Button variant="secondary" onClick={handleClose}>
            Batal
          </Button>
          <Button
            onClick={handleGenerate}
            loading={isGenerating}
            disabled={!selectedPoInId || uniqueVendors.length === 0 || missingRequiredBukti}
          >
            Buat Internal Letter
          </Button>
        </div>
      </div>
    </Modal>
  );
}

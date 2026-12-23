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
import { generateId, cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { toast } from "@/store/toastStore";
import type { InternalLetter } from "@/types";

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

  // Jumlah Internal Letter yang sudah dibuat per PO In — hanya sebagai info.
  // PO In tetap bisa dipilih walau sebagian vendornya sudah dibuat,
  // supaya sisanya bisa dibuat menyusul lewat langkah yang sama.
  const ilCountByPoIn = useMemo(() => {
    const map = new Map<string, number>();
    internalLetters.forEach((il) => {
      if (!il.po_in_id) return;
      map.set(il.po_in_id, (map.get(il.po_in_id) || 0) + 1);
    });
    return map;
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

  // Tipe Internal Letter yang sudah ada per vendor pada PO In terpilih.
  const createdTypesByVendor = useMemo(() => {
    const map = new Map<string, Set<string>>();
    if (!selectedPoIn) return map;
    internalLetters
      .filter((il) => il.po_in_id === selectedPoIn.id && il.vendor_id)
      .forEach((il) => {
        const set = map.get(il.vendor_id as string) || new Set<string>();
        set.add(il.type || "Full");
        map.set(il.vendor_id as string, set);
      });
    return map;
  }, [internalLetters, selectedPoIn]);

  // Surat (anak) yang masih bisa dipilih — yang sudah dibuat tidak muncul sebagai pilihan.
  const availableLeaves = useMemo(
    () => calculatedLetters.filter((l) => !(createdTypesByVendor.get(l.vendorId)?.has(l.type))),
    [calculatedLetters, createdTypesByVendor]
  );

  const leavesByVendor = useMemo(() => {
    const map = new Map<string, typeof calculatedLetters>();
    availableLeaves.forEach((l) => {
      const arr = map.get(l.vendorId) || [];
      arr.push(l);
      map.set(l.vendorId, arr);
    });
    return map;
  }, [availableLeaves]);

  // Vendor yang masih punya minimal satu surat belum dibuat.
  const selectableVendors = useMemo(
    () => uniqueVendors.filter((v) => (leavesByVendor.get(v.id)?.length || 0) > 0),
    [uniqueVendors, leavesByVendor]
  );
  const doneVendors = useMemo(
    () => uniqueVendors.filter((v) => calculatedLetters.some((l) => l.vendorId === v.id) && (leavesByVendor.get(v.id)?.length || 0) === 0),
    [uniqueVendors, calculatedLetters, leavesByVendor]
  );

  // null = semua surat yang tersedia terpilih secara default.
  const [selectedKeys, setSelectedKeys] = useState<string[] | null>(null);
  const [prevPoInId, setPrevPoInId] = useState("");
  if (selectedPoInId !== prevPoInId) {
    setPrevPoInId(selectedPoInId);
    setSelectedKeys(null);
  }

  const currentKeys = () => selectedKeys ?? availableLeaves.map((l) => l.key);

  const toggleLeaf = (key: string) => {
    const current = currentKeys();
    setSelectedKeys(current.includes(key) ? current.filter((k) => k !== key) : [...current, key]);
  };

  const toggleVendor = (vendorId: string) => {
    const vendorLeafKeys = (leavesByVendor.get(vendorId) || []).map((l) => l.key);
    const current = currentKeys();
    const allOn = vendorLeafKeys.length > 0 && vendorLeafKeys.every((k) => current.includes(k));
    setSelectedKeys(allOn
      ? current.filter((k) => !vendorLeafKeys.includes(k))
      : Array.from(new Set([...current, ...vendorLeafKeys])));
  };

  const allSelectableSelected =
    availableLeaves.length > 0 && availableLeaves.every((l) => selectedKeys === null || selectedKeys.includes(l.key));

  const toggleAllVendors = () => {
    setSelectedKeys(allSelectableSelected ? [] : availableLeaves.map((l) => l.key));
  };

  const selectedLeaves = useMemo(
    () => availableLeaves.filter((l) => selectedKeys === null || selectedKeys.includes(l.key)),
    [availableLeaves, selectedKeys]
  );

  const vendorsToCreate = useMemo(() => {
    const ids = new Set(selectedLeaves.map((l) => l.vendorId));
    return selectableVendors.filter((v) => ids.has(v.id));
  }, [selectableVendors, selectedLeaves]);

  const missingRequiredBukti = isCreatorIlVerifier && selectedLeaves.some((l) => !buktiFiles[l.key]);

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
    if (selectedLeaves.length === 0) {
      toast.error("Pilih minimal satu surat Internal Letter untuk dibuat.");
      return;
    }

    setIsGenerating(true);
    try {
      const nextNumRes = await getNextNumber.mutateAsync();
      const parts = String(nextNumRes).split("/");
      let counter = parseInt(parts[0], 10);
      const suffix = parts.slice(1).join("/");

      const initVerif = buildInitialVerificationState("internal_letter", user, docSettings, users);

      for (const vendor of vendorsToCreate) {
        const selectedTypes = new Set(
          selectedLeaves.filter((l) => l.vendorId === vendor.id).map((l) => l.type)
        );
        if (selectedTypes.size === 0) continue;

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

        const linkedPoOutDp = purchaseOrders.find(
          (po) => po.quotation_id === selectedQuotation.id && po.vendor_id === vendor.id && po.type === "DP"
        );
        const linkedPoOutSisa = purchaseOrders.find(
          (po) => po.quotation_id === selectedQuotation.id && po.vendor_id === vendor.id && po.type === "Sisa"
        );
        const linkedPoOutFull = purchaseOrders.find(
          (po) => po.quotation_id === selectedQuotation.id && po.vendor_id === vendor.id && (po.type === "Full" || !po.type)
        );

        // Sisa mengacu ke DP yang dibuat pada batch ini, atau ke DP yang sudah ada sebelumnya.
        const existingDpIlId = internalLetters.find(
          (il) => il.po_in_id === selectedPoIn.id && il.vendor_id === vendor.id && il.type === "DP"
        )?.id;
        const dpIlId = selectedTypes.has("DP") ? baseIlId + "-DP" : existingDpIlId;
        const hasDp = !!dpIlId;

        const makePayload = (
          id: string,
          type: "DP" | "Sisa" | "Full",
          nilai: number,
          poOutId: string,
          buktiUrl: string,
          extra: Partial<InternalLetter> = {}
        ): Partial<InternalLetter> => ({
          id,
          po_in_id: selectedPoIn.id,
          po_out_id: poOutId || "",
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
          total_nilai: nilai,
          type,
          dokumen: "",
          bukti_tf_url: buktiUrl || undefined,
          created_by: user?.name || user?.id || "",
          verification_status: initVerif.verification_status,
          verifications: initVerif.verifications,
          verified_by: initVerif.verified_by,
          verified_date: initVerif.verified_date,
          created_date: new Date().toISOString(),
          updated_date: new Date().toISOString(),
          ...extra,
        });

        const generatePdf = (payload: Partial<InternalLetter>, label: string) => {
          const safeNum = String(ilNumber + label).replace(/\//g, "_");
          const pdfFilename = `PT MPA_${safeNum}_${(vendor.name || "").replace(/\s+/g, "_")}.pdf`;
          generateAndUploadPdf({
            type: "internal_letter",
            id: payload.id as string,
            filename: pdfFilename,
            uploadFileMutateAsync: uploadFile.mutateAsync,
            module: "Internal Letter",
            entityName: vendor.name || "",
            docReference: payload.id as string,
          })
            .then((pdfUrl) => {
              saveInternalLetter.mutate({ ...payload, dokumen: pdfUrl });
            })
            .catch((e) => console.warn(`IL ${label || "Full"} PDF upload failed:`, e));
        };

        const notifyRefs: string[] = [];

        // Surat DP
        if (selectedTypes.has("DP")) {
          const bukti = isCreatorIlVerifier
            ? await uploadBuktiForLetter(buktiFiles[`${vendor.id}-DP`], vendor.name, ilNumber)
            : "";
          const payload = makePayload(baseIlId + "-DP", "DP", dpVal, linkedPoOutDp?.id || "", bukti);
          await saveInternalLetter.mutateAsync(payload);
          notifyRefs.push(payload.id as string);
          generatePdf(payload, " (DP)");
        }

        // Surat Sisa
        if (selectedTypes.has("Sisa")) {
          const bukti = isCreatorIlVerifier
            ? await uploadBuktiForLetter(buktiFiles[`${vendor.id}-SISA`], vendor.name, ilNumber)
            : "";
          const payload = makePayload(
            baseIlId + "-SISA",
            "Sisa",
            totalNilai - (hasDp ? dpVal : 0),
            linkedPoOutSisa?.id || "",
            bukti,
            dpIlId ? { dp_reference_id: dpIlId } : {}
          );
          await saveInternalLetter.mutateAsync(payload);
          notifyRefs.push(payload.id as string);
          generatePdf(payload, " (SISA)");
        }

        // Surat Full
        if (selectedTypes.has("Full")) {
          const bukti = isCreatorIlVerifier
            ? await uploadBuktiForLetter(buktiFiles[`${vendor.id}-FULL`], vendor.name, ilNumber)
            : "";
          const payload = makePayload(baseIlId, "Full", totalNilai, linkedPoOutFull?.id || "", bukti);
          await saveInternalLetter.mutateAsync(payload);
          notifyRefs.push(payload.id as string);
          generatePdf(payload, "");
        }

        if (initVerif.notifyUserIds.length > 0 && notifyRefs.length > 0) {
          try {
            await saveNotification.mutateAsync({
              id: generateId('NOTIF'),
              from_user_id: user?.id || "system",
              from_user_name: user?.name || "System",
              to_user_id: initVerif.notifyUserIds.join(","),
              type: "verification_request",
              ref_type: "internal_letter",
              ref_id: notifyRefs[0],
              ref_number: ilNumber,
              message: `${user?.name || "Verifikator"} membuat Internal Letter ${ilNumber} dan menunggu verifikasi lanjutan`,
              is_read: false,
              created_date: new Date().toISOString(),
            });
          } catch { /* ignore */ }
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
              const count = ilCountByPoIn.get(p.id) || 0;
              return {
                value: p.id,
                label: `${p.po_in_number || p.id} - ${p.customer_name}${count > 0 ? ` (${count} surat)` : ""}`,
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

        {selectedPoIn && uniqueVendors.length > 0 && (
          <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
            {selectableVendors.length === 0 ? (
              <p className="text-xs text-blue-800">Semua surat pada PO In ini sudah dibuat.</p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <p className="text-xs font-semibold text-blue-800">
                    Pilih surat yang akan dibuat ({selectedLeaves.length}/{availableLeaves.length} surat)
                  </p>
                  <button
                    type="button"
                    onClick={toggleAllVendors}
                    className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2 shrink-0"
                  >
                    {allSelectableSelected ? "Batal pilih semua" : "Pilih semua"}
                  </button>
                </div>
                <div className="space-y-1">
                  {selectableVendors.map((v) => {
                    const vLeaves = leavesByVendor.get(v.id) || [];
                    const checkedCount = vLeaves.filter((l) => selectedKeys === null || selectedKeys.includes(l.key)).length;
                    const allOn = vLeaves.length > 0 && checkedCount === vLeaves.length;
                    const someOn = checkedCount > 0 && !allOn;
                    return (
                      <div key={v.id} className="rounded-lg bg-white/60 px-2.5 py-2">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                            checked={allOn}
                            ref={(el) => { if (el) el.indeterminate = someOn; }}
                            onChange={() => toggleVendor(v.id)}
                          />
                          <span className="text-xs font-medium text-blue-900">{v.name}</span>
                        </label>
                        <div className="mt-1 ml-6 space-y-0.5">
                          {vLeaves.map((l) => {
                            const checked = selectedKeys === null || selectedKeys.includes(l.key);
                            return (
                              <label
                                key={l.key}
                                className={cn(
                                  "flex items-center gap-2 px-2 py-1 rounded-md cursor-pointer transition-colors",
                                  checked ? "bg-blue-50" : "hover:bg-blue-50/60"
                                )}
                              >
                                <input
                                  type="checkbox"
                                  className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                                  checked={checked}
                                  onChange={() => toggleLeaf(l.key)}
                                />
                                <span className="text-xs text-blue-800">
                                  {l.type === "Full" ? "Pembayaran Penuh (Full)" : l.type === "DP" ? "DP (Uang Muka)" : "Lunas / Sisa"}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  {doneVendors.map((v) => (
                    <div key={v.id} className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg opacity-60">
                      <input type="checkbox" className="w-4 h-4 rounded border-gray-300" checked disabled />
                      <span className="text-xs text-gray-500 line-through">{v.name}</span>
                      <span className="text-[11px] font-medium text-emerald-600">✓ Sudah dibuat semua</span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-blue-700 mt-2 pt-2 border-t border-blue-100">
                  Akan dibuat <strong>{selectedLeaves.length}</strong> Internal Letter untuk {vendorsToCreate.length} vendor.
                </p>
              </>
            )}
          </div>
        )}

        {selectedPoIn && uniqueVendors.length === 0 && (
          <p className="text-xs text-amber-600">Tidak ada vendor ditemukan pada neraca PO In ini.</p>
        )}

        {isCreatorIlVerifier && selectedLeaves.length > 0 && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 space-y-3">
            <p className="text-xs font-semibold text-emerald-800">
              Anda terdaftar sebagai verifikator Internal Letter. Unggah Bukti Transfer agar surat otomatis terverifikasi:
            </p>
            {selectedLeaves.map((l) => (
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

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
          <Button variant="secondary" onClick={handleClose}>
            Batal
          </Button>
          <Button
            onClick={handleGenerate}
            loading={isGenerating}
            disabled={!selectedPoInId || selectedLeaves.length === 0 || missingRequiredBukti}
          >
            Buat {selectedLeaves.length > 0 ? `${selectedLeaves.length} ` : ""}Internal Letter
          </Button>
        </div>
      </div>
    </Modal>
  );
}

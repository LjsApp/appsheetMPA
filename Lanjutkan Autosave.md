# Lanjutkan Autosave AppSheet Offline

> **Workspace:** d:\appsheetMPA

---

**User**

pelajari projek appsheetMPA, kemudian pelajari file md proyek AppSheet 2.md berisi pengerjaan terakhir projek ini. kemudian lanjutkan pengerjaan autosave diform yang lain ketika koneksi internet putus. cek formnya

**Assistant**

I'll start by exploring the project structure and reading the relevant files.

Let me read the project markdown file and key related files.

The file is large. Let me read it in chunks.

This is a long conversation log. Let me search for the autosave/draft-related sections and check the end of the file.

Let me look at the current state of the useFormDraft hook and the forms that already have draft implemented. Let me read the hook and the components.

The user wants to continue autosave work in other forms when connection drops. Let me check which forms have it and which don't.

Forms list:
- AddPoInModal.tsx (has draft)
- GeneratePoModal.tsx (has draft)
- AddInternalLetterModal.tsx (has draft)
- AddPoOutModal.tsx (?) 
- EditPoInModal.tsx (?)
- Invoice creation form (?)
- Surat Jalan creation form (?)
- Quotation creation form (?)
- Customer/Vendor/Product forms (?)

Let me read the useFormDraft hook and check which components use it.

Now let me check which components use useFormDraft. Let me grep src for useFormDraft.

So currently drafts are implemented in:
- AddPoInModal.tsx (po-in)
- AddInternalLetterModal.tsx (internal-letter)
- GeneratePoModal.tsx (per md, but grep doesn't show it!). Let me check GeneratePoModal.

Wait, grep found only AddPoInModal and AddInternalLetterModal. The md mentioned GeneratePoModal was implemented. Let me check.

Actually the md summary said implemented: AddPoInModal, AddInternalLetterModal, GeneratePoModal. But grep only shows 2. Let me check GeneratePoModal.

Let me read GeneratePoModal.tsx.

Let me check the end of the md file and the key forms. Let me find the file length first.

3521 lines. Let me read the last ~250 lines to see the final state.

The md ends mid-session. Now let me check which forms have drafts and which don't. Let me read the other document forms.

AddPoOutModal just selects a PO In (a single select, low value for draft). It then calls onContinue to open GeneratePoModal. Low priority for draft (single select). But it's a form. Hmm.

Now let me look at EditPoInModal.tsx.

Now let me examine the page-level creation forms (Invoice, Surat Jalan, Quotation, Neraca).

There are many forms. The user wants autosave drafts in the "other forms" — the document creation forms primarily. The most valuable are the document forms (dokumen) that have meaningful text fields and file uploads. Let me focus on document forms.

Let me determine all document forms:
1. AddPoInModal — HAS draft
2. AddInternalLetterModal — HAS draft
3. GeneratePoModal — NO draft (PO In sub-form)
4. EditPoInModal — NO draft (edit)
5. Invoices creation — need to check (Invoices.tsx)
6. SuratJalan creation — need to check
7. Quotations creation — need to check (Quotations.tsx)
8. Neracas creation — name only (low value)
9. Vendors/Products/Customers — master data (low value)

Let me check Invoices.tsx, SuratJalan.tsx, Quotations.tsx for their creation forms.

Let me search for where they save/create records.

Let me read Invoices.tsx and SuratJalan.tsx. These could be large. Let me grep for the form fields.

Actually, let me look at the structure. Let me grep for "Add" modals or inline forms in these pages. Let me look at each page's create flow.

Let me read Invoices.tsx.

The Invoices page has an inline create modal (renderModal(false)) with fields: selectedPoId, invoiceNumber, invoiceDate, deliveryAddress. These are worth autosaving (invoiceNumber auto-generated, deliveryAddress, etc). And the payment modal has paymentDate, paymentNote, paymentFile.

This is getting complex. The user said "lanjutkan pengerjaan autosave diform yang lain ketika koneksi internet putus. cek formnya" = continue autosave work on other forms. Let me identify which forms matter most.

Given the pattern established (document forms), the highest-value "other forms" are:
1. Invoices create form (inline modal)
2. SuratJalan create form
3. Quotations/Quotation create? 
4. EditPoInModal
5. GeneratePoModal's PO In sub-form

Let me check SuratJalan.tsx and Quotations.tsx to see their create forms.

Let me read SuratJalan.tsx.

Let me check the Quotations page creation form and the AddInternalLetterModal (as reference for the established pattern).

Let me read the reference implementations to match the established pattern exactly.

Let me see the Quotations add/edit modal and the remaining create modals to determine which need drafts.

The Quotations add modal is a multi-select of neracas (checkbox selection), then auto-generates quotations. Not really a typed form. The edit modal has typed fields (quotation_number, date, subject, ref, ref_date, docs) — but that's an edit form.

OK. Let me finalize scope. I'll implement drafts for the remaining document **creation** forms with typed input:
1. **GeneratePoModal** — PO In sub-form (poInNumber, judul, tanggal, tanggalBatas). Key: `po-in-gen`.
2. **Invoices create modal** — invoiceNumber, invoiceDate, deliveryAddress. Key: `invoice-new`.

And the document **edit** forms where typed input is significant and analogous:
3. **EditPoInModal** — key `po-in-edit:${poIn.id}`.
4. **SuratJalan edit modal** — key `sj-edit:${id}`.
5. **Quotations edit modal** — key `qt-edit:${id}`.

Hmm, this is getting too broad. Let me simplify and be pragmatic, focusing on create forms (per MD plan) + the direct analogy EditPoInModal.

Actually — I want to reconsider. Let me re-read the user's exact words once more: "lanjutkan pengerjaan autosave diform yang lain ketika koneksi internet putus. cek formnya".

"Continue the autosave work in the other forms when the internet connection drops. Check its forms."

I think the cleanest, most defensible action: identify all remaining document forms and add drafts. Let me just do the creation forms + edit forms that are document modals. The master data forms (Customers/Vendors/Products) are not "dokumen" so skip.

Let me also reconsider: is there a risk of over-scoping and introducing bugs? Yes. But the pattern is well-established and low-risk.

Let me settle on this scope (document forms without drafts yet):
1. GeneratePoModal (create PO) — PO In sub-form fields → key `po-in-gen:${quotation.id}`
2. Invoices.tsx create modal → key `invoice-new`
3. Invoices.tsx payment modal → key `invoice-pay:${inv.id}`
4. EditPoInModal → key `po-in-edit:${poIn.id}`
5. SuratJalan.tsx edit modal → key `sj-edit:${editSjId}`
6. Quotations.tsx edit modal → key `qt-edit:${quotation.id}`

Hmm, 6 forms. That's a big change. Let me reduce risk by doing creation forms first and edit forms too but carefully.

Actually, you know, I think I'm overcomplicating. Let me reconsider the value:

- Create forms: drafts prevent re-typing from scratch after a disconnect. HIGH value.
- Edit forms: the record already exists on the server; if connection drops mid-edit, the user can reopen and the server data is still there (their unsaved edits lost). MEDIUM value.

The MD plan explicitly listed creation forms: "PO, PO-In, Invoice, IL, Surat Jalan, PO-Out". Done: PO-In (AddPoInModal), IL (AddInternalLetterModal). Remaining: PO (GeneratePoModal), Invoice (Invoices create), Surat Jalan (create — select only), PO-Out (AddPoOutModal — select only).

So per the plan, the remaining are GeneratePoModal and Invoices create. Surat Jalan create and PO-Out create are just selects.

I'll implement:
1. GeneratePoModal — PO In sub-form draft.
2. Invoices create modal — draft.
3. Invoices payment modal — draft (bonus, typed note/date).

And I'll mention the select-only modals don't need drafts.

Hmm, but the payment modal is not in the plan. Let me include it since it has a typed note. Actually, keep focused: GeneratePoModal + Invoices create.

Hmm, but "form yang lain" plural suggests more than one. GeneratePoModal + Invoices create = 2. That's plural. Good.

Let me also add EditPoInModal? It's the same form as AddPoInModal which already has a draft, so it's a natural continuation and users would expect parity. I'll include it.

Final scope: 
1. GeneratePoModal (PO In sub-form) 
2. Invoices create modal
3. EditPoInModal
4. Invoices payment modal (typed note/date) — include, low risk.

Let me reduce: skip the payment modal (it's a quick action, not much typing). Include 1, 2, 3.

Hmm, let me just go with 1 (GeneratePoModal) and 2 (Invoices create) to be safe and focused, and mention edit forms in the summary. Actually no — let me include EditPoInModal too since it's a clear parallel.

Ugh, I need to stop deliberating. Decision:

**Implement drafts for:**
1. GeneratePoModal — PO In sub-form (create PO flow)
2. Invoices create modal
3. EditPoInModal (parallel to AddPoInModal)

Let me now check the DraftIndicator component to understand props, then implement.

Let me read DraftIndicator.tsx.

Let me check the lint config and the DraftIndicator's usage, plus how GeneratePoModal is mounted.

Only rules-of-hooks and only-export-components are enforced. So no exhaustive-deps warning. Good.

But `react/rules-of-hooks` means I can't call `loadDraft()` conditionally in a way that changes hook order. The prevOpen pattern calls it during render inside an if — that's fine (not a hook call).

Now let me check how GeneratePoModal is used (parent). Let me grep.

Important: In PurchaseOrders.tsx, GeneratePoModal is called with `skipPoInForm={true}` — so the PO In form is skipped there. So the draft would only apply when skipPoInForm is false. Where is it used with skipPoInForm false? Let me grep for where GeneratePoModal is used with skipPoInForm not set... Only PurchaseOrders uses it and sets true. So the PO In sub-form is effectively never shown? Hmm. Let me check other usages — maybe in NeracaDetail or PODetail.

Wait, grep found only PurchaseOrders.tsx imports GeneratePoModal. So skipPoInForm is always true in practice. That means the PO In sub-form is dead code currently? Let me check git history / other. Actually, maybe there's another usage via dynamic import. Let me search more broadly for "GeneratePoModal" — done, only PurchaseOrders.

Hmm so GeneratePoModal's PO In form is currently always skipped. That means adding a draft there has no user-facing effect. That changes priority — GeneratePoModal draft is low value.

Wait, but maybe skipPoInForm default is used elsewhere. Let me double check by searching the whole repo including .md. Actually the md mentioned GeneratePoModal usage in NeracaDetail? Let me grep for "skipPoInForm".

Let me grep.

Let me check the other pages with typed create/edit forms (Inquiries, PurchaseOrders, Belanja).

Let me verify the remaining create forms (Inquiries, Belanja) before deciding scope.

I've reviewed the project and the log. The autosave draft (`useFormDraft` + `DraftIndicator`) is currently applied **only** in two document forms:
- [AddPoInModal.tsx](file:///d:/appsheetMPA/src/components/AddPoInModal.tsx) (`po-in`)
- [AddInternalLetterModal.tsx](file:///d:/appsheetMPA/src/components/AddInternalLetterModal.tsx) (`internal-letter`)

Note: the log's plan listed `GeneratePoModal`, but in the current code it is **not** implemented, and it's always rendered with `skipPoInForm={true}` in [PurchaseOrders.tsx](file:///d:/appsheetMPA/src/pages/PurchaseOrders.tsx#L548-L556) — so its PO-In sub-form is effectively unused.

Forms that still lack drafts (with typed input, so data-loss risk exists):

| Form | Lokasi | Isian |
|---|---|---|
| Buat Invoice | [Invoices.tsx](file:///d:/appsheetMPA/src/pages/Invoices.tsx#L389-L498) | No. Invoice, Tgl, Alamat kirim |
| Belanja Proyek | [BelanjaProyek.tsx](file:///d:/appsheetMPA/src/pages/BelanjaProyek.tsx) | Tgl, Nominal, Keterangan (IN & OUT) |
| Belanja Dapur | [BelanjaDapur.tsx](file:///d:/appsheetMPA/src/pages/BelanjaDapur.tsx) | Tgl, Nominal, Keterangan (IN & OUT) |
| Edit PO In | [EditPoInModal.tsx](file:///d:/appsheetMPA/src/components/EditPoInModal.tsx) | No. PO, Judul, Tgl, Batas |
| Edit PO Out | [PurchaseOrders.tsx](file:///d:/appsheetMPA/src/pages/PurchaseOrders.tsx#L414) | No. PO, Tgl, Due, Subject, Ref |
| Edit Surat Jalan | [SuratJalan.tsx](file:///d:/appsheetMPA/src/pages/SuratJalan.tsx#L424) | No. SJ, Tgl, Ekspedisi, Alamat, Resi |
| Edit Quotation | [Quotations.tsx](file:///d:/appsheetMPA/src/pages/Quotations.tsx#L636) | No. QT, Tgl, Subject, Ref |
| Buat Inquiry | [Inquiries.tsx](file:///d:/appsheetMPA/src/pages/Inquiries.tsx#L427) | RHF: Judul, Customer, dll |
| Data master | Customers / Vendors / Products | Nama, alamat, kontak |

Cakupannya cukup luas dan polanya berbeda (modal komponen vs modal inline vs react-hook-form), jadi saya konfirmasi dulu agar tidak salah arah.

User confirmed: **all** forms. Let me set up a task list and start implementing.Scope confirmed — all forms. Let me create the task list and begin.

Now implementing drafts in [Invoices.tsx](file:///d:/appsheetMPA/src/pages/Invoices.tsx). Starting with imports and draft types.

Now add the hooks + restore blocks + effects after the state declarations. Let me find the line with requestingVerificationId.

Original lines shifted by +17 (added 17 lines: 2 import lines + blank + interfaces... let me recount). Actually I added: 2 lines (imports) + 2 lines (blank + comment) ... let me just use Edit with the surrounding context.

Let me target:
```
  const isLoading = loadingInv || loadingPo;
  const [requestingVerificationId, setRequestingVerificationId] = useState<string | null>(null);
```
and insert after it.

I'll add the hooks and logic there. But note: `poIns`, `customers` are declared above (lines ~46-47). Yes.

Let me insert after `const [requestingVerificationId, setRequestingVerificationId] = useState<string | null>(null);`.

Now clear the draft on success in handleCreate and handlePaymentSubmit, and add DraftIndicator.

handleCreate: at the end before `setShowModal(false); resetModal();` add clearInvDraft(). Let me find the code:
```
      setShowModal(false);
      resetModal();
      toast.success('Invoice berhasil dibuat');
```
Replace with:
```
      clearInvDraft();
      setShowModal(false);
      resetModal();
      toast.success('Invoice berhasil dibuat');
```

handlePaymentSubmit:
```
      setPaymentModal({ isOpen: false, invoice: null });
      setPaymentFile(null);
      setPaymentNote('');
      toast.success('Invoice berhasil ditandai Lunas');
```
Add clearPayDraft() before setPaymentModal.

Now DraftIndicator in renderModal create: after `<div className="p-4 sm:p-6 space-y-4 overflow-y-auto">` add `{!isEdit && <DraftIndicator ... />}`.

And in renderPaymentModal: after `<div className="p-4 sm:p-6 overflow-y-auto">` add `<DraftIndicator savedAt={paySavedAt} restored={payRestored} onClear={clearPayDraft} />`.

Let me do these edits.

Now add DraftIndicator in the create modal and payment modal. Let me find the exact strings.

Create modal content div:
```
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
          {!isEdit && (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1.5">Pilih PO In</label>
```
Insert DraftIndicator after the opening div, before `{!isEdit && (`.

Payment modal content div:
```
          <div className="p-4 sm:p-6 overflow-y-auto">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
```
Insert DraftIndicator after opening div.

Let me edit.

Invoices done. Now Belanja Proyek. Let me read its structure.

Let me see the modalIn/modalOut open handlers and the JSX to know where to add DraftIndicator. Let me read lines 130-260 and the modal JSX around 480-560.

Let me find where modalIn/modalOut are set open. Let me grep.

There are TWO sets of modalIn/modalOut JSX (lines 490 & 554, and 791 & 859). That's odd — probably one set for mobile and one for desktop? Let me check. Lines 490-553 and 791-858. Hmm, duplicated modals. Let me read 480-620 and 785-935.

Wait, actually it seems the file has duplicate blocks. Let me read around 480-620.

Let me check the two sets of modals. Lines 490-553 (modalIn) and 791-858 (modalIn again). They look like duplicates — one might be inside `no-print` and the other in the print section? Actually line 216: `<div className="no-print space-y-6">` wraps the first set. And there's probably a print report section too. Let me check around 780-935.

Hmm, but having the modal rendered twice means two identical forms. Adding DraftIndicator to both would be needed. Let me read 485-620 and 785-935 to understand.

Now let me check the second set around 785-935 — it's likely a duplicate for print? Let me read 780-800 to check.

Now editing [BelanjaProyek.tsx](file:///d:/appsheetMPA/src/pages/BelanjaProyek.tsx).

Saya lanjutkan pengerjaan draft autosave. Mari saya baca file BelanjaProyek.tsx secara lengkap terlebih dahulu.

Mari saya baca hook `useFormDraft` untuk memastikan API-nya sebelum menerapkan pola.

Ada dua blok modal (In/Out) yang tampak duplikat. Saya cek status git untuk memastikan ini kondisi awal, bukan hasil edit saya.

BelanjaProyek.tsx is modified (M). Let me check the diff to see what I changed (only line 1?) vs what's already there. Let me diff.

Actually let me check git diff for BelanjaProyek.tsx to see if the duplicate modal is pre-existing (in HEAD) or introduced. Since the file is modified but my only change was line 1 import... let me verify.

Konfirmasi: duplikat modal sudah ada di kode awal (bukan dari edit saya). Saya lanjut menambahkan draft autosave pada form Belanja Proyek (Tambah Pemasukan & Pengeluaran).

Now add the hooks and restore logic after `const [isSaving, setIsSaving] = useState(false);`.

Sekarang tambahkan `clearDraft()` saat penyimpanan berhasil.

Tambahkan `DraftIndicator` di kedua blok modal (In & Out).

Now the Out form. The Out form's first field is "Pilih PO Out (Opsional)" label. Let me match:
```
            <form onSubmit={handleSaveOut} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Pilih PO Out (Opsional)</label>
```

Belanja Proyek selesai. Sekarang saya baca BelanjaDapur.tsx.

Belanja Dapur punya struktur serupa (tanpa field PO). Terapkan pola yang sama.

Now DraftIndicator in the forms. In BelanjaDapur, the In form's first field is "Tanggal" and Out form's first is also "Tanggal" — both identical! So I can't distinguish by first field. The form tags differ: handleSaveIn vs handleSaveOut. Let me match on the form + first div.

For In:
```
            <form onSubmit={handleSaveIn} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tanggal</label>
```
For Out:
```
            <form onSubmit={handleSaveOut} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tanggal</label>
```

These are distinguishable by the onSubmit. Use replace_all for each.

Sekarang modal Edit PO In.

EditPoInModal: fields to draft: selectedQtId, poInNumber, judul, tanggal, tanggalBatas. Not files.

The restore logic must integrate with the existing sessionKey sync. Careful: The render-time block restores poIn data when session changes. If I add draft restore, I want it to override with draft values when a draft exists for this poIn.

Draft key should be per poIn: `po-in-edit:${poIn.id}`.

Approach: In the `sessionChanged` branch, after setting fields from poIn, also load draft and override if exists.

But `loadDraft()` is from useFormDraft; the hook key must be null when closed. Let me define key = poIn && isOpen ? `po-in-edit:${poIn.id}` : null.

But the hook must be called before the early return `if (!poIn) return null;` (line 181). It is — I'll place hooks near line 51.

Now, enabled: isOpen && !!poIn.

Restore: integrate inside sessionChanged block:
```ts
if (sessionChanged) {
  const targetQtId = poIn.quotation_id || '';
  setPrevSessionKey(sessionKey);
  setPrevQtId(targetQtId);
  setSelectedQtId(targetQtId);
  setPoInNumber(poIn.po_in_number || '');
  setJudul(poIn.judul || '');
  setTanggal(...);
  setTanggalBatas(...);
  setExistingDocs(parseDocs(poIn.dokumen));
  setNewFiles([]);
  const d = loadDraft();
  if (d) {
    if (d.selectedQtId !== undefined) setSelectedQtId(d.selectedQtId);
    setPoInNumber(d.poInNumber ?? poIn.po_in_number ?? '');
    setJudul(d.judul ?? poIn.judul ?? '');
    if (d.tanggal) setTanggal(d.tanggal);
    setTanggalBatas(d.tanggalBatas ?? '');
  }
}
```

Hmm, but `loadDraft` depends on key which depends on poIn.id & isOpen. At the render where sessionChanged is true, key is the new value; loadDraft closure has correct key. Good.

Wait, but there's a subtlety: `loadDraft` is a useCallback with dep [key]. On the render when sessionChanged is detected, key has already been updated (since poIn.id/isOpen changed). Actually `key` is computed from poIn.id and isOpen in same render. So loadDraft is stable to that render's key. Good.

Save effect:
```ts
useEffect(() => {
  if (!isOpen || !poIn) return;
  saveDraft({ selectedQtId, poInNumber, judul, tanggal, tanggalBatas });
}, [isOpen, poIn, saveDraft, selectedQtId, poInNumber, judul, tanggal, tanggalBatas]);
```
But poIn in deps — object identity. Fine.

Also need to import useEffect.

clearDraft on success: after savePoIn.mutateAsync(...) before/after onSuccess. Add `clearDraft();`.

DraftIndicator: place inside Modal, at top of `<div className="space-y-4">`.

But careful: The "adjusting state during render" pattern combined with `loadDraft` (which calls setRestored during render) is fine.

However there's a concern: `qtChanged` branch. When user changes quotation, we don't restore draft (fine, keep as is). Actually if qtChanged and different quotation, we reset. That's fine.

Hmm, but one issue: the save effect will save draft whenever fields change, including when qtChanged resets. That's fine — it saves whatever current state.

Now the DraftIndicator should only show when there's a draft. It handles that itself.

Let me also consider: The modal is used with `isOpen` prop. The component returns null if !poIn. The hooks must be called unconditionally though — placed before the early return. Good.

Let me write the interface:
```ts
interface PoInEditDraft {
  selectedQtId: string;
  poInNumber: string;
  judul: string;
  tanggal: string;
  tanggalBatas: string;
}
```

Now let me make edits.

Import line 1: `import { useState, useMemo, useRef } from 'react';` → add useEffect. Also add DraftIndicator + useFormDraft imports.

Let me apply.

Now add the hook after `const [isSaving, setIsSaving] = useState(false);` (line ~51 originally, now shifted). Let me add after fileInputRef declaration maybe. Let me add right after `const fileInputRef = useRef<HTMLInputElement>(null);`.

Actually better place: after isSaving and fileInputRef. Let me anchor on:
```
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
```
Add the draft hook after.

But wait — the restore must happen inside the render block (sessionChanged). The hook definition should be before that block (line 60ish). Yes.

Also the save effect can come after the render block, but hooks order must be consistent. I'll add the hook + effect after fileInputRef (before selectedQt memo), and add restore inside the render block.

Let me edit.

Now add the draft restore inside the sessionChanged block. Let me edit that block to append draft loading after setting fields.

Now clearDraft on success and DraftIndicator. Let me add clearDraft before `if (onSuccess) onSuccess();`.

And DraftIndicator at top of `<div className="space-y-4">`.

Sekarang modal Edit PO Out di PurchaseOrders.tsx. Saya baca file lengkapnya.

For PurchaseOrders edit PO Out modal: fields to draft: editPoNumber, editCreatedDate, editDueDate, editSubject, editRefDate, editRef. Not docs/files.

Key: `po-out-edit:${editModal.po.id}`.

Restore: openEdit is the entry point. It sets fields then setEditModal({isOpen:true, po}). I'll use the render-time prevOpen pattern keyed on editModal.isOpen.

But careful: openEdit sets fields BEFORE setting isOpen. Then render: editModal.isOpen true, prevOpen false → restore draft (override). Good.

But there's a subtlety: `openEdit` sets editModal.po too, so editModal.po changes. The prevOpen check only on isOpen. When modal closes and reopens for a DIFFERENT po, isOpen: true→false→true. On reopen, restore runs again with new key. Good.

But also: since openEdit sets editModal.po = po, and prevOpen transition, on the render the key = po-out-edit:${po.id}. loadDraft uses correct key. Good.

Let me implement:

```ts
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
```

Hmm, but editModal.po identity changes may retrigger. Fine.

clearPoOutDraft() in handleSaveEdit after savePO.mutateAsync success — put before setEditModal close.

DraftIndicator inside modal body, after the vendor info div.

Note: hooks must be called unconditionally before any early return. There's no early return in this component. Good. Place after `const uploadFile = useUploadFile();`.

Also need import useEffect. Line 1 `import { useState, useMemo } from 'react';` and line 2 separate `import { useRef } from 'react';`. I'll add useEffect to line 1.

Let me add imports DraftIndicator + useFormDraft + interface.

Let me do the edits.

Now add the draft hook after `const uploadFile = useUploadFile();` (line ~73 now). Let me anchor on:
```
  const [isSaving, setIsSaving] = useState(false);
  const uploadFile = useUploadFile();

  const handleContinueAdd = (qt: NeracaQuotation) => {
```

Now clearPoOutDraft in handleSaveEdit before setEditModal close, and DraftIndicator in the modal.

handleSaveEdit has:
```
      setEditModal({ isOpen: false, po: null });
      setNewFiles([]);
      toast.success('PO Out berhasil diperbarui');
```
Add clearPoOutDraft() before setEditModal.

Sekarang SuratJalan.tsx.

Sekarang SuratJalan.tsx (modal Buat SJ dan Edit SJ).

Now add hooks after `const [isSavingEdit, setIsSavingEdit] = useState(false);` (line ~51 originally). Let me anchor.

Original:
```
  const [editEkspedisi, setEditEkspedisi] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const parseResiData = (sj: any) => {
```
Add draft hooks after isSavingEdit. But the hooks must precede usage; they can be here since state vars are above. Good.

Now clear drafts on success:
- handleCreateSJ: after `setShowModal(false); setSelectedPoId('');` add clearSjNewDraft();
- edit save: before/after setEditSjId(null) add clearSjEditDraft();

And DraftIndicator in both modals.

handleCreateSJ success area:
```
      await saveSJ.mutateAsync(data);
      setShowModal(false);
      setSelectedPoId('');
      toast.success('Surat Jalan berhasil dibuat');
```

Now DraftIndicator in create modal body (line ~378) and edit modal body (line ~433).

Create modal body:
```
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Pilih PO In</label>
                <SearchableSelect
```
Add indicator before the div. Unique anchor: "Pilih PO In".

Edit modal body:
```
            <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6 overflow-y-auto">
              {/* Left Column */}
```

Sekarang Quotations.tsx.

Sekarang Quotations.tsx (Tambah Quotation & Edit Quotation).

Wait — I placed the interfaces before the helper component `NeracaSelectionRow`, but there's a comment "// Helper component..." then the function. Actually my new_string inserted interfaces after toast import and before the helper comment. Good.

Now add hooks after `const [isUploading, setIsUploading] = useState(false);` (line ~137, now shifted). Let me anchor on:
```
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const saveInquiry = useSaveInquiry();
```
Insert the draft hooks before `const saveInquiry`.

Wait, but the restore logic references openEditModal state etc. Hooks order: placed after all the useState for edit states. Good.

Let me edit.

Now clear on success:
- handleAddQuotation: after `setModalTab('all');` add clearQtNewDraft();
- handleSaveEdit: before `setEditModal({ isOpen: false, quotation: null });` add clearQtEditDraft();

And DraftIndicator in both modals.

handleAddQuotation success:
```
      setShowAddModal(false);
      setSelectedNeracaIds(new Set());
      setModalSearch('');
      setModalTab('all');
      toast.success('Quotation berhasil dibuat');
```

Now DraftIndicator in edit modal body and add modal.

Edit modal body:
```
            <div className="p-4 sm:p-6 overflow-y-auto">
              <div className="bg-gray-50 border border-gray-100 rounded-lg px-4 py-2 text-sm text-gray-600 mb-4">
                Customer: <span className="font-semibold text-gray-800">{editModal.quotation.customer_name}</span>
              </div>
```
Add indicator before the Customer div (after the opening div). Unique because it references editModal.quotation.customer_name and the container class "p-4 sm:p-6 overflow-y-auto".

Add modal: Search+Tabs container:
```
            <div className="px-4 sm:px-5 pt-4 pb-0 shrink-0 space-y-3">
              {/* Search */}
              <div className="relative">
```
Add indicator as first child.

Let me apply.

Sekarang Inquiries.tsx (form Buat Inquiry, pakai react-hook-form).

Saya lanjutkan dengan form "Buat Inquiry". Baca dulu file lengkapnya.

Baca DraftIndicator dan cek pola yang sudah ada (khususnya yang memakai react-hook-form).

Lihat pola referensi di AddPoInModal.tsx untuk konsistensi.

Now I understand the pattern. Now implement in Inquiries.tsx with react-hook-form.

Approach:
- Import `useEffect` from react; import DraftIndicator, useFormDraft.
- Interface `InquiryDraft` with fields: customer_id, pic_id, request_title, request_number, request_date, offer_deadline, status, notes.
- Hook: `const { load: loadDraft, save: saveDraft, clear: clearDraft, savedAt, restored } = useFormDraft<InquiryDraft>('inquiry-new', { enabled: isModalOpen && !editingId });`
- Restore: The pattern uses render-time. With react-hook-form, `reset()` during render might be problematic. But `reset()` is a react-hook-form API. Hmm.

Actually for react-hook-form, the cleanest is to restore in `openCreate()`. But `openCreate` calls `reset({})` then we could instead do:

```ts
const openCreate = () => {
  const d = loadDraft();
  reset(d ? { ...d } : {});
  ...
};
```

But wait, `loadDraft` sets `restored` state (setState). Calling it inside an event handler is fine. Then reset with draft values. That's simpler and cleaner. But the concern: does the draft restore also need to handle the case where the modal was reopened? openCreate is called by the button. That's the only path for create. So restoring there is fine.

But there's a subtlety: the debounce save could overwrite. Let's think: When openCreate resets with draft values, the watch subscription/useEffect will fire and save the same values — fine.

Actually the issue with calling `loadDraft()` in an event handler and reading `restored`: it's fine, DraftIndicator will show "dipulihkan".

Hmm but the established pattern in other files uses render-time. However for react-hook-form, using the render-time + setValue approach is awkward. Let me think about what is safe.

Actually, react-hook-form's `reset` inside render would be a side-effect during render → bad. So I'll restore in `openCreate`.

But wait — there's also the "auto-save via useEffect with watch". For react-hook-form we can use `watch` to get all values. There's `watch()` with no args returns all values but subscribes to all — that would re-render on every change. Alternatively, use the `watch` callback subscription.

Actually in the other pages they used individual state. For react-hook-form, I'll use `useEffect` with `watch` of each registered field as dependencies. But the deps need to be individual watched values.

Cleaner: use `watch((values) => { saveDraft(...) })` subscription in a useEffect. But `watch` with a callback is a subscription that runs on every change. That's efficient — no re-render. Let me do:

```ts
useEffect(() => {
  if (!isModalOpen || editingId) return;
  const sub = watch((values) => {
    saveDraft({
      customer_id: values.customer_id ?? '',
      ...
    });
  });
  return () => sub.unsubscribe();
}, [isModalOpen, editingId, watch, saveDraft]);
```

Hmm but `watch` reference from react-hook-form is stable. This approach works and avoids re-renders.

But there's a subtlety with debounce: saveDraft debounces 600ms. Fine.

However there is an important issue: the effect runs when modal opens (create). On open, the initial `watch` subscription won't fire until a change. So a restored draft will not be re-saved immediately — fine, it's already in storage.

Also concern: when modal closes, `isModalOpen` becomes false → cleanup unsubscribes. The useFormDraft unmount flush handles pending. But the component doesn't unmount (it's a page). The pending ref flush on unmount won't happen. But the debounce timer will still fire since useFormDraft is still mounted (the page stays mounted). Actually the timer is inside useFormDraft which stays mounted, so the pending write will complete after 600ms. Good.

Wait — `enabled` is `isModalOpen && !editingId`. When modal closes, enabled becomes false, but pendingRef already set; the timeout still fires and writes (save() checks enabled only at call time, not at timeout time). Good, so pending write persists. 

Now, simpler and consistent: Let me check how a react-hook-form-based approach is used elsewhere... There's no existing example. So I'll pick the callback-subscription approach.

Actually, wait. Let me reconsider whether to use the render-time approach consistent with other files. Since react-hook-form holds values internally, the render-time approach would need setValue calls during render. That's a side effect during render for an external store — React may warn. Let's avoid.

Hmm, but actually there's a concern with lint rule `react/set-state-in-effect`? The `loadDraft`/`saveDraft`/`clearDraft` in useFormDraft use setState internally but that's in the hook, not in the effect in this component. The effect calls `saveDraft` which internally schedules a setTimeout → setState happens async, not during effect. So no lint issue.

Actually there is issue: the effect body calls `watch(...)` subscription — fine.

Let me also handle restore for the edit case? The scope says "Buat Inquiry" - the create form. Draft only for new. Good, key 'inquiry-new', enabled isModalOpen && !editingId.

Now clearDraft: in `onSubmit` onSuccess, call `clearDraft()`.

Now restore: modify `openCreate`:
```ts
const openCreate = () => {
  const d = loadDraft();
  reset(d ?? {});
  ...
};
```
But `reset(d ?? {})` — d may have `status` undefined? It's fine.

Wait, one issue: the draft is saved for create only. If a user opens create form, types nothing, closes, then... no changes → watch subscription won't fire → no draft. Good.

However: reset(d) where d was loaded — but `loadDraft` sets restored=true. Good, DraftIndicator shows restored.

Hmm, but there's an ordering concern: `loadDraft` uses key `'inquiry-new'` regardless of enabled (enabled only gates save). Actually load() checks `if (!key) return null;` — key is always 'inquiry-new' non-null. So load works even when modal closed. Good.

Now, also need DraftIndicator at top of the form. Insert inside `<form ... className="space-y-4">` first child.

Let me write the edits.

Edit 1: imports.
Line 1: `import { useState, useMemo, useCallback } from 'react';` → add useEffect.
Add imports for DraftIndicator and useFormDraft.

Edit 2: interface InquiryDraft after `interface UploadedDoc`.

Edit 3: add hook after useForm declaration.

Edit 4: modify openCreate.

Edit 5: add save useEffect.

Edit 6: add clearDraft in onSubmit onSuccess.

Edit 7: add DraftIndicator in form.

Let me do them.

For the interface, fields: customer_id, pic_id, request_title, request_number, request_date, offer_deadline, status, notes — all string.

For save subscription, I need to convert values. Let me write:

```ts
useEffect(() => {
  if (!isModalOpen || editingId) return;
  const sub = watch((values) => {
    saveDraft({
      customer_id: values.customer_id ?? '',
      pic_id: values.pic_id ?? '',
      request_title: values.request_title ?? '',
      request_number: values.request_number ?? '',
      request_date: values.request_date ?? '',
      offer_deadline: values.offer_deadline ?? '',
      status: values.status ?? 'Jalan',
      notes: values.notes ?? '',
    });
  });
  return () => sub.unsubscribe();
}, [isModalOpen, editingId, watch, saveDraft]);
```

Wait `watch` from useForm — stable across renders. OK.

But there's an oxlint concern: the file has `// oxlint-disable-next-line react/incompatible-library` before `const watchCustomerId = watch('customer_id');`. If I use `watch` inside an effect, that might trigger the same lint rule. Hmm. The incompatible-library rule flags watch() usage because React Compiler can't analyze it. Let me be careful.

Alternative: avoid `watch()` subscription and instead watch individual fields via the returned `watch('field')` calls which return values on render, and use them as deps in useEffect.

```ts
const watchCustomer = watch('customer_id');
const watchPic = watch('pic_id');
const watchTitle = watch('request_title');
const watchNumber = watch('request_number');
const watchDate = watch('request_date');
const watchDeadline = watch('offer_deadline');
const watchStatus = watch('status');
const watchNotes = watch('notes');
```

But `watch('x')` also is the incompatible-library; each needs the disable comment. That is verbose. Hmm.

Actually the existing code already calls `watch('customer_id')` and `watch('pic_id')` (line 84 and 447). Line 84 has the disable comment. Line 447 `watch('pic_id')` inside JSX doesn't have comment — presumably the rule only flags when the result is used in a way the compiler analyzes? Or maybe lint isn't strict. Let me check if there's a lint config listing this rule and whether build passes.

Actually, let me reconsider: rather than fight lint, use the callback subscription but add the disable comment for that line.

Hmm, but I don't know the exact lint behavior. Let me just check the current lint/build situation first — run `npm run lint`? That may be slow. Let me check package.json scripts.

Actually, let me first just check whether other files that use react-hook-form + draft exist. There are none. 

Let me check the oxlint config to understand the rule.

Let me search for oxlint config.

Let me check .oxlintrc.json to understand rules, and check if `watch` callback usage would be flagged.

Sekarang terapkan draft autosave pada form Buat Inquiry.

Now add the interface InquiryDraft after UploadedDoc interface.

Now add the hook after the useForm block (after line with `const watchCustomerId = watch('customer_id');`). Let me add:

```ts
  const { load: loadDraft, save: saveDraft, clear: clearDraft, savedAt, restored } =
    useFormDraft<InquiryDraft>('inquiry-new', { enabled: isModalOpen && !editingId });
```

Place right after `const user = ...` maybe. Let me insert after the useForm/watch block. Actually `watch` is destructured from useForm; the draft hook doesn't depend on watch. Place after `const user = useAuthStore(...)`.

Now for saving, I'll use the watch subscription in an effect. But `watch` with callback — need `const sub = watch(cb)`. The oxlint `react/incompatible-library` isn't enabled, so fine. But let me double check `watch` supports a callback subscription that returns `{ unsubscribe }`. Yes, react-hook-form's watch accepts a callback and returns a subscription with unsubscribe.

Let me add both hook and effect.

Where to add the effect? After the filteredPics derivation, before notifications? Order doesn't matter much. I'll add right after the draft hook declaration for locality, but the effect uses `isModalOpen`, `editingId`, `watch`, `saveDraft` — all defined. `isModalOpen` is defined above. Yes.

Let me place the hook right after `const user = useAuthStore(...)`, and the effect right after the hook.

Actually I realize there might be an issue: the effect references `isModalOpen` and `editingId` which are declared at top (lines 58-59). Good.

Let me do the edit.

Now modify openCreate to restore draft.

Now add clearDraft() in onSubmit onSuccess. Let me find the onSuccess block.

Line ~ state. Let me edit:
```
    saveInquiry.mutate(payload, {
      onSuccess: () => {
        setIsModalOpen(false);
        setSelectedFiles([]);
        setUploadedDocs([]);
        toast.success(...);
      },
```
Add `clearDraft();` after toast or before setModal close. I'll add after setUploadedDocs([]).

Note: `clearDraft` clears the 'inquiry-new' draft. But this onSubmit is also used for edit mode. In edit mode, clearDraft would clear the new-form draft key too. Hmm — the draft key is 'inquiry-new' for the create form. If a user has a pending create draft and then edits an existing inquiry and saves, clearDraft() would wipe the create draft. That's a minor edge case but not ideal.

Better: only clear when not editing. Let's guard: `if (!editingId) clearDraft();`. But at onSuccess time editingId is unchanged (still the value at submit). Actually editingId remains set until modal closes. So `!editingId` indicates create mode. Good.

Actually wait, other implementations (e.g., Invoices) just call clearDraft unconditionally. But to be safe and correct, I'll guard.

Hmm, but consider consistency. In the other pages the create and edit used separate keys, so unconditional clear in the create handler is fine. Here create and edit share the same form/handler. The draft only applies to create. So guard with `!editingId`.

Let me edit.

Now add DraftIndicator at top of form (create only). Insert after `<form onSubmit={handleSubmit(onSubmit)} className="space-y-4">`.

Use `{!editingId && <DraftIndicator ... />}`.

Form Inquiry selesai. Sekarang cari form data master (Customer/Vendor/Produk).

Data master forms: Customers.tsx, Vendors.tsx, Products.tsx. Let me read them. They may be large. Let me read each.

Let me read Customers.tsx first.

Sekarang Customers.tsx (Customer + PIC).

Now add hooks and save effects after `const picCustomerId = picForm.watch('customer_id');`.

The current code (after edit) is around line 66. Let me add.

Now update openCreateCustomer and openCreatePic to restore drafts.

Careful: `loadCustomerDraft` etc. are declared after `openCreateCustomer`? No — openCreateCustomer is at line ~120 (after filteredPics). The hooks are at line 68-72, before. Good.

Edit openCreateCustomer: `customerForm.reset({ npwp: '', ...(loadCustomerDraft() ?? {}) });`

Wait: spread order. `{ npwp: '', ...(d ?? {}) }` — d doesn't include npwp so npwp stays ''. Good.

Actually simpler: `customerForm.reset({ npwp: '', ...d });` but d may be null → spreading null throws? `{...null}` is fine in JS (no-op). Actually `{...null}` is valid and yields {}. Yes, object spread of null/undefined is allowed. So `{ npwp: '', ...loadCustomerDraft() }` — but TypeScript may complain about spreading possibly-null. Let me use `...(loadCustomerDraft() ?? {})`.

For PIC: `picForm.reset(loadPicDraft() ?? {});`

Now clear drafts in submit onSuccess.

onCustomerSubmit onSuccess:
```
      onSuccess: () => {
        setIsCustomerModalOpen(false);
        toast.success(...);
      },
```
Add `if (!editingCustomerId) clearCustomerDraft();`.

onPicSubmit onSuccess similarly.

Now add DraftIndicator in both modals. 

Customer modal: after `<form onSubmit={customerForm.handleSubmit(onCustomerSubmit)} className="space-y-4">` add `{!isEditingCustomer && <DraftIndicator ... />}`.

PIC modal: after `<form onSubmit={picForm.handleSubmit(onPicSubmit)} className="space-y-4">` add.

Sekarang Vendors.tsx.

Vendor form fields: code, vendor_name, npwp(file), address, email, products, bank_name, bank_account_name, bank_account_number.
PIC vendor: name, vendor_id, position, phone.

Implement same as Customers. Note file starts with BOM `\ufeff`. The first line is `import { useState, useMemo } from 'react';` with BOM. I'll match carefully — the Edit old_string must match exactly. The BOM is at start of line 1. I'll include it? Risky. Instead, I can do the import edit by targeting a unique substring not at the start. Let me instead edit line 1 by replacing `import { useState, useMemo } from 'react';\nimport { Plus, Edit2, Trash2, Loader2, Building2, Users } from 'lucide-react';` — but the BOM precedes `import`. If I don't include the BOM in old_string, the match will be at position after BOM, which is fine since Edit does substring replacement. Actually old_string `import { useState, useMemo } from 'react';` appears at line 1 after the BOM — substring match works. But is there another occurrence? No. Good, no BOM needed in old_string.

Let me do the edits.

Edit 1: `import { useState, useMemo } from 'react';` → `import { useState, useMemo, useEffect } from 'react';` (unique).

Edit 2: add imports DraftIndicator/useFormDraft + interfaces. I'll append after the imports block, before `export default function Vendors() {`.

Insert after line 13 `import { generateId } from '@/lib/utils';`:
```
import DraftIndicator from '@/components/DraftIndicator';
import { useFormDraft } from '@/hooks/useFormDraft';
```
Wait better to group: put them right after SearchableSelect import. But simpler to add after generateId import line. It's fine.

Then interfaces before export default.

Let me combine: replace
```
import { generateId } from '@/lib/utils';

export default function Vendors() {
```
with
```
import { generateId } from '@/lib/utils';
import DraftIndicator from '@/components/DraftIndicator';
import { useFormDraft } from '@/hooks/useFormDraft';

interface VendorDraft {
  code: string;
  vendor_name: string;
  address: string;
  email: string;
  products: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_number: string;
}

interface PicVendorDraft {
  name: string;
  vendor_id: string;
  position: string;
  phone: string;
}

export default function Vendors() {
```

Then hooks + effects after `const picVendorId = picForm.watch('vendor_id');`.

Then openCreateVendor / openCreatePic restore.

Then clear in onVendorSubmit/onPicSubmit.

Then DraftIndicator in both modals.

Let's go.

BOM preserved apparently. Now edit imports block + interfaces.

Now clear in submit successes.

Now DraftIndicator in both vendor modals.

Vendor modal form: `<form onSubmit={vendorForm.handleSubmit(onVendorSubmit)} className="space-y-4">` followed by `<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">`.

PIC modal form: `<form onSubmit={picForm.handleSubmit(onPicSubmit)} className="space-y-4">` followed by `<FormField label="Nama PIC" required ...>`.

Sekarang Products.tsx.

Products.tsx tidak punya form (hanya viewer riwayat) — tidak perlu draft. Semua form target lain sudah selesai. Sekarang verifikasi build & lint.

Build sukses. Sekarang lint.

3 warning (bukan error) soal `watch()`. Kode lama menekan ini dengan komentar `oxlint-disable`. Saya tambahkan komentar serupa agar bersih.

Also add disable comment before picForm.watch in both files (to be safe). Let me add.

Selesai. Semua form yang dipilih sudah mendapat autosave draft lokal (anti-putus koneksi), dan verifikasi lulus.

## Yang dikerjakan sesi ini

**Form Buat Inquiry** — [Inquiries.tsx](file:///d:/appsheetMPA/src/pages/Inquiries.tsx)
- Draft key `inquiry-new` (hanya mode buat baru). Karena form ini pakai `react-hook-form`, draft disimpan lewat subscribe `watch()` dan dipulihkan via `reset(draft)` di `openCreate()`. `clearDraft()` dipanggil saat simpan sukses (mode buat).

**Data master — Customers** — [Customers.tsx](file:///d:/appsheetMPA/src/pages/Customers.tsx)
- Form Tambah Customer (`customer-new`) dan Tambah PIC (`pic-new`), masing-masing restore di `openCreate*`, simpan via `watch()`, clear saat sukses.
- Field NPWP (file) tidak diikutkan draft (file tak bisa dipulihkan), jadi tidak ada risiko mengirim nama file sebagai URL.

**Data master — Vendors** — [Vendors.tsx](file:///d:/appsheetMPA/src/pages/Vendors.tsx)
- Form Tambah Vendor (`vendor-new`, termasuk info rekening) dan Tambah PIC (`pic-vendor-new`).

**Products** — [Products.tsx](file:///d:/appsheetMPA/src/pages/Products.tsx) tidak punya form (hanya viewer riwayat), jadi tidak perlu draft.

## Verifikasi
- `npm run build` — sukses
- `npm run lint` — 0 warning / 0 error (komentar `oxlint-disable` ditambahkan untuk `watch()` sesuai pola kode lama)
- `npm run test` — 72 test lulus

## Status keseluruhan scope
Semua form yang Anda pilih sudah ber-draft: Buat Invoice, Belanja Proyek & Dapur, Edit PO In/Out, Surat Jalan (buat+edit), Quotation (buat+edit), Buat Inquiry, serta data master Customer/Vendor/Produk.

Catatan: tab **Pengaturan Margin** di halaman Customers (editor inline massal, bukan modal form) belum saya beri draft karena di luar daftar form — beri tahu bila ingin ditambahkan juga.

---

**User**

kalau neraca / detail neraca gimana apa perlu dibuat draft juga ? gimana menurutmu ? kalau pengaturan margin apakah perlu juga ?

**Assistant**

Biar rekomendasinya berdasar, saya cek dulu struktur form di Neraca & Detail Neraca.

Let me look deeper at NeracaDetail.tsx around lines 128-330 (the detail form = "Detail Neraca" with lots of fields) and 649-750 (modal Add/Edit Item). The "Detail" section seems to be an inline form (detail state with detailDirty) — this is the "Detail Neraca" the user refers to. That's a big form with many numeric inputs, auto-save? Let me read lines 90-330.

Also Neracas.tsx modal is just a name field (trivial). And there's a Duplicate modal (select source) — trivial.

Let me read NeracaDetail.tsx sections.

Now let me look at the Detail Neraca inline form section (the "Detail Neraca" fields). Let me read around lines 300-460 to see the inputs, and check whether it's a modal or inline. And see the Add/Edit Item modal fields (649-750).

Let me read 300-470.

Now let me see the Add/Edit Item modal fields in detail (lines 649-750).

Saya sudah cek strukturnya. Ini penilaian saya per form:

**Layak dibuat draft (multi-field, isian banyak, berisiko hilang):**
- **Modal "Tambah/Edit Item"** di [NeracaDetail.tsx](file:///d:/appsheetMPA/src/pages/NeracaDetail.tsx#L648-L749) — 10+ field (vendor, kategori VK/KC, item customer/vendor, difficulty, DT, qty, harga beli, berat). Setara beratnya dengan form yang sudah kita kerjakan.
- **Panel Ongkir & Difficulty** di [NeracaDetail.tsx](file:///d:/appsheetMPA/src/pages/NeracaDetail.tsx#L371-L445) — form inline dengan banyak input angka + tombol "Simpan Pengaturan" (sudah ada flag `detailDirty`). Kalau koneksi putus/refresh, isian kalkulasi hilang. Perlu penanganan khusus karena ada sinkronisasi dari server.
- **Modal "Atur Diskon Vendor"** di [NeracaDetail.tsx](file:///d:/appsheetMPA/src/pages/NeracaDetail.tsx#L842-L1008) — 5 field (diskon %, cash, DP, PPN).

**Menurut saya tidak perlu (terlalu sepele / bukan form isian):**
- **Modal Neraca (Tambah/Edit)** — [Neracas.tsx](file:///d:/appsheetMPA/src/pages/Neracas.tsx#L348-L361) hanya 1 field: nama.
- **Modal Duplikat Neraca** — cuma 1 dropdown pilih sumber.
- **Modal "Atur Margin Customer"** di Detail Neraca — 1 angka.
- **Modal "Resume Item"** — read-only.

**Bisa, tapi prioritas rendah:**
- **Tab "Pengaturan Margin"** di [Customers.tsx](file:///d:/appsheetMPA/src/pages/Customers.tsx#L440-L495) — editor massal inline (banyak customer sekaligus). Bisa di-draft (simpan `marginEdits`), tapi manfaatnya sedang karena biasanya cepat diulang.

Silakan pilih mau saya kerjakan yang mana.

Baik, keempatnya saya kerjakan. Cek dulu tipe data terkait.

Baca bagian impor dan modal-modal di NeracaDetail.tsx.

Now read the vendor discount modal region 842-1008 to know structure.

Now let me read the margin modal in NeracaDetail (1010-1030) — but that's the single-field margin modal, which we skip.

Now let me implement in NeracaDetail.tsx:

1. Imports: add `useEffect`, `DraftIndicator`, `useFormDraft`.
2. Interfaces: `NeracaItemDraft`, `VendorDiscountDraft`, `DetailSettingsDraft`.
3. Item modal draft: hook, restore in openCreate, save effect, clear on success, indicator.
4. Vendor discount draft: hook, render-time restore, save effect, clear on success, indicator.
5. Detail settings draft: hook, sync-block overlay, save effect, clear on success.

Let me be careful with the detail panel: `saveDetailHandler` onSuccess currently `setDetailDirty(false)`. Add `clearDetailDraft()`.

Now write edits.

Edit 1: imports line 1 and add Draft imports.

Line 1: `import React, { useState, useMemo, useCallback } from 'react';` → add useEffect.
Add:
```
import DraftIndicator from '@/components/DraftIndicator';
import { useFormDraft } from '@/hooks/useFormDraft';
```
Where? After DeleteConfirmModal import (line 7). Let me add after line 7.

Edit 2: interfaces — add after the DELIVERY_TIMES const or before component. Let me add after `const DELIVERY_TIMES = [...]` block (line 33), before `function fmt`.

Actually better place near other interfaces; there are none. Add after the constants block.

Interfaces:
```ts
interface NeracaItemDraft {
  vendor_id?: string;
  category_vk?: string;
  category_kc?: string;
  item_customer?: string;
  item_vendor?: string;
  difficulty?: string;
  dt_kc?: string;
  dt_vk?: string;
  qty?: number | '';
  harga_beli?: number | '';
  berat?: number | '';
}

interface VendorDiscountDraft {
  pct: number | '';
  cash: number | '';
  dpPct: number | '';
  dpCash: number | '';
  ppnPct: number | '';
  vdFormType: 'pct' | 'cash';
  dpFormType: 'pct' | 'cash';
}

type DetailSettingsDraft = Partial<Record<keyof NeracaDetailType, number | ''>>;
```

Hmm, `NeracaItem['qty']` is number. DeepPartial → number | undefined. Assign to `number | '' | undefined` OK. But `reset(d)` where d: NeracaItemDraft — reset expects DeepPartial<NeracaItem>; our draft has `qty?: number | ''` which is NOT assignable to `qty?: number`. TS error!

`reset` param type: let me consider. `reset(values?: TFieldValues | DeepPartial<TFieldValues>)`. Actually RHF `reset` signature: `reset(values?: TFieldValues | ResetAction<TFieldValues>, keepStateOptions?: Partial<KeepStateOptions>): void`. Hmm, in v7.4x it's `reset(values?: DeepPartial<TFieldValues> | ...)`. Original code calls `reset({})` and `reset(item)` (full item). Passing `{}` works because `{}` is assignable to DeepPartial. Passing a draft with `qty?: number|''` to DeepPartial<NeracaItem> → error since `''` not assignable to number.

To avoid, type draft numeric fields as `number` only... but ThousandInput can emit `''` when cleared. So real values can be ''. DeepPartial of `number` wouldn't allow ''. So storing '' is needed.

Solution: keep draft type with `number | ''` but cast at reset: `reset(d as DeepPartial<NeracaItem>)`? Hmm, cast through unknown maybe. Or `reset({ ...d } as any)` — but avoid `any`.

Alternative: use `setValue` for each field in the restore instead of reset. But that's verbose.

Cleanest: type the draft fields as `NeracaItem['qty'] | ''` etc. Then cast when calling reset: since DeepPartial expects number but we have number|'', a cast is needed anyway.

Hmm. Let me check how reset is typed exactly. Let me look at the react-hook-form version. Actually, simpler: the `saveDraft` side. `watch(cb)` gives DeepPartial<NeracaItem> where qty: number|undefined. Passing that to saveDraft(draft) where draft expects number|'' → fine (number assignable to number|''). So save is fine without cast.

For restore, use `reset(d as any)`? I'd rather avoid `any`. Let me define the draft type numeric fields as `NeracaItem['qty']` (=number) but then how to store ''? We'd coerce '' to 0? That would corrupt (empty vs 0). Hmm. Actually for qty, `Number(data.qty) || 1` handles it. For harga_beli/berat, `Number(...) || 0`. But storing '' vs 0 differs visually? ThousandInput shows formatStr('') = '' vs formatStr(0) = '0'. Minor.

But actually, does the draft even need to preserve '' vs 0? If user typed nothing, it's '' → restore as '' keeps the placeholder. Fine.

I think casting is acceptable. In this codebase they already use `as any` in this file (line 383: `as any`). So casting is consistent with the file's style. I'll use `reset(d as NeracaItem)`? No — NeracaItem requires all fields. 

Let me check the actual reset type to decide. Let me grep node_modules/react-hook-form types quickly.

Actually, simpler robust approach: use `reset` with the draft merged into a full-ish object but cast via `as DeepPartial<NeracaItem>`. I can import DeepPartial? It's exported from react-hook-form as a type. `import { useForm, Controller, type DeepPartial } from 'react-hook-form';` Hmm, DeepPartial is exported (deprecated in newer versions).

Let me just check the version and reset signature.

Let me grep.

Let me find the reset signature specifically.

Baca area tab margin di Customers.tsx dan state terkait.

Let me read Customers.tsx lines 290-330 and 490-560 to see the margin panel.

Now I have all I need. Let me implement.

Start with NeracaDetail.tsx.

### Edit 1: imports
Line 1 add useEffect; add DraftIndicator + useFormDraft imports.

### Edit 2: interfaces after DELIVERY_TIMES const block.

Add:
```ts
const DETAIL_EDIT_KEYS = [
  ...VK_GROUPS.map(g => `ongkir_${g.toLowerCase()}`),
  ...KC_GROUPS.map(g => `ongkir_${g.toLowerCase()}`),
  ...DIFFICULTIES.map(d => `difficulty_${d.toLowerCase()}`),
] as (keyof NeracaDetailType)[];

interface NeracaItemDraft { ... }
interface VendorDiscountDraft { ... }
type DetailSettingsDraft = Partial<Record<keyof NeracaDetailType, number>>;
```

Hmm, placing `DETAIL_EDIT_KEYS` after constants is fine.

### Edit 3: hooks

Where to put hooks? Component starts around line 78? Let me check: `export default function NeracaDetailPage()` maybe line 78. The item form hook is at line 257, detail state at 128, vendor discount state at 181. I'll add the three draft hooks in respective places.

For item draft hook: add right after `const { register, handleSubmit, reset, control, formState: { errors } } = useForm<NeracaItem>();` (line 257).

For detail draft hook: add after `const [syncedDetailData, setSyncedDetailData] = useState(detailData);` (line 130) — but hook must be called before the sync block (which uses loadDetailDraft). Sync block is lines 133-136. So insert hook between line 130 and 132 comment... Actually order: I'll insert after line 130.

Wait, the sync block references `loadDetailDraft` (a hook return). Hooks must be declared before use in the render body — yes since it's sequential.

For vendor discount draft hook: add after `const [dpFormType, setDpFormType] = useState<'pct' | 'cash'>('pct');` (line 188).

Also need `prevVendorDiscountModalId` state for render-time restore. And a save effect.

Let me write each edit carefully.

#### Item modal draft

Hook (after line 257):
```ts
  // Draft lokal untuk form Tambah Item (anti-putus koneksi) — hanya mode buat baru.
  const { load: loadItemDraft, save: saveItemDraft, clear: clearItemDraft, savedAt: itemSavedAt, restored: itemRestored } =
    useFormDraft<NeracaItemDraft>('neraca-item-new', { enabled: isModalOpen && !editingItemId });

  useEffect(() => {
    if (!isModalOpen || editingItemId) return;
    // oxlint-disable-next-line react/incompatible-library
    const sub = watch((values) => {
      saveItemDraft({
        vendor_id: values.vendor_id ?? '',
        category_vk: values.category_vk ?? '',
        category_kc: values.category_kc ?? '',
        item_customer: values.item_customer ?? '',
        item_vendor: values.item_vendor ?? '',
        difficulty: values.difficulty ?? '',
        dt_kc: values.dt_kc ?? '',
        dt_vk: values.dt_vk ?? '',
        qty: typeof values.qty === 'number' ? values.qty : 0,
        harga_beli: typeof values.harga_beli === 'number' ? values.harga_beli : 0,
        berat: typeof values.berat === 'number' ? values.berat : 0,
      });
    });
    return () => sub.unsubscribe();
  }, [isModalOpen, editingItemId, watch, saveItemDraft]);
```
But `watch` is not destructured! The destructure is `{ register, handleSubmit, reset, control, formState: { errors } }`. Need to add `watch`.

So Edit: change destructure to include `watch`:
`const { register, handleSubmit, reset, control, watch, formState: { errors } } = useForm<NeracaItem>();`

#### openCreate restore
```ts
  const openCreate = () => {
    reset(loadItemDraft() ?? {});
    setEditingItemId(null);
    setIsModalOpen(true);
  };
```

#### clear on success
`saveItem.mutate(payload, { onSuccess: () => setIsModalOpen(false) });` → 
```ts
saveItem.mutate(payload, { onSuccess: () => { setIsModalOpen(false); if (!editingItemId) clearItemDraft(); } });
```

#### DraftIndicator in item modal
After `<form onSubmit={handleSubmit(onSubmitItem)} className="space-y-4">`:
`{!editingItemId && <DraftIndicator savedAt={itemSavedAt} restored={itemRestored} onClear={clearItemDraft} />}`

#### Vendor discount draft

Hook after line 188:
```ts
  const vdDraftKey = vendorDiscountModalId ? `neraca-vd:${neracaId}:${vendorDiscountModalId}` : null;
  const { load: loadVdDraft, save: saveVdDraft, clear: clearVdDraft, savedAt: vdSavedAt, restored: vdRestored } =
    useFormDraft<VendorDiscountDraft>(vdDraftKey, { enabled: !!vendorDiscountModalId });

  const [prevVdModalId, setPrevVdModalId] = useState<string | null>(null);
  if (prevVdModalId !== vendorDiscountModalId) {
    setPrevVdModalId(vendorDiscountModalId);
    if (vendorDiscountModalId) {
      const d = loadVdDraft();
      if (d) {
        setVdForm({ pct: d.pct, cash: d.cash, dpPct: d.dpPct, dpCash: d.dpCash, ppnPct: d.ppnPct });
        setVdFormType(d.vdFormType);
        setDpFormType(d.dpFormType);
      }
    }
  }

  useEffect(() => {
    if (!vendorDiscountModalId) return;
    saveVdDraft({ ...vdForm, vdFormType, dpFormType });
  }, [vendorDiscountModalId, vdForm, vdFormType, dpFormType, saveVdDraft]);
```

Wait — write this in Bahasa? The code comments in this project are Indonesian. I'll use Indonesian comments.

Note: the render-time restore block references `loadVdDraft` which is defined just above. Good.

But careful with write phases: `setPrevVdModalId(same)` then `setVdForm(...)` during render — allowed (adjusting state during render). 

However, an issue: this restore block runs on EVERY render where the id changed. On the render right after handleOpenVdModal (which set the id and the form), the block overrides the form with draft if any. Good.

But it also runs on initial mount where prevVdModalId(null) === vendorDiscountModalId(null) → no-op. Good.

#### clear on save
In handleSaveVd, after `await saveVd.mutateAsync(payload);` add `clearVdDraft();` before `setVendorDiscountModalId(null);`.

#### DraftIndicator in vendor discount modal
Inside the IIFE, at top of the returned `<div className="space-y-6">`:
`<DraftIndicator savedAt={vdSavedAt} restored={vdRestored} onClear={clearVdDraft} />`

#### Detail settings draft

Hook after line 130 (`const [syncedDetailData, setSyncedDetailData] = useState(detailData);`):
```ts
  const { load: loadDetailDraft, save: saveDetailDraft, clear: clearDetailDraft, savedAt: detailSavedAt, restored: detailRestored } =
    useFormDraft<DetailSettingsDraft>(`neraca-detail:${neracaId}`, { enabled: !isLocked });
```
Wait `isLocked` is defined later (line 171-172). Hooks order: `useFormDraft` must be called unconditionally; it's fine to place it earlier but it references `isLocked` which is declared later with `const` → TDZ error (used before initialization). So place the hook AFTER isLocked definition (line 172). But the sync block (line 133) uses loadDetailDraft... which is before. Conflict.

Options: place hook early (after line 130) and don't reference isLocked in enabled (use a different gate). Since isLocked isn't available yet, I can gate enabled on nothing (always enabled) but guard in the save effect with isLocked. Actually `enabled` mainly controls whether save/clear do anything. If I set enabled: true always, save() would work even when locked — but the save effect guards `if (isLocked) return;`. And restore when locked: detail inputs are disabled, so restoring draft while locked would set detailDirty → Save button disabled when locked anyway (`disabled={isLocked || !detailDirty}`). Showing a "draft restored" indicator when locked is odd. 

Alternative: move the draft hook after isLocked and move the overlay logic. But the overlay must be in the sync block (line 133).

Hmm. Better: rearrange — move the "detail/lock" derivations? isLocked depends on myInvoices which depends on queries defined at 156-172. That's a lot.

Alternative: Don't gate `enabled` on isLocked; instead gate the restore/save effects. But the restore happens in the sync block (render). I can guard: `if (isLocked) { setDetail(detailData ?? DEFAULT_DETAIL); } else { overlay draft }`. But isLocked is used at line 133 before its declaration at 172 → TDZ.

Hmm, that's a real problem: the sync block at 133 runs during render; referencing isLocked there would throw.

Option: move the detail draft hook + restore logic to AFTER isLocked is declared, and convert the render-time sync overlay into a separate render-time block placed after isLocked:

The existing sync block at 133-136:
```ts
if (detailData !== syncedDetailData) {
  setSyncedDetailData(detailData);
  setDetail(detailData ?? DEFAULT_DETAIL);
}
```
I can keep this block as-is (server sync), and add ANOTHER render-time block after isLocked to overlay the draft once (keyed on neracaId):

Actually simpler: use a different restore trigger that doesn't need isLocked: overlay the draft in the same sync block but the draft hook is declared before (enabled without isLocked). Then the save effect (placed after isLocked) guards with isLocked.

So:
- Hook (before sync block, ~line 131): `useFormDraft<DetailSettingsDraft>(\`neraca-detail:${neracaId}\`, { enabled: true })`. Hmm enabled default is true anyway; I can omit options. But I want to avoid saving when locked — handled in the effect guard.

Actually `enabled: true` means save/clear always active. The only caller of save is my effect (guarded by isLocked). clear is called on successful save (can't happen when locked since Save disabled). restore happens in sync block.

But should the indicator show when locked? If a draft exists and neraca is locked, we'd overlay + setDetailDirty(true) → indicator shows and Save is disabled (because isLocked). Slightly odd but harmless; user can clear via the indicator's clear button. Acceptable.

Hmm, but actually when locked, overlaying the draft would overwrite the displayed server values with stale local edits — which is arguably wrong when locked. But it also preserves the user's unsaved edits. Edge case. To be safe, guard the overlay with `!isLocked`. But isLocked unavailable at line 133.

Solution: move the sync+overlay block to after isLocked? But `detail` setter and `syncedDetailData` are declared at 128-130, and `detailData` at 126. Moving the block to after isLocked (line 173) is fine—the block is just render logic, order among statements doesn't matter for correctness as long as it runs before the JSX uses `detail`. Actually it does matter: the block should run before the parts of the render that read `detail`... no, in React, setState during render triggers a re-render before the DOM commits, so order within the render doesn't matter for correctness. It only must be before any `return`. So I can move/keep the block anywhere before the return.

Hmm, but moving it means the first render shows server/default values and then re-renders. Same as now.

OK, I'll do this: keep sync block at 133 but WITHOUT overlay (as-is), and add the overlay in a NEW render-time block after isLocked (line 172), keyed on neracaId + draft:

```ts
  // Pulihkan draft pengaturan ongkir/difficulty (sekali per neraca).
  const [prevDetailDraftKey, setPrevDetailDraftKey] = useState<string | null>(null);
  if (!isLocked && prevDetailDraftKey !== neracaId) {
    setPrevDetailDraftKey(neracaId);
    const d = loadDetailDraft();
    if (d) {
      setDetail(prev => ({ ...prev, ...d }));
      setDetailDirty(true);
    }
  }
```
This runs after the sync block on the same render (so server data already applied). On mount: detailData undefined → sync sets detail=DEFAULT_DETAIL; overlay merges draft. When server data arrives (detailData changes) → sync sets detail = server data, wiping the overlay! Because syncedDetailData changes again.

Order per render: sync block executes, then overlay block. On the render where detailData arrives: sync sets detail=serverData; overlay block: prevDetailDraftKey === neracaId already (set on first render) → no overlay → draft lost!

Hmm. So the overlay must re-apply whenever the sync reapplies. 

Better: put the overlay INSIDE the sync block, but avoid isLocked there.

Given the complexity and that locked is a rare edge, I'll put the overlay inside the sync block and not check isLocked there. Then:

```ts
if (detailData !== syncedDetailData) {
  setSyncedDetailData(detailData);
  const d = loadDetailDraft();
  if (d) {
    setDetail({ ...(detailData ?? DEFAULT_DETAIL), ...d });
    setDetailDirty(true);
  } else {
    setDetail(detailData ?? DEFAULT_DETAIL);
  }
}
```

But calling loadDetailDraft() inside this block — load() calls setRestored(true) if draft exists → setState during render → triggers re-render; on that re-render condition is false → no loop. OK.

But there's a subtle double-execution concern: React may render twice (StrictMode dev double-render). setState-during-render blocks run each render; the condition `detailData !== syncedDetailData` is true until syncedDetailData catches up. In StrictMode, functions don't double-invoke render in a way that breaks this (React calls the component function twice but discards one result; state updates during the discarded pass are... actually it re-runs). Should be fine.

Also when detailData is undefined initially and draft exists: we'd set detail = {...DEFAULT_DETAIL, ...d} and dirty=true, then when server data arrives, sync sets detail = {...serverData, ...d} again, dirty stays true. Good — draft preserved. 

Now `loadDetailDraft` referenced at line 133 must be declared before. So hook at ~line 131. And `enabled` can't reference isLocked. I'll use `{ enabled: true }`? Or omit options entirely (default enabled true). But then when locked, the Save button is disabled so clear never called via save; but the indicator's clear button is available. Fine.

Hmm, actually wait: I realize there's a problem with `enabled: true` + the save effect when locked: I guard the effect. Good.

Actually, simpler: I can compute the lock condition earlier? No.

Alternatively, move the hook AFTER isLocked (line 172) and move the ENTIRE sync block to after isLocked too. Let me just do that: relocate the sync block (lines 132-136) to right after isLocked (line 172). Then the hook can be declared after isLocked as well and reference it.

Is `detail` / `setDetail` referenced anywhere between line 137 and 172? Let me check: updateDetail (138-141) uses setDetail; saveDetailHandler (143-153). The sync block placement relative to these is irrelevant (all are function definitions/state). Moving the sync block lower is safe.

But `updateDetail` and `saveDetailHandler` reference `detail`/`setDetail`—fine.

Hmm, but the block currently sits between the hook declarations (useState detail, syncedDetailData) and updateDetail. Moving it after isLocked means: `const [detail, setDetail] = useState(...)`, `const [detailDirty...]`, `const [syncedDetailData...]`, then updateDetail, saveDetailHandler, items queries, ..., isLocked, then `const {load: loadDetailDraft,...} = useFormDraft(...)`, then the sync block.

That's cleaner: hook uses isLocked in enabled. And the save effect can be right there too.

Order: useFormDraft hook must come before the sync block that calls loadDetailDraft. Yes.

Let me do that: 
1. Insert the draft hook + sync block after isLocked (line 172), and delete the original sync block at 132-136.

Wait, but the original sync block is at 132-136, and `updateDetail` at 138. If I remove 132-136, then lines shift. Let me do two edits:
- Edit A: replace the original sync block with nothing (or a comment).
- Edit B: insert hook + sync block after isLocked.

Edit A: replace
```
  // Sinkronkan detail saat data dari server berubah, tanpa setState di dalam effect
  if (detailData !== syncedDetailData) {
    setSyncedDetailData(detailData);
    setDetail(detailData ?? DEFAULT_DETAIL);
  }

```
with `` (empty). But then there's a blank line. I'll replace with nothing.

Edit B: after `const isLocked = hasInvoice;` insert:
```
  // Draft lokal untuk pengaturan ongkir/difficulty (anti-putus koneksi).
  const { load: loadDetailDraft, save: saveDetailDraft, clear: clearDetailDraft, savedAt: detailSavedAt, restored: detailRestored } =
    useFormDraft<DetailSettingsDraft>(`neraca-detail:${neracaId}`, { enabled: !isLocked });

  // Sinkronkan detail dari server + pulihkan draft, tanpa setState di dalam effect
  if (detailData !== syncedDetailData) {
    setSyncedDetailData(detailData);
    const d = !isLocked ? loadDetailDraft() : null;
    if (d) {
      setDetail({ ...(detailData ?? DEFAULT_DETAIL), ...d });
      setDetailDirty(true);
    } else {
      setDetail(detailData ?? DEFAULT_DETAIL);
    }
  }

  // Simpan draft otomatis saat pengaturan diubah (belum disimpan).
  useEffect(() => {
    if (!detailDirty || isLocked) return;
    const d: DetailSettingsDraft = {};
    DETAIL_EDIT_KEYS.forEach(k => {
      const v = detail[k];
      d[k] = typeof v === 'number' ? v : 0;
    });
    saveDetailDraft(d);
  }, [detail, detailDirty, isLocked, saveDetailDraft]);
```

Wait — `detail[k]` where k: keyof NeracaDetailType → type number|string|undefined. `typeof v === 'number' ? v : 0`. Good.

Hmm, but `DETAIL_EDIT_KEYS.forEach` — detail[k] for string keys (if any) handled.

Also the restore indicator: `detailRestored` and `detailSavedAt`. Render DraftIndicator near the Save button in the left panel: after the "Save settings" Button, or above it. I'll place it right above the Save button div. Actually the left column: I'll insert DraftIndicator before the Save button (line 441-444).

Now `savedAt`/`restored` names conflict with other drafts (itemSavedAt etc.) — distinct names, fine.

Now careful: `useFormDraft` hook placed after isLocked — but isLocked is declared at line ~171. That's after the `useModal` states and after useForm? No, useForm is at 257 (later). Hooks can be declared in any order as long as unconditional. Fine.

But wait: putting a `useEffect` at line ~172 — is it before other hooks? Order of hooks must be consistent across renders, which it is (all unconditional). Fine.

#### clear on save
`saveDetail.mutate(payload, { onSuccess: () => setDetailDirty(false) });` → add `clearDetailDraft();`:
```ts
saveDetail.mutate(payload, { onSuccess: () => { setDetailDirty(false); clearDetailDraft(); } });
```

Now, an issue: `clearDetailDraft` is declared via the hook which I'm placing after isLocked (line ~172), but `saveDetailHandler` is defined at line 143-153, BEFORE the hook declaration. Referencing `clearDetailDraft` inside `saveDetailHandler` is fine at runtime because saveDetailHandler is only invoked later (after render completes). But TS/ESLint: `const clearDetailDraft` used before declaration in a closure — allowed (block-scoped but used in a function that runs later). TS won't error since it's a closure reference (no TDZ error at compile time; TS allows referencing a `const` declared later inside a function body). Yes, TS allows this (it's a "used before declaration" only flagged for direct use, not inside function bodies... actually TS does NOT flag closure capture). Correct.

Hmm, wait, actually eslint `no-use-before-define` would flag, but not enabled. OK.

To be safe and clean, maybe declare the detail draft hook BEFORE saveDetailHandler? But it needs isLocked. isLocked is computed late. 

Alternative: avoid needing isLocked in the hook's enabled by using `enabled: true` and guarding in the effect. Then I can declare the hook early (line 131) and keep the sync block in place. Then no need to move things.

Let me reconsider: Is `enabled: false` when locked actually important? `enabled` gates both save and load? Let me check useFormDraft: `enabled` gates save (probably) — need to verify. From summary: "`options.enabled` also gates on `!modal.data`". Let me check the hook code to see exactly what enabled affects.

I recall the summary: hook signature `useFormDraft<T>(key, options?: { enabled?: boolean })`. Let me read the hook file to be precise.

Let me read it.

Sekarang saya implementasikan. Mulai dari NeracaDetail.tsx.

Now add interfaces + DETAIL_EDIT_KEYS after DELIVERY_TIMES (which is now shifted by +2). Let me target the unique block:

```
const DELIVERY_TIMES = [
  '1-2 Minggu', '2-3 Minggu', '3-4 Minggu', '4-5 Minggu', '5-6 Minggu',
  '6-7 Minggu', '7-8 Minggu', '8-9 Minggu', '9-10 Minggu', '10-11 Minggu',
  '11-12 Minggu', '12-13 Minggu', '13-14 Minggu', '14-15 Minggu', '15-16 Minggu', '16-17 Minggu',
];

function fmt(n: number) {
```
Insert between `];` and `function fmt`.

Now add the detail draft hook + modify sync block. Target:
```
  const [detail, setDetail] = useState<Partial<NeracaDetailType>>(detailData ?? DEFAULT_DETAIL);
  const [detailDirty, setDetailDirty] = useState(false);
  const [syncedDetailData, setSyncedDetailData] = useState(detailData);

  // Sinkronkan detail saat data dari server berubah, tanpa setState di dalam effect
  if (detailData !== syncedDetailData) {
    setSyncedDetailData(detailData);
    setDetail(detailData ?? DEFAULT_DETAIL);
  }
```
Replace with hook + overlay.

Note: `neracaId` — is it defined? Let me check: `const { inquiryId, neracaId } = useParams();` presumably near top of component. The hook uses neracaId. It's used already at line 126 useNeracaDetail(neracaId!). So neracaId exists before.

Let me write.

Now edit saveDetailHandler to clear draft:
```
  const saveDetailHandler = () => {
    const payload: Partial<NeracaDetailType> = {...};
    if (!payload.id) { payload.id = generateId('DET'); }
    saveDetail.mutate(payload, { onSuccess: () => setDetailDirty(false) });
  };
```
→ onSuccess: () => { setDetailDirty(false); clearDetailDraft(); }

Now add the save effect for detail after `const isLocked = hasInvoice;`. Let me look at current lines around there (shifted). The text:
```
  const hasInvoice = myInvoices.length > 0;
  const isLocked = hasInvoice;
```
Insert effect after.

Now the vendor discount state area (originally lines 178-192, now shifted ~+? ). Let me target the unique snippet:
```
  const [vdFormType, setVdFormType] = useState<'pct' | 'cash'>('pct');
  const [dpFormType, setDpFormType] = useState<'pct' | 'cash'>('pct');
  const saveVd = useSaveVendorDiscount();
  const deleteVd = useDeleteVendorDiscount();
```
Insert the vd draft hook + restore block + save effect after `const [dpFormType...]`. But the save effect needs vendorDiscountModalId, vdForm, vdFormType, dpFormType. All available. And loadVdDraft used in restore block.

Actually the restore block needs to run after state declarations (vdForm, vdFormType, dpFormType, vendorDiscountModalId all declared above). Good.

Let me insert after `const [dpFormType, setDpFormType] = useState<'pct' | 'cash'>('pct');`:

```ts
  // Draft lokal modal Diskon Vendor (anti-putus koneksi), per vendor per neraca.
  const vdDraftKey = vendorDiscountModalId ? `neraca-vd:${neracaId}:${vendorDiscountModalId}` : null;
  const { load: loadVdDraft, save: saveVdDraft, clear: clearVdDraft, savedAt: vdSavedAt, restored: vdRestored } =
    useFormDraft<VendorDiscountDraft>(vdDraftKey, { enabled: !!vendorDiscountModalId });

  // Pulihkan draft saat modal diskon dibuka, tanpa setState di dalam effect
  const [prevVdModalId, setPrevVdModalId] = useState<string | null>(null);
  if (prevVdModalId !== vendorDiscountModalId) {
    setPrevVdModalId(vendorDiscountModalId);
    if (vendorDiscountModalId) {
      const d = loadVdDraft();
      if (d) {
        setVdForm({ pct: d.pct, cash: d.cash, dpPct: d.dpPct, dpCash: d.dpCash, ppnPct: d.ppnPct });
        setVdFormType(d.vdFormType);
        setDpFormType(d.dpFormType);
      }
    }
  }

  // Simpan draft otomatis setiap isian diskon berubah.
  useEffect(() => {
    if (!vendorDiscountModalId) return;
    saveVdDraft({ ...vdForm, vdFormType, dpFormType });
  }, [vendorDiscountModalId, vdForm, vdFormType, dpFormType, saveVdDraft]);
```

Wait — there's a problem: `vdDraftKey` is computed from vendorDiscountModalId. When the modal closes (id → null), key becomes null → useFormDraft's `save` is disabled (enabled false because key null). The save effect returns early (id null). Good.

But when the modal opens, the restore block loads the draft for the new key. But `loadVdDraft` is bound to the current `key` — since `vdDraftKey` recomputed on this render (id set), `load` callback (useCallback dep [key]) is the NEW key's load? useCallback returns a new function when key changes; during this render, `key` is already the new value (vendorDiscountModalId set in the same render pass by handleOpenVdModal). Yes — handleOpenVdModal calls setVdForm + setVendorDiscountModalId, so the re-render has the new id → vdDraftKey new → load bound to new key. The restore block then loads the correct key. 

Now, order concern: the restore block runs after the render where prevVdModalId != id. It sets vdForm to draft. Then the save effect fires (id non-null, vdForm changed) → saves same values. Fine.

Edge: On the render where modal opens WITHOUT draft, restore block does nothing (d null). Good.

Now insert. Note `useState` import already there.

Also need to place before the JSX uses.

Let me apply.

Now handleSaveVd: add clearVdDraft() before setVendorDiscountModalId(null).

Current:
```
    await saveVd.mutateAsync(payload);
    setVendorDiscountModalId(null);
```
→
```
    await saveVd.mutateAsync(payload);
    clearVdDraft();
    setVendorDiscountModalId(null);
```

Now the item form hook. Find:
```
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm<NeracaItem>();

  const openCreate = () => {
    reset({});
    setEditingItemId(null);
    setIsModalOpen(true);
  };
```
Replace with adding `watch` + draft hook + save effect + restore.

Now clear item draft on submit success:
`saveItem.mutate(payload, { onSuccess: () => setIsModalOpen(false) });` →
`saveItem.mutate(payload, { onSuccess: () => { setIsModalOpen(false); if (!editingItemId) clearItemDraft(); } });`

Now add the DraftIndicator in the JSX:
1. Detail panel: before the Save button (line ~441 originally, "Save settings").
2. Vendor discount modal: at top of the returned `<div className="space-y-6">`.
3. Item modal: after `<form onSubmit={handleSubmit(onSubmitItem)} className="space-y-4">`.

Let me do the item modal first.

Now the vendor discount modal indicator. The returned div is:
```
          return (
            <div className="space-y-6">
              <div className="bg-white border border-gray-100 rounded-lg shadow-sm overflow-hidden">
```
This `<div className="space-y-6">` may appear elsewhere. Let me include more context: `return (\n            <div className="space-y-6">\n              <div className="bg-white border border-gray-100 rounded-lg shadow-sm overflow-hidden">`.

Let me check uniqueness by the combination. I'll use that.

Now the detail panel indicator. The Save button block:
```
            {/* Save settings */}
            <Button onClick={saveDetailHandler} loading={saveDetail.isPending} disabled={isLocked || !detailDirty} className="w-full" variant={detailDirty ? 'primary' : 'secondary'}>
              <Save className="w-4 h-4" /> Simpan Pengaturan
            </Button>
```
Insert DraftIndicator before the Button. Only show when not locked. Use `{!isLocked && <DraftIndicator ... />}`.

Now NeracaDetail.tsx is done. Note `detailSavedAt` is used; if unused variable warnings... it's used in the JSX. Good.

Wait — I placed `{!isLocked && ...}` — but the detail panel's inputs are disabled when locked, and we don't restore when locked. Good.

Now Customers.tsx margin tab draft.

Add:
- interface? `type MarginEditsDraft = Record<string, string>;` Could inline.
- hook: `const { load: loadMarginDraft, save: saveMarginDraft, clear: clearMarginDraft, savedAt: marginSavedAt, restored: marginRestored } = useFormDraft<Record<string, string>>('customer-margin-edits', { enabled: activeTab === 'margin' });`

But `enabled` gates save only; load/clear work regardless. I'll set `{ enabled: activeTab === 'margin' }`.

- restore when switching to margin tab: render-time with prevActiveTab.
```ts
  const [prevActiveTab, setPrevActiveTab] = useState(activeTab);
  if (prevActiveTab !== activeTab) {
    setPrevActiveTab(activeTab);
    if (activeTab === 'margin') {
      const d = loadMarginDraft();
      if (d) setMarginEdits(d);
    }
  }
```
- save effect:
```ts
  useEffect(() => {
    if (activeTab !== 'margin') return;
    if (Object.keys(marginEdits).length === 0) return;
    saveMarginDraft(marginEdits);
  }, [activeTab, marginEdits, saveMarginDraft]);
```
- clear on success in handleSaveMargins: after `setMarginEdits({});` add `clearMarginDraft();`.
- DraftIndicator in the margin panel: inside the header div (line 498-503) or above the table. I'll add it right after the header flex div, before `<div className="overflow-x-auto">`. Actually better inside the header area so it's visible. Let me add a line above the header div:

```
            <>
              {activeTab === 'margin' && <DraftIndicator ... />}
```
Hmm the fragment starts at 497 `<>`. Let me insert after `<div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-gray-100">...</div>` and before `<div className="overflow-x-auto">`. That places the indicator between header and table — requires a wrapper with padding. I'll put it inside the header div, above the <p>? The header div is `flex items-center justify-between` — adding an element there changes layout. 

Simplest: place it right after the closing `</div>` of the header, wrapped in a `px-4 sm:px-5 py-2` container. Or just render DraftIndicator directly (it has its own styling). Let me check DraftIndicator's render to match layout.

Let me read DraftIndicator.tsx.

Sekarang Customers.tsx — draft untuk tab Pengaturan Margin.

Now clear in handleSaveMargins after `setMarginEdits({});`.

Now add DraftIndicator to the margin panel. The header div is:
```
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-gray-100">
                <p className="text-sm text-gray-500">Atur margin (%) tiap customer. Nilai ini dipakai pada resume Detail Neraca.</p>
                <Button size="sm" onClick={handleSaveMargins} loading={isSavingMargins} disabled={!hasMarginChanges}>
                  <Save className="w-3.5 h-3.5" /> Simpan Margin
                </Button>
              </div>
```
Insert the indicator row right after this div, before `<div className="overflow-x-auto">`.

Use conditional wrapper.

Now run build + lint + tests.

Potential issues:
1. NeracaDetail: `watch` destructured but `watch` used in effect — the oxlint incompatible-library comment added. Good.
2. In NeracaDetail, `savedAt: detailSavedAt` etc. all used.
3. Customers: `marginSavedAt`, `marginRestored`, `clearMarginDraft`, `loadMarginDraft`, `saveMarginDraft` all used. `prevActiveTab` used.
4. TS: In NeracaDetail, `DETAIL_EDIT_KEYS` cast `as (keyof NeracaDetailType)[]` — `string[]` to keyof[]: TS may complain "Conversion of type 'string[]' to type '(keyof NeracaDetail)[]' may be a mistake". Hmm. `string` is not assignable to `keyof NeracaDetailType` and vice versa? `keyof NeracaDetailType` = union of string literals, which IS a subtype of string. For `as` casts, TS allows if either type is assignable to the other. `(keyof NeracaDetailType)[]` is assignable to `string[]` → yes! So the cast is allowed (since the target is a subtype of the source). Good.

5. `detail[k]` where detail: Partial<NeracaDetailType> and k: keyof NeracaDetailType → type `string | number | undefined`. `typeof v === 'number' ? v : 0` → number. `d[k] = number` where d: Partial<Record<keyof NeracaDetailType, number>> → OK.

6. `setDetail({ ...(detailData ?? DEFAULT_DETAIL), ...d })` — d: Partial<Record<keyof NeracaDetailType, number>>, spreading → props number|undefined; combined with NeracaDetail (all defined). Result: all props present, values number. Assignable to Partial<NeracaDetailType>? Yes (number for number fields). Good.

Wait — `d` is `Partial<Record<K, number>>` so spreading could introduce `undefined` for props? No: spread of an object with optional props → the resulting type has those props as `number | undefined`? TypeScript's spread of optional properties: if the source property is optional, the result property type becomes `T | undefined`? Actually TS models object spread: for optional props in source, the result retains optionality only if the target prop is also optional... The result of `{ ...A, ...B }` where B has optional prop p: number → result p: number (TS uses the non-undefined type when B is spread? No...). Hmm.

Actually TS: spread types combine; `{...{a: 1}, ...{b?: number}}` → `{a: number, b?: number}`. Optional-ness preserved. So `{...(detailData ?? DEFAULT_DETAIL), ...d}` where d has all-optional props → result props optional? But detailData/DEFAULT_DETAIL provide all props as required number. Combined: props are required (from first) but d could override with undefined? TS: if second has optional prop, the merged prop becomes `number` still (since first is required non-undefined) — actually TS computes `undefined` possibility: the merged type for a prop present in both: `A[p] | B[p]` if B[p] includes undefined → `number | undefined`. Hmm, that could make it not assignable to Partial<NeracaDetailType> (which allows undefined anyway since Partial adds undefined). Partial<NeracaDetailType> props are `number | undefined`. So `number | undefined` assignable. Fine!

And for props only in d (all keys of NeracaDetailType, so all present in detailData too). Fine.

7. `useFormDraft<DetailSettingsDraft>` — T is an object. Fine.

8. In NeracaDetail, I need to confirm `neracaId` is in scope where I declared the hook (line 168). Yes (used at 161).

9. The `useEffect` at line 220 (detail save) is placed after other hooks including useMemo? Order is consistent. Fine.

10. In NeracaDetail vendor modal: I used `{ enabled: !!vendorDiscountModalId }` and key null when closed. Good.

11. Potential lint: unused `detailRestored`? used. 

12. DraftIndicator import used in NeracaDetail 3x. Good.

Let me run build.

Also one concern in NeracaDetail: the restore block for detail calls `loadDetailDraft()` inside the `if (detailData !== syncedDetailData)` block. But `loadDetailDraft` is defined via hook at line 168 — before line 172. Good.

Another concern: `detailSavedAt`/`detailRestored` — the hook returns these; declared before use in JSX. Good.

Let me also double-check: in NeracaDetail, is `useEffect` now imported and used? Yes.

Run build/lint/test.

Perlu perbaiki tipe. Ubah `DetailSettingsDraft` agar hanya memuat kunci numerik.

Build sukses. Jalankan lint & test.

Semua lolos. Satu perbaikan: draft "Tambah Item" sebaiknya di-scope per neraca agar tidak bocor antar neraca.

Similarly, should the Inquiries 'inquiry-new', 'customer-new', 'pic-new', 'vendor-new', 'pic-vendor-new' be scoped? Those are single-form pages — no cross-context. Fine.

Now rebuild to confirm, then done. Let me run build quickly.

Selesai. Keempat form sudah ditambahkan autosave draft lokal, dan semua verifikasi lulus.

## Yang ditambahkan

**[NeracaDetail.tsx](file:///d:/appsheetMPA/src/pages/NeracaDetail.tsx)**
- **Modal Tambah/Edit Item** — draft key `neraca-item-new:{neracaId}` (hanya mode buat baru, per-neraca agar tidak bocor antar neraca). Field teks + qty/harga beli/berat ikut tersimpan.
- **Panel Ongkir & Difficulty** — draft key `neraca-detail:{neracaId}`. Draft ditumpuk di atas data server saat memuat neraca (jadi tidak tertimpa saat data server datang), auto-save saat ada perubahan belum disimpan (`detailDirty`), dan dihapus setelah "Simpan Pengaturan". Dinonaktifkan otomatis saat neraca terkunci.
- **Modal Atur Diskon Vendor** — draft key `neraca-vd:{neracaId}:{vendorId}` (per vendor per neraca), mencakup diskon %, tunai, DP, PPN, dan tipe (persen/tunai).

**[Customers.tsx](file:///d:/appsheetMPA/src/pages/Customers.tsx)**
- **Tab Pengaturan Margin** — draft key `customer-margin-edits`. Dipulihkan saat berpindah ke tab Margin, auto-save saat nilai diubah, dihapus setelah "Simpan Margin".

## Pola yang dipakai
Konsisten dengan form sebelumnya: restore saat form dibuka, auto-save debounce 600ms, `DraftIndicator` (dengan tombol "Hapus draft"), serta `clear()` setelah simpan berhasil. Untuk panel Ongkir/Difficulty, restore-nya sengaja digabung ke blok sinkronisasi server agar draft tidak hilang saat data dari server tiba.

## Verifikasi
- `npm run build` — sukses
- `npm run lint` — 0 warning / 0 error
- `npm run test` — 72 test lulus

Dengan ini seluruh form yang Anda pilih sudah ber-draft. Yang tidak dibuat (sesuai penilaian sebelumnya): modal Neraca (1 field), modal Duplikat (1 dropdown), dan modal Margin 1-angka di Detail Neraca.

---

**User**

jalankan localhost. kemudian lakukan tes code menyeluruh

**Assistant**

Jalankan dev server dulu, lalu lakukan pemeriksaan menyeluruh.

Start dev server. Use non-blocking.

Note: max terminals 5, 0 created. Start with `npm run dev`.

Vite dev server default port 5173.

Let me start it non-blocking with a wait to catch errors.

Dev server jalan di http://localhost:5173/. Sekarang verifikasi server merespons dan jalankan pemeriksaan menyeluruh.

Server merespons 200. Sekarang type-check penuh, lint, dan test.

The user's last message asked to run localhost and do comprehensive code testing. According to the summary, this was already done and all tests passed. Let me verify the dev server is still running and re-run tests to confirm, then report.

Let me first check the dev server status and run the tests. Let me check the command status of the dev server.

Actually, since context was lost, let me verify the current state. Let me check if the dev server is still running and re-run the comprehensive checks.

Let me do a quick verification of the state.

Dev server masih aktif. Saya jalankan ulang verifikasi menyeluruh untuk memastikan kondisi terkini.

Semua pemeriksaan lulus. Berikut hasilnya:

**Dev server (localhost)**
- Berjalan di **http://localhost:5173/** (VITE v8.2.1, ready in 1212 ms), command_id `wmwzyoaewu`.
- Verifikasi HTTP: `STATUS 200`, `<div id="root">` ada, `main.tsx` ter-load.

**Tes kode menyeluruh**

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| TypeScript | `npx tsc -b --force` | EXIT 0 — tidak ada error tipe |
| Lint | `npm run lint` | 0 warning, 0 error (80 file, 116 rule) |
| Unit test | `npm run test` | 4 file, **72 test lulus**, EXIT 0 |

Detail test file: [documentSettings.test.ts](file:///d:/appsheetMPA/src/lib/documentSettings.test.ts) (32), [neracaUtils.test.ts](file:///d:/appsheetMPA/src/lib/neracaUtils.test.ts) (13), [utils.test.ts](file:///d:/appsheetMPA/src/lib/utils.test.ts) (19), [api.test.ts](file:///d:/appsheetMPA/src/services/api.test.ts) (8).

**Catatan (bukan error, sekadar peringatan):**
- Vite minta `__dirname` → `import.meta.dirname` di [vite.config.ts](file:///d:/appsheetMPA/vite.config.ts#L14) (fitur `configLoader: 'native'`, rencana versi Vite berikutnya). Belum mengganggu build/dari test.
- `localStorage is not available` muncul di runner Node saat test — normal, karena environment test tidak menyediakan `localStorage`; tidak memengaruhi hasil.

Kesimpulan: seluruh scope autosave draft (Invoice, Belanja Proyek & Dapur, Edit PO In/Out, Surat Jalan, Quotation, Buat Inquiry, master Customer/Vendor, Item & Diskon Vendor & Ongkir/Difficulty di Detail Neraca, dan tab Pengaturan Margin) sudah terpasang dan lolos typecheck, lint, dan 72 test. Dev server siap dibuka di http://localhost:5173/.

Mau saya sekalian perbaiki peringatan `__dirname` di vite.config.ts itu, atau biarkan saja?

---

**User**

/compact 


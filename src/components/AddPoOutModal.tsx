import { useState, useMemo } from 'react';

import Modal from '@/components/Modal';
import { Button } from '@/components/ui';
import SearchableSelect from '@/components/SearchableSelect';
import { usePoIns, useNeracaQuotations, usePurchaseOrders } from '@/hooks/useData';
import type { NeracaQuotation } from '@/types';

interface AddPoOutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onContinue: (quotation: NeracaQuotation) => void;
}

export default function AddPoOutModal({ isOpen, onClose, onContinue }: AddPoOutModalProps) {
  const { data: poIns = [] } = usePoIns();
  const { data: quotations = [] } = useNeracaQuotations();
  const { data: purchaseOrders = [] } = usePurchaseOrders();

  const [selectedPoInId, setSelectedPoInId] = useState('');

  // Jumlah PO Out yang sudah dibuat per quotation — hanya sebagai info.
  // PO In tetap bisa dipilih walau sebagian vendornya sudah dibuat PO Out,
  // supaya sisanya bisa dibuat menyusul lewat langkah yang sama.
  const poCountByQuotation = useMemo(() => {
    const map = new Map<string, number>();
    purchaseOrders.forEach(p => {
      if (!p.quotation_id) return;
      map.set(p.quotation_id, (map.get(p.quotation_id) || 0) + 1);
    });
    return map;
  }, [purchaseOrders]);

  const poInOptions = useMemo(() =>
    poIns.map(p => {
      const count = p.quotation_id ? poCountByQuotation.get(p.quotation_id) || 0 : 0;
      return {
        value: p.id,
        label: `${p.po_in_number || p.id} — ${p.customer_name}${count > 0 ? ` (${count} PO Out)` : ''}`,
      };
    }),
  [poIns, poCountByQuotation]);

  const handleContinue = () => {
    if (!selectedPoInId) return;
    const poIn = poIns.find(p => p.id === selectedPoInId);
    if (!poIn) return;

    const qt = quotations.find(q => q.id === poIn.quotation_id);
    if (!qt) {
      alert('Quotation untuk PO In ini tidak ditemukan.');
      return;
    }

    onContinue(qt);
  };

  const handleClose = () => {
    setSelectedPoInId('');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Tambah PO Out" size="md">
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Pilih PO In <span className="text-red-500">*</span></label>
          <SearchableSelect
            options={poInOptions}
            value={selectedPoInId}
            onChange={setSelectedPoInId}
            placeholder="-- Pilih PO In --"
          />
          {selectedPoInId && (
            <p className="text-xs text-gray-500 mt-2">
              Anda dapat memilih vendor mana saja yang akan dibuat PO Out pada langkah berikutnya. Vendor yang sudah dibuat PO Out tidak akan muncul lagi.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
          <Button variant="secondary" onClick={handleClose}>Batal</Button>
          <Button onClick={handleContinue} disabled={!selectedPoInId}>
            Lanjut Buat PO Out
          </Button>
        </div>
      </div>
    </Modal>
  );
}

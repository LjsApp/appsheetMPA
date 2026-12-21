import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Download, RotateCcw, Loader2, ExternalLink } from 'lucide-react';
import { PageHeader, Button } from '@/components/ui';
import DocumentWatermarkFooter from '@/components/DocumentWatermarkFooter';
import VerificationStatusBanner from '@/components/VerificationStatusPanel';
import { usePurchaseOrders, useVendors, useVendorDiscounts, useNeracaItems, useCompany, useSavePurchaseOrder, useSaveNotification, useDocumentSettings, useUsers } from '@/hooks/useData';
import { useAuthStore } from '@/store/authStore';
import { formatCurrency, formatDate, getDriveImageUrl, formatDeliveryTime, generateId } from '@/lib/utils';
import { buildWhatsAppQrUrl, getDocVerificationSummary, resetVerificationOnRequest, resolveSigner } from '@/lib/documentSettings';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'pagi';
  if (hour >= 12 && hour < 18) return 'siang';
  return 'malam';
}


export default function PODetail() {
  const { poId } = useParams<{ poId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore(state => state.user);

  const { data: purchaseOrders = [], isLoading: isLoadingPo, refetch } = usePurchaseOrders();
  const { data: vendors = [] } = useVendors();
  const { data: company, isLoading: isLoadingCompany } = useCompany();
  const { data: users = [], isLoading: isLoadingUsers } = useUsers();
  const { settings: docSettings, isLoading: isLoadingDocSettings } = useDocumentSettings();
  const savePO = useSavePurchaseOrder();
  const saveNotification = useSaveNotification();

  const [isRequestingVerif, setIsRequestingVerif] = useState(false);

  const po = purchaseOrders.find(p => p.id === poId);
  const vendor = vendors.find(v => v.id === po?.vendor_id);

  const drivePdfUrl = useMemo(() => {
    if (!po) return null;
    if (po.pdf_url) return po.pdf_url;
    if (po.dokumen) {
      if (typeof po.dokumen === 'string' && po.dokumen.startsWith('http')) return po.dokumen;
      try {
        const parsed = JSON.parse(po.dokumen);
        if (Array.isArray(parsed)) {
          const found = parsed.find((d: any) => (d.name && d.name.startsWith('PT MPA_')) || (d.url && (d.url.includes('drive.google.com') || d.url.includes('googleusercontent'))));
          if (found?.url) return found.url;
          if (parsed[0]?.url) return parsed[0].url;
        }
      } catch {
        // Not JSON
      }
    }
    return null;
  }, [po]);

  const { data: items = [], isLoading: isLoadingItems } = useNeracaItems(po?.neraca_id || '');
  const { data: vds = [], isLoading: isLoadingVds } = useVendorDiscounts(po?.neraca_id || '');

  const handleRequestVerification = async () => {
    if (!po) return;
    if (!window.confirm(`Minta verifikasi untuk PO: ${po.po_number}?`)) return;
    setIsRequestingVerif(true);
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
            message: `${user?.name || 'Staff'} meminta verifikasi PO Out: ${po.po_number}`,
            is_read: false,
            created_date: new Date().toISOString()
          });
        } catch { /* ignore */ }
      }
      refetch();
    } catch {
      alert('Gagal mengubah status verifikasi');
    } finally {
      setIsRequestingVerif(false);
    }
  };

  useEffect(() => {
    if (!isLoadingPo && !isLoadingCompany && !isLoadingItems && !isLoadingVds && !isLoadingUsers && !isLoadingDocSettings && po) {
      const timer = setTimeout(() => {
        window.dispatchEvent(new CustomEvent('pdf-print-ready', { detail: { id: poId, type: 'po_out' } }));
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [isLoadingPo, isLoadingCompany, isLoadingItems, isLoadingVds, isLoadingUsers, isLoadingDocSettings, po, poId]);

  if (isLoadingPo || isLoadingCompany || isLoadingItems || isLoadingVds || isLoadingUsers || isLoadingDocSettings) {
    return <div className="flex h-[50vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div>;
  }

  if (!po) {
    return <div className="p-8 text-center text-red-600 font-medium">PO Out tidak ditemukan.</div>;
  }

  // Get vendor discount for this vendor
  const vd = vds.find(d => d.vendor_id === po.vendor_id);
  
  // Find DP PO if this is a Sisa PO
  const dpPo = po.type === 'Sisa' && po.dp_reference_id ? purchaseOrders.find(p => p.id === po.dp_reference_id) : null;

  // Get items for this vendor
  const vendorItems = items.filter(i => i.vendor_id === po.vendor_id);

  // Compute per-item total buy price
  const itemRows = vendorItems.map(item => {
    const hb = Number(item.harga_beli) || 0;
    const qty = Number(item.qty) || 1;
    const totalBeli = hb * qty;
    return { ...item, totalBeli, unitPrice: hb };
  });

  // Total before discount
  const totalBeli = itemRows.reduce((s, i) => s + i.totalBeli, 0);

  // Discount
  let totalDiscVal = 0;
  if (vd) {
    if ((vd.discount_pct || 0) > 0) totalDiscVal = totalBeli * ((vd.discount_pct || 0) / 100);
    else if ((vd.discount_cash || 0) > 0) totalDiscVal = vd.discount_cash || 0;
  }
  const totalAfterDisc = totalBeli - totalDiscVal;
  const discPct = vd?.discount_pct || 0;

  // DP info from vendor discount
  const dpPct = vd?.dp_pct || 0;
  const dpNominal = vd?.dp_nominal || 0;
  const dpLabel = dpPct > 0 ? `${dpPct}%` : dpNominal > 0 ? `Rp ${formatCurrency(dpNominal)}` : '';

  // PPN
  const ppnPct = vd?.ppn_pct || 0;
  const ppnVal = totalAfterDisc * (ppnPct / 100);
  const grandTotalWithPpn = totalAfterDisc + ppnVal;

  const companyName = company?.name || 'SourceQuo System';
  const waMessage = `Halo selamat ${getGreeting()}, izin bertanya terkait Purchase Order ${po.po_number} kepada ${vendor?.vendor_name || ''}`;
  const qrUrl = buildWhatsAppQrUrl('po_out', waMessage, docSettings, users, 150);

  // Letter date — use created_date
  const letterDate = formatDate(po.created_date);
  const subject = po.subject || '-';

  return (
    <div className="space-y-5 pb-20">
      <style>{`
      		@media print {
          @page { size: A4; margin: 0; }
          body, html, #root {
            margin: 0; padding: 0;
            background-color: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            height: auto !important;
            overflow: visible !important;
          }
          .overflow-hidden, .overflow-y-auto { overflow: visible !important; }
          .no-print { display: none !important; }
          #po-doc { background:transparent !important; box-shadow:none !important; border:none !important; border-radius:0 !important; max-width:100% !important; margin:0 !important; position:relative; z-index:1; }
          thead { display: table-header-group; }
          tfoot { display: table-footer-group; }
          tr { page-break-inside: avoid; }
          /* Fixed watermark and footer on every printed page */
          .print-wm-tl { position:fixed !important; opacity:0.35 !important; z-index:-1 !important; }
          .print-wm-br { position:fixed !important; opacity:0.35 !important; z-index:-1 !important; }
          .print-page-footer { display:flex !important; position:fixed !important; bottom:0; left:0; right:0; background:white !important; z-index:100 !important; padding:10px 40px; justify-content:space-between; align-items:center; }
        }
        /* Screen styles */
        .print-wm-tl { position:absolute; top:0; left:0; width:320px; opacity:0.15; transform:translate(-20%, -20%); z-index:-1; pointer-events:none; }
        .print-wm-br { position:absolute; bottom:0; right:0; width:360px; opacity:0.15; transform:translate(20%, 20%); z-index:-1; pointer-events:none; }
        .print-page-footer { position:absolute; bottom:0; left:0; right:0; padding:10px 40px; display:flex; justify-content:space-between; align-items:center; background:transparent; z-index:0; pointer-events:none; }
      `}</style>

      <div className="no-print">
        <PageHeader
          title={`PO Out ${po.po_number}`}
          subtitle={`${po.vendor_name}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => navigate(-1)}><RotateCcw className="w-4 h-4" /> Kembali</Button>
              {drivePdfUrl && (
                <a
                  href={drivePdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-sm font-medium hover:bg-blue-100 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" /> Buka di Drive
                </a>
              )}
              <Button variant="secondary" onClick={() => window.print()}><Download className="w-4 h-4" /> Export PDF</Button>
            </div>
          }
        />

        {/* Verification Status Banner */}
        <div className="max-w-[860px] mx-auto mb-4">
          <VerificationStatusBanner
            doc={po}
            docType="po_out"
            onRequestVerification={handleRequestVerification}
            isRequesting={isRequestingVerif}
            onOpenVerifyPage={() => navigate('/verifikasi?tab=po')}
          />
        </div>
      </div>


      {/* PO Document */}
      <div className="overflow-x-auto pb-2 print:overflow-visible">
      <div className="bg-white max-w-[860px] min-w-[760px] print:min-w-0 mx-auto text-[12pt] relative overflow-hidden z-0" id="po-doc">

        {/* Watermark & footer — absolute on screen, fixed on print */}
        <DocumentWatermarkFooter docType="po_out" />

        <table className="w-full" style={{borderCollapse:'collapse'}}>

          {/* ===== THEAD: kop surat - repeats on every printed page ===== */}
          <thead>
            <tr>
              <td style={{padding:0}}>
                <div className="px-10 pt-8 pb-4">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-4">
                      {company?.logo_url ? (
                        <div className="w-24 h-24 overflow-hidden flex items-center justify-center">
                          <img src={getDriveImageUrl(company.logo_url)} alt="Logo" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                        </div>
                      ) : (
                        <div className="w-24 h-24 border border-gray-200 rounded flex items-center justify-center text-gray-300 text-xs font-medium">Logo</div>
                      )}
                      <div>
                        <h1 className="text-blue-900 font-bold tracking-wide leading-tight text-[12pt]">{companyName}</h1>
                        {company?.address && <p className="text-gray-600 mt-0.5 text-[10pt]">{company.address}</p>}
                      </div>
                    </div>
                    <div className="text-right">
                      <span style={{display:"inline-block",background:"#1e3a5f",color:"#fff",fontWeight:"bold",fontSize:"8pt",textTransform:"uppercase",letterSpacing:"0.15em",padding:"6px 12px",borderRadius:"4px"}}>
                        PURCHASE ORDER {po.type && po.type !== 'Full' ? `(${po.type})` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          </thead>

          {/* ===== TBODY: all body content ===== */}
          <tbody>
            <tr>
              <td style={{padding:0}}>
                <div className="px-10 py-6">

                  {/* Info Block — vendor on left, PO info on right */}
                  <div className="grid grid-cols-2 gap-6 mb-5 text-[12pt] leading-snug">
                    <div className="space-y-1">
                      <div className="flex items-start">
                        <span className="text-gray-700 w-24 shrink-0">To</span>
                        <span className="text-gray-700 mr-2">:</span>
                        <span className="font-semibold text-gray-900">{vendor?.vendor_name || po.vendor_name}</span>
                      </div>
                      <div className="flex items-start">
                        <span className="text-gray-700 w-24 shrink-0">Address</span>
                        <span className="text-gray-700 mr-2">:</span>
                        <span className="text-gray-800">{vendor?.address || '-'}</span>
                      </div>
                      <div className="flex items-center">
                        <span className="text-gray-700 w-24 shrink-0">Attention</span>
                        <span className="text-gray-700 mr-2">:</span>
                        <span className="font-semibold text-gray-900">Bapak/Ibu</span>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex"><span className="text-gray-700 w-24 shrink-0">Po No</span><span className="text-gray-700 mr-2">:</span><span className="font-bold text-gray-900">{po.po_number}</span></div>
                      <div className="flex"><span className="text-gray-700 w-24 shrink-0">Date</span><span className="text-gray-700 mr-2">:</span><span className="text-gray-800">{letterDate}</span></div>
                      <div className="flex"><span className="text-gray-700 w-24 shrink-0">Subject</span><span className="text-gray-700 mr-2">:</span><span className="text-gray-800">{subject}</span></div>
                      <div className="flex"><span className="text-gray-700 w-24 shrink-0">Ref</span><span className="text-gray-700 mr-2">:</span><span className="text-gray-800">{po.ref || '-'}</span></div>
                      <div className="flex"><span className="text-gray-700 w-24 shrink-0">Ref Date</span><span className="text-gray-700 mr-2">:</span><span className="text-gray-800">{po.ref_date ? formatDate(po.ref_date) : '-'}</span></div>
                    </div>
                  </div>

                  {/* Greeting */}
                  <div className="mb-4 text-gray-800 text-[12pt]">
                    <p>Dear Sir/Madam,</p>
                    <p className="mt-1">Here we submit the PO Out for <span className="font-medium">{subject}</span> as per our agreement:</p>
                  </div>

                  {/* Items Table — from vendor discount data */}
                  <div className="mb-6 text-[12pt]">
                    <table className="w-full" style={{borderCollapse:"collapse",border:"1px solid #000"}}>
                      <thead style={{background:"#1e3a5f",color:"#fff"}}>
                        <tr>
                          <th style={{padding:"8px 12px",textAlign:"center",fontWeight:"600",border:"1px solid #000",color:"#fff",background:"#1e3a5f",width:'5%'}}>No.</th>
                          <th style={{padding:"8px 12px",textAlign:"left",fontWeight:"600",border:"1px solid #000",color:"#fff",background:"#1e3a5f",width:'42%'}}>Spesifikasi</th>
                          <th style={{padding:"8px 12px",textAlign:"left",fontWeight:"600",border:"1px solid #000",color:"#fff",background:"#1e3a5f",width:'14%'}}>Delivery</th>
                          <th style={{padding:"8px 12px",textAlign:"right",fontWeight:"600",border:"1px solid #000",color:"#fff",background:"#1e3a5f",width:'6%'}}>Qty</th>
                          <th style={{padding:"8px 12px",textAlign:"right",fontWeight:"600",border:"1px solid #000",color:"#fff",background:"#1e3a5f",width:'16%'}}>Unit Price</th>
                          <th style={{padding:"8px 12px",textAlign:"right",fontWeight:"600",border:"1px solid #000",color:"#fff",background:"#1e3a5f",width:'17%'}}>Total Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black">
                        {itemRows.length === 0 ? (
                          <tr><td colSpan={6} className="py-6 text-center text-gray-400">Tidak ada item untuk vendor ini.</td></tr>
                        ) : itemRows.map((item, idx) => (
                          <tr key={item.id} style={{background:"#fff",pageBreakInside:"avoid"}}>
                            <td style={{padding:"10px 12px",textAlign:"center",color:"#555",verticalAlign:"top",border:"1px solid #000"}}>{idx + 1}</td>
                            <td style={{padding:"10px 12px",verticalAlign:"top",textAlign:"justify",border:"1px solid #000"}}>
                              <div className="text-gray-900">{item.item_vendor}</div>
                            </td>
                            <td style={{padding:"10px 12px",color:"#555",verticalAlign:"top",border:"1px solid #000"}}>{formatDeliveryTime(item.dt_vk) || '-'}</td>
                            <td style={{padding:"10px 12px",textAlign:"right",color:"#333",verticalAlign:"top",border:"1px solid #000"}}>{item.qty}</td>
                            <td style={{padding:"10px 12px",textAlign:"right",color:"#333",verticalAlign:"top",border:"1px solid #000"}}>{formatCurrency(item.unitPrice)}</td>
                            <td style={{padding:"10px 12px",textAlign:"right",fontWeight:"600",color:"#111",verticalAlign:"top",border:"1px solid #000"}}>{formatCurrency(item.totalBeli)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tbody className="border-t border-black break-inside-avoid">
                        <tr className="border-t border-black">
                          <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">Sub Total</td>
                          <td className="py-1 px-3 text-right font-semibold text-gray-800 border-x border-black">{formatCurrency(totalBeli)}</td>
                        </tr>
                        {discPct > 0 && (
                          <tr className="border-t border-black">
                            <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">Discount ({discPct}%)</td>
                            <td style={{padding:"4px 12px",textAlign:"right",fontWeight:"600",color:"#c0392b",border:"1px solid #000"}}>-{formatCurrency(totalDiscVal)}</td>
                          </tr>
                        )}
                        {!discPct && totalDiscVal > 0 && (
                          <tr className="border-t border-black">
                            <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">Discount (Cash)</td>
                            <td style={{padding:"4px 12px",textAlign:"right",fontWeight:"600",color:"#c0392b",border:"1px solid #000"}}>-{formatCurrency(totalDiscVal)}</td>
                          </tr>
                        )}
                        
                        {po.type === 'DP' ? (
                          <>
                            {ppnPct > 0 && (
                              <tr className="border-t border-black">
                                <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">PPN ({ppnPct}%)</td>
                                <td className="py-1 px-3 text-right font-semibold text-gray-800 border-x border-black">{formatCurrency(ppnVal)}</td>
                              </tr>
                            )}
                            <tr className="border-t border-black">
                              <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">Total (Sebelum DP)</td>
                              <td className="py-1 px-3 text-right font-semibold text-gray-800 border-x border-black">{formatCurrency(grandTotalWithPpn)}</td>
                            </tr>
                            <tr className="border-t border-black">
                              <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">
                                Down Payment{dpLabel ? ` (${dpLabel})` : ''}
                              </td>
                              <td className="py-1 px-3 text-right font-semibold text-gray-800 border-x border-black">{formatCurrency(po.total_nilai)}</td>
                            </tr>
                            <tr className="border-t border-black">
                              <td colSpan={5} className="py-1.5 px-3 text-right font-bold text-gray-900 border-x border-black">
                                Grand Total
                              </td>
                              <td className="py-1.5 px-3 text-right font-bold text-gray-900 border-x border-black">{formatCurrency(po.total_nilai)}</td>
                            </tr>
                          </>
                        ) : po.type === 'Sisa' ? (
                          <>
                            {ppnPct > 0 && (
                              <tr className="border-t border-black">
                                <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">PPN ({ppnPct}%)</td>
                                <td className="py-1 px-3 text-right font-semibold text-gray-800 border-x border-black">{formatCurrency(ppnVal)}</td>
                              </tr>
                            )}
                            <tr className="border-t border-black">
                              <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">Total</td>
                              <td className="py-1 px-3 text-right font-semibold text-gray-800 border-x border-black">{formatCurrency(grandTotalWithPpn)}</td>
                            </tr>
                            {dpPo && (
                              <tr className="border-t border-black">
                                <td colSpan={5} className="py-1.5 px-3 text-right text-gray-600 border-x border-black italic">
                                  Less DP (No PO: {dpPo.po_number}, Tanggal: {formatDate(dpPo.created_date)})
                                </td>
                                <td style={{padding:"4px 12px",textAlign:"right",fontWeight:"600",color:"#c0392b",border:"1px solid #000"}}>-{formatCurrency(dpPo.total_nilai)}</td>
                              </tr>
                            )}
                            <tr className="border-t border-black">
                              <td colSpan={5} className="py-1.5 px-3 text-right font-bold text-gray-900 border-x border-black">Grand Total (Sisa)</td>
                              <td className="py-1.5 px-3 text-right font-bold text-gray-900 border-x border-black">{formatCurrency(po.total_nilai)}</td>
                            </tr>
                          </>
                        ) : (
                          <>
                            {ppnPct > 0 && (
                              <tr className="border-t border-black">
                                <td colSpan={5} className="py-1 px-3 text-right text-gray-600 border-x border-black">PPN ({ppnPct}%)</td>
                                <td className="py-1 px-3 text-right font-semibold text-gray-800 border-x border-black">{formatCurrency(ppnVal)}</td>
                              </tr>
                            )}
                            <tr className="border-t border-black">
                              <td colSpan={5} className="py-1.5 px-3 text-right font-bold text-gray-900 border-x border-black">Grand Total</td>
                              <td className="py-1.5 px-3 text-right font-bold text-gray-900 border-x border-black">{formatCurrency(grandTotalWithPpn)}</td>
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="break-inside-avoid mb-5 text-[12pt]">
                    <h3 className="font-bold text-gray-900 mb-2">Term and Condition</h3>
                    <div className="grid grid-cols-[120px_10px_1fr] gap-y-1 text-gray-800">
                      <div className="font-medium">Due Date</div><div>:</div><div>{po.due_date ? formatDate(po.due_date) : '-'}</div>
                      <div className="font-medium">Franco</div><div>:</div><div>Surabaya</div>
                      <div className="font-medium">Shipping Address</div><div>:</div><div>{company?.address || '-'}</div>
                      <div className="font-medium">Packaging</div><div>:</div><div>Package must be sure to be good, secure and safe, to prevent any damage.</div>
                    </div>
                  </div>

                  <div className="break-inside-avoid">
                    {/* Disclaimer */}
                    <div className="text-[10pt] text-gray-600 italic mb-8 leading-relaxed">
                      Dokumen ini dikeluarkan oleh sistem integrasi data <span className="font-semibold">{companyName}</span> dan dinyatakan sah dan otentik bila disertai QR Code dan tidak memerlukan tanda tangan basah. Silahkan melakukan verifikasi dengan scan QR Code.
                    </div>

                    {/* Signature & QR */}
                    {(() => {
                      const verifSummary = getDocVerificationSummary(po, 'po_out', docSettings, users);
                      const signer = resolveSigner('po_out', docSettings, users, company);
                      return (
                        <div className="flex justify-between items-end text-[12pt]">
                          <div className="flex flex-col items-center gap-1">
                            {verifSummary.isFullyVerified ? (
                              qrUrl ? (
                                <>
                                  <div className="w-28 h-28 border border-gray-200 p-1 bg-white overflow-hidden">
                                    <img src={qrUrl} alt="QR Code" className="w-full h-full object-contain" />
                                  </div>
                                  <p className="text-[10pt] text-gray-400">Scan untuk verifikasi</p>
                                </>
                              ) : (
                                <div className="w-28 h-28 border-2 border-dashed border-gray-300 flex items-center justify-center p-2 text-center text-[10px] text-gray-400">
                                  No. WA QR belum diatur
                                </div>
                              )
                            ) : (
                              <div className="w-28 h-28 border-2 border-dashed border-gray-300 flex items-center justify-center p-2 text-center text-[10px] text-gray-400">
                                Menunggu Verifikasi
                              </div>
                            )}
                          </div>

                          <div className="text-gray-800 text-center" style={{ minWidth: '200px' }}>
                            <p>Regards,</p>
                            <p className="font-semibold text-gray-900 mt-0.5">{companyName}</p>
                            <div style={{ height: '110px' }}></div>
                            <p className="font-bold text-gray-900 underline">{signer.name}</p>
                            {signer.position && <p className="text-gray-700 mt-0.5">{signer.position}</p>}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                </div>
              </td>
            </tr>
          </tbody>
          {/* TFOOT: empty spacer to prevent fixed footer from overlapping content */}
          <tfoot>
            <tr>
              <td>
                <div style={{ height: '90px' }}></div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      </div>
    </div>
  );
}

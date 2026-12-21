import type { CSSProperties } from 'react';
import { MapPin, Phone, Mail, AtSign } from 'lucide-react';
import { useDocumentSettings } from '@/hooks/useData';
import { getDefaultHeaderFooterDocConfig } from '@/lib/documentSettings';
import { getDriveImageUrl } from '@/lib/utils';
import type { HeaderFooterDocConfig, LayoutDocType } from '@/types';

interface Props {
  docType: LayoutDocType;
  configOverride?: HeaderFooterDocConfig;
  noPrint?: boolean;
  hideFooterLogo?: boolean;
  isPreview?: boolean;
}

function getFlipTransform(flipH?: boolean, flipV?: boolean): string {
  const sx = flipH ? -1 : 1;
  const sy = flipV ? -1 : 1;
  return sx === 1 && sy === 1 ? '' : `scale(${sx}, ${sy})`;
}

function combineTransform(translate: string, flipH?: boolean, flipV?: boolean): string {
  const flip = getFlipTransform(flipH, flipV);
  return flip ? `${translate} ${flip}` : translate;
}

function getTopStyle(cfg: HeaderFooterDocConfig, isPreview?: boolean): CSSProperties {
  const base: CSSProperties = {
    position: 'absolute',
    top: 0,
    width: `${cfg.top_width_px}px`,
    opacity: cfg.top_opacity,
    zIndex: -1,
    pointerEvents: 'none',
  };
  if (isPreview) base.zIndex = 0;

  if (cfg.top_position === 'top-center') {
    return { ...base, left: '50%', transform: combineTransform('translate(-50%, -20%)', cfg.top_flip_h, cfg.top_flip_v) };
  }
  if (cfg.top_position === 'top-right') {
    return { ...base, right: 0, transform: combineTransform('translate(20%, -20%)', cfg.top_flip_h, cfg.top_flip_v) };
  }
  return { ...base, left: 0, transform: combineTransform('translate(-20%, -20%)', cfg.top_flip_h, cfg.top_flip_v) };
}

function getBottomStyle(cfg: HeaderFooterDocConfig, isPreview?: boolean): CSSProperties {
  const base: CSSProperties = {
    position: 'absolute',
    bottom: 0,
    width: `${cfg.bottom_width_px}px`,
    opacity: cfg.bottom_opacity,
    zIndex: -1,
    pointerEvents: 'none',
  };
  if (isPreview) base.zIndex = 0;

  if (cfg.bottom_position === 'bottom-center') {
    return { ...base, left: '50%', transform: combineTransform('translate(-50%, 20%)', cfg.bottom_flip_h, cfg.bottom_flip_v) };
  }
  if (cfg.bottom_position === 'bottom-left') {
    return { ...base, left: 0, transform: combineTransform('translate(-20%, 20%)', cfg.bottom_flip_h, cfg.bottom_flip_v) };
  }
  return { ...base, right: 0, transform: combineTransform('translate(20%, 20%)', cfg.bottom_flip_h, cfg.bottom_flip_v) };
}

function resolveImgSrc(url?: string): string {
  if (!url) return '';
  if (url.startsWith('/') || url.startsWith('data:')) return url;
  return getDriveImageUrl(url);
}

export default function DocumentWatermarkFooter({
  docType,
  configOverride,
  noPrint = false,
  hideFooterLogo = false,
  isPreview = false,
}: Props) {
  const { settings } = useDocumentSettings();
  const cfg = configOverride || settings.headerFooter[docType] || getDefaultHeaderFooterDocConfig(docType);

  const topSrc = resolveImgSrc(cfg.top_image_url);
  const bottomSrc = resolveImgSrc(cfg.bottom_image_url);
  const footerLogoSrc = resolveImgSrc(cfg.footer_logo_url);
  const noPrintClass = noPrint ? 'no-print' : '';

  const showLogo = !hideFooterLogo && Boolean(footerLogoSrc);
  const logoPos = cfg.footer_logo_position || 'left';

  const contactBlock = cfg.footer_show_contact ? (
    <div
      className={`text-[7.5pt] text-gray-700 leading-tight flex flex-col gap-0.5 ${
        logoPos === 'right' ? 'text-left mr-auto' : 'text-right ml-auto'
      }`}
    >
      <div className={`flex items-center gap-1.5 ${logoPos === 'right' ? 'justify-start flex-row-reverse' : 'justify-end'}`}>
        <span>HO: Citra Grand City – Tropical Valley - SB06/11 - Palembang – Sumatera Selatan</span>
        <MapPin className="w-3 h-3 text-red-500 shrink-0" />
      </div>
      <div className={`flex items-center gap-1.5 ${logoPos === 'right' ? 'justify-start flex-row-reverse' : 'justify-end'}`}>
        <span>RO: Jl. Bratang Gede I No. 8 – Surabaya – Jawa Timur</span>
        <MapPin className="w-3 h-3 text-red-500 shrink-0" />
      </div>
      <div className={`flex items-center gap-1.5 ${logoPos === 'right' ? 'justify-start flex-row-reverse' : 'justify-end'}`}>
        <span>+62-823-3587-8789, +62-857-3292-9919</span>
        <Phone className="w-3 h-3 text-green-600 shrink-0" />
      </div>
      <div className={`flex items-center gap-1.5 ${logoPos === 'right' ? 'justify-start flex-row-reverse' : 'justify-end'}`}>
        <span>morganpowerindo@gmail.com</span>
        <Mail className="w-3 h-3 text-blue-500 shrink-0" />
      </div>
      <div className={`flex items-center gap-1.5 ${logoPos === 'right' ? 'justify-start flex-row-reverse' : 'justify-end'}`}>
        <span>morgan_powerindo</span>
        <AtSign className="w-3 h-3 text-pink-600 shrink-0" />
      </div>
    </div>
  ) : null;

  const footerFlip = getFlipTransform(cfg.footer_flip_h, cfg.footer_flip_v);
  const logoElement = showLogo ? (
    <img
      src={footerLogoSrc}
      alt="Footer Logo"
      referrerPolicy="no-referrer"
      style={{
        height: `${cfg.footer_logo_height_px || 28}px`,
        opacity: 0.85,
        transform: footerFlip || undefined,
      }}
      className="object-contain shrink-0"
    />
  ) : null;

  return (
    <>
      {!isPreview && (
        <style>{`
          @media print {
            .print-wm-tl { opacity: ${Math.min(1, Number((cfg.top_opacity * 2.33).toFixed(2)))} !important; }
            .print-wm-br { opacity: ${Math.min(1, Number((cfg.bottom_opacity * 2.33).toFixed(2)))} !important; }
          }
        `}</style>
      )}
      {cfg.show_top_watermark && topSrc && (
        <img
          className={`print-wm-tl ${noPrintClass}`}
          src={topSrc}
          alt=""
          referrerPolicy="no-referrer"
          style={getTopStyle(cfg, isPreview)}
        />
      )}
      {cfg.show_bottom_watermark && bottomSrc && (
        <img
          className={`print-wm-br ${noPrintClass}`}
          src={bottomSrc}
          alt=""
          referrerPolicy="no-referrer"
          style={getBottomStyle(cfg, isPreview)}
        />
      )}
      {cfg.show_footer && (
        <div
          className={`print-page-footer ${noPrintClass}`}
          style={{
            display: 'flex',
            justifyContent: logoPos === 'center' && !cfg.footer_show_contact ? 'center' : 'space-between',
            alignItems: 'center',
            gap: '12px',
            zIndex: isPreview ? 1 : undefined,
          }}
        >
          {logoPos === 'right' ? (
            <>
              {contactBlock}
              {logoElement}
            </>
          ) : logoPos === 'center' ? (
            <>
              <div className="flex-1 flex justify-start" />
              <div className="flex justify-center">{logoElement}</div>
              <div className="flex-1 flex justify-end">{contactBlock}</div>
            </>
          ) : (
            <>
              {logoElement}
              {contactBlock}
            </>
          )}
        </div>
      )}
    </>
  );
}

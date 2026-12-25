import sharp from 'sharp';
import { escapeXml, safeHexColor } from '../../utils/sanitize.js';
import { loadStoredImageBuffer } from '../../storage/storageProvider.js';
import type { SupportedLanguage } from '../providers/types.js';

export interface PosterPalette {
  bg: string;
  surface: string;
  primary: string;
  accent: string;
  ink: string;
}

export interface PosterRenderInput {
  businessName: string;
  businessContact?: string | null;
  productName: string;
  priceText: string;
  offerText: string;
  headline: string;
  subheadline: string;
  ctaText: string;
  language: SupportedLanguage;
  format: 'square' | 'story' | 'landscape';
  layoutStyle: string;
  palette: PosterPalette;
  festivalTag?: string | null;
  sourceProductImageUrl?: string | null;
  watermarked: boolean;
}

const DIMENSIONS: Record<'square' | 'story' | 'landscape', { w: number; h: number }> = {
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
  landscape: { w: 1200, h: 628 },
};

function fontForLang(lang: SupportedLanguage): string {
  if (lang === 'hi') return 'Noto Sans Devanagari, Noto Sans, sans-serif';
  if (lang === 'ur') return 'Noto Nastaliq Urdu, Noto Naskh Arabic, Noto Sans Arabic, sans-serif';
  return 'Liberation Sans, DejaVu Sans, Noto Sans, sans-serif';
}

function defaultCta(lang: SupportedLanguage, contact?: string | null): string {
  const c = contact ? ` • ${contact}` : '';
  if (lang === 'hi') return `ऑर्डर करने के लिए संपर्क करें${c}`;
  if (lang === 'ur') return `آرڈر کے لیے رابطہ کریں${c}`;
  return `Order Now${c}`;
}

function wrapText(text: string, maxChars: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function buildFallbackProductArtSvg(x: number, y: number, w: number, h: number, palette: PosterPalette, label: string, font: string): string {
  const initial = escapeXml((label.trim().charAt(0) || 'D').toUpperCase());
  const cx = x + w / 2;
  const cy = y + h / 2;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="${palette.surface}" stroke="${palette.primary}" stroke-opacity="0.18" stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="${Math.min(w, h) * 0.28}" fill="${palette.primary}" fill-opacity="0.11"/>
      <circle cx="${cx}" cy="${cy}" r="${Math.min(w, h) * 0.19}" fill="${palette.primary}" fill-opacity="0.16"/>
      <text x="${cx}" y="${cy + 34}" text-anchor="middle" font-family="${font}" font-size="${Math.round(Math.min(w, h) * 0.24)}" font-weight="700" fill="${palette.primary}">${initial}</text>
    </g>
  `;
}

function buildFestiveOrnament(w: number, h: number, primary: string, accent: string, festivalTag?: string | null): string {
  if (!festivalTag) return '';
  return `
    <g opacity="0.22">
      <circle cx="96" cy="96" r="46" fill="none" stroke="${primary}" stroke-width="2"/>
      <circle cx="96" cy="96" r="30" fill="${accent}" fill-opacity="0.35"/>
      <circle cx="${w - 96}" cy="96" r="46" fill="none" stroke="${primary}" stroke-width="2"/>
      <circle cx="${w - 96}" cy="96" r="30" fill="${accent}" fill-opacity="0.35"/>
      <line x1="150" y1="96" x2="${w - 150}" y2="96" stroke="${primary}" stroke-width="1.5" stroke-dasharray="8 8"/>
      <rect x="44" y="44" width="${w - 88}" height="${h - 88}" rx="24" fill="none" stroke="${primary}" stroke-width="2" stroke-opacity="0.5"/>
    </g>
  `;
}

function contrastInkFor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.52 ? '#171B19' : '#FFFFFF';
}

export async function renderPosterPng(input: PosterRenderInput): Promise<Buffer> {
  const { w, h } = DIMENSIONS[input.format];
  const palette: PosterPalette = {
    bg: safeHexColor(input.palette.bg, '#FAF8F4'),
    surface: safeHexColor(input.palette.surface, '#FFFFFF'),
    primary: safeHexColor(input.palette.primary, '#0F6A51'),
    accent: safeHexColor(input.palette.accent, '#C85A17'),
    ink: safeHexColor(input.palette.ink, '#171B19'),
  };
  const ctaTextColor = contrastInkFor(palette.primary);
  const accentTextColor = contrastInkFor(palette.accent);
  const font = fontForLang(input.language);
  const isRtl = input.language === 'ur';
  const dirAttr = isRtl ? 'direction="rtl"' : '';
  const safeBiz = escapeXml(input.businessName.slice(0, 48));
  const safeProduct = escapeXml(input.productName.slice(0, 60));
  const safeHeadline = input.headline.trim() || input.productName;
  const headlineLines = wrapText(safeHeadline, input.format === 'landscape' ? 24 : 26, 2);
  const safeSub = input.subheadline.trim() ? wrapText(input.subheadline, 44, 2) : [];
  const safePrice = escapeXml(input.priceText.slice(0, 24));
  const safeOffer = input.offerText.trim() ? escapeXml(input.offerText.trim().slice(0, 32)) : '';
  const safeCta = escapeXml((input.ctaText.trim() || defaultCta(input.language, input.businessContact)).slice(0, 64));

  // Layout coordinates for the embedded product photo frame
  const isLandscape = input.format === 'landscape';
  let imgBox = { x: 110, y: headlineLines.length > 1 ? 268 : 244, w: 860, h: headlineLines.length > 1 ? 454 : 478 };
  if (input.format === 'story') {
    imgBox = { x: 96, y: 400, w: 888, h: 760 };
  } else if (isLandscape) {
    imgBox = { x: 64, y: 84, w: 460, h: 460 };
  }

  // Load real uploaded product image safely (if provided)
  const rawImg = await loadStoredImageBuffer(input.sourceProductImageUrl);
  let productOverlay: sharp.OverlayOptions | null = null;
  if (rawImg) {
    const mask = Buffer.from(
      `<svg width="${imgBox.w}" height="${imgBox.h}"><rect width="${imgBox.w}" height="${imgBox.h}" rx="28" fill="#fff"/></svg>`,
    );
    const resized = await sharp(rawImg)
      .resize(imgBox.w, imgBox.h, { fit: 'cover', position: 'center' })
      .composite([{ input: mask, blend: 'dest-in' }])
      .png()
      .toBuffer();
    productOverlay = { input: resized, left: imgBox.x, top: imgBox.y };
  }

  const decorativeBackdrop = (() => {
    switch (input.layoutStyle) {
      case 'dark_tech':
        return `
          <rect x="0" y="0" width="${w}" height="${h}" fill="${palette.bg}"/>
          <circle cx="${w * 0.9}" cy="${h * 0.14}" r="260" fill="${palette.primary}" fill-opacity="0.12"/>
          <circle cx="${w * 0.1}" cy="${h * 0.9}" r="240" fill="${palette.accent}" fill-opacity="0.10"/>
          <rect x="36" y="36" width="${w - 72}" height="${h - 72}" rx="24" fill="none" stroke="${palette.primary}" stroke-opacity="0.24" stroke-width="1.5"/>
        `;
      case 'festive_frame':
        return `
          <rect x="0" y="0" width="${w}" height="${h}" fill="${palette.bg}"/>
          ${buildFestiveOrnament(w, h, palette.primary, palette.accent, input.festivalTag || 'festival')}
        `;
      case 'soft_arch':
        return `
          <rect x="0" y="0" width="${w}" height="${h}" fill="${palette.bg}"/>
          <rect x="0" y="0" width="${w}" height="${Math.round(h * 0.16)}" fill="${palette.primary}" fill-opacity="0.09"/>
          <rect x="36" y="36" width="${w - 72}" height="${h - 72}" rx="36" fill="none" stroke="${palette.primary}" stroke-opacity="0.22" stroke-width="2"/>
        `;
      default:
        return `
          <rect x="0" y="0" width="${w}" height="${h}" fill="${palette.bg}"/>
          <rect x="0" y="0" width="${w}" height="14" fill="${palette.primary}"/>
          <circle cx="${w - 90}" cy="${h - 90}" r="220" fill="${palette.primary}" fill-opacity="0.06"/>
          <circle cx="80" cy="140" r="140" fill="${palette.accent}" fill-opacity="0.06"/>
        `;
    }
  })();

  const watermarkSvg = input.watermarked
    ? `<g transform="translate(${w - 246}, ${h - 54})">
         <rect width="210" height="34" rx="17" fill="${palette.ink}" fill-opacity="0.72"/>
         <text x="105" y="22" text-anchor="middle" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="14" font-weight="600" fill="#FFFFFF">Made with DukaanAI</text>
       </g>`
    : '';

  let contentSvg = '';
  if (isLandscape) {
    // Use centered column positioning for RTL Urdu so librsvg/Pango never clips beyond canvas bounds
    const tx = 580;
    const tw = 556;
    const colCenter = tx + tw / 2;
    const anchor = isRtl ? 'middle' : 'start';
    const textX = isRtl ? colCenter : tx;
    const btnX = isRtl ? colCenter - 210 : tx;
    const pillX = isRtl ? colCenter - 120 : tx;
    contentSvg = `
      ${productOverlay ? `<rect x="${imgBox.x - 4}" y="${imgBox.y - 4}" width="${imgBox.w + 8}" height="${imgBox.h + 8}" rx="32" fill="none" stroke="${palette.primary}" stroke-opacity="0.25" stroke-width="2"/>` : buildFallbackProductArtSvg(imgBox.x, imgBox.y, imgBox.w, imgBox.h, palette, input.productName, font)}
      <text x="${textX}" y="128" text-anchor="${anchor}" ${dirAttr} font-family="${font}" font-size="${isRtl ? 28 : 24}" font-weight="700" fill="${palette.primary}">${safeBiz}</text>
      ${safeOffer ? `
        <rect x="${pillX}" y="152" width="240" height="46" rx="23" fill="${palette.accent}"/>
        <text x="${pillX + 120}" y="182" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="21" font-weight="700" fill="${accentTextColor}">${safeOffer}</text>
      ` : ''}
      ${headlineLines.map((line, i) => `<text x="${textX}" y="${(safeOffer ? 264 : 220) + i * 62}" text-anchor="${anchor}" ${dirAttr} font-family="${font}" font-size="${isRtl ? 42 : 46}" font-weight="700" fill="${palette.ink}">${escapeXml(line)}</text>`).join('')}
      <text x="${textX}" y="${safeOffer ? 378 : 340}" text-anchor="${anchor}" ${dirAttr} font-family="${font}" font-size="25" fill="${palette.ink}" fill-opacity="0.78">${safeProduct}</text>
      <text x="${textX}" y="458" text-anchor="${anchor}" font-family="Liberation Sans, DejaVu Sans, Noto Sans, sans-serif" font-size="58" font-weight="700" fill="${palette.primary}">${safePrice}</text>
      <rect x="${btnX}" y="486" width="420" height="62" rx="14" fill="${palette.primary}"/>
      <text x="${btnX + 210}" y="525" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="23" font-weight="700" fill="${ctaTextColor}">${safeCta}</text>
    `;
  } else {
    const isStory = input.format === 'story';
    const topBizY = isStory ? 136 : 96;
    const topHeadlineY = isStory ? 236 : 168;
    const priceY = isStory ? 1330 : 834;
    const subY = isStory ? 1420 : 892;
    const ctaY = isStory ? 1560 : 940;
    const offerPillY = imgBox.y + 24;
    const offerPillX = imgBox.x + 24;

    contentSvg = `
      <!-- Shop Header -->
      <rect x="84" y="${topBizY - 34}" width="8" height="42" rx="4" fill="${palette.primary}"/>
      <text x="108" y="${topBizY}" ${dirAttr} font-family="${font}" font-size="${isStory ? 34 : 28}" font-weight="700" fill="${palette.primary}">${safeBiz}</text>
      ${input.festivalTag ? `<text x="${w - 84}" y="${topBizY}" text-anchor="end" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="22" font-weight="700" fill="${palette.accent}">${escapeXml(input.festivalTag.toUpperCase())}</text>` : ''}

      <!-- Headline -->
      ${headlineLines
        .map(
          (line, i) =>
            `<text x="${w / 2}" y="${topHeadlineY + i * (isStory ? 72 : 52)}" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="${isStory ? 54 : 44}" font-weight="700" fill="${palette.ink}">${escapeXml(line)}</text>`,
        )
        .join('')}

      <!-- Product Frame -->
      ${productOverlay ? `<rect x="${imgBox.x - 4}" y="${imgBox.y - 4}" width="${imgBox.w + 8}" height="${imgBox.h + 8}" rx="32" fill="none" stroke="${palette.primary}" stroke-opacity="0.20" stroke-width="2"/>` : buildFallbackProductArtSvg(imgBox.x, imgBox.y, imgBox.w, imgBox.h, palette, input.productName, font)}

      <!-- Price & Offer -->
      <text x="${w / 2}" y="${priceY}" text-anchor="middle" font-family="Liberation Sans, DejaVu Sans, Noto Sans, sans-serif" font-size="${isStory ? 92 : 76}" font-weight="700" fill="${palette.primary}">${safePrice}</text>
      <text x="${w / 2}" y="${priceY + (isStory ? 50 : 38)}" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="${isStory ? 32 : 25}" font-weight="600" fill="${palette.ink}" fill-opacity="0.82">${safeProduct}</text>

      ${safeSub.length > 0 ? `<text x="${w / 2}" y="${subY + (isStory ? 44 : 22)}" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="${isStory ? 26 : 21}" fill="${palette.ink}" fill-opacity="0.68">${escapeXml(safeSub[0])}</text>` : ''}

      <!-- Call To Action -->
      <rect x="${isStory ? 130 : 190}" y="${ctaY}" width="${isStory ? w - 260 : w - 380}" height="${isStory ? 88 : 68}" rx="18" fill="${palette.primary}"/>
      <text x="${w / 2}" y="${ctaY + (isStory ? 54 : 43)}" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="${isStory ? 30 : 25}" font-weight="700" fill="${ctaTextColor}">${safeCta}</text>

      ${safeOffer ? `
        <g>
          <rect x="${offerPillX}" y="${offerPillY}" width="290" height="58" rx="29" fill="${palette.accent}"/>
          <text x="${offerPillX + 145}" y="${offerPillY + 38}" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="25" font-weight="700" fill="${accentTextColor}">${safeOffer}</text>
        </g>
      ` : ''}
    `;
  }

  // Note: When productOverlay is placed on top of the backdrop SVG, draw the offer pill on an overlay SVG so it stays above the photo!
  const baseSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      ${decorativeBackdrop}
      ${contentSvg}
      ${watermarkSvg}
    </svg>`,
  );

  const composites: sharp.OverlayOptions[] = [];
  if (productOverlay) {
    composites.push(productOverlay);
    if (safeOffer && !isLandscape) {
      const offerPillY = imgBox.y + 24;
      const offerPillX = imgBox.x + 24;
      const pillSvg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
           <rect x="${offerPillX}" y="${offerPillY}" width="290" height="58" rx="29" fill="${palette.accent}"/>
           <text x="${offerPillX + 145}" y="${offerPillY + 38}" text-anchor="middle" ${dirAttr} font-family="${font}" font-size="25" font-weight="700" fill="#FFFFFF">${safeOffer}</text>
         </svg>`,
      );
      composites.push({ input: pillSvg, left: 0, top: 0 });
    }
  }

  return sharp(baseSvg)
    .composite(composites)
    .png({ compressionLevel: 8 })
    .toBuffer();
}

export function buildPosterHeadlineFallback(
  productName: string,
  offerText: string,
  language: SupportedLanguage,
): { headline: string; subheadline: string; ctaText: string } {
  const cleanOffer = offerText.trim();
  if (language === 'hi') {
    return {
      headline: cleanOffer ? `${productName} - ${cleanOffer}` : productName,
      subheadline: 'सीधे हमारी दुकान से गुणवत्तापूर्ण उत्पाद',
      ctaText: 'अभी ऑर्डर करें',
    };
  }
  if (language === 'ur') {
    return {
      headline: cleanOffer ? `${productName} - ${cleanOffer}` : productName,
      subheadline: 'ہماری دکان سے معیاری پروڈکٹ دستیاب ہے',
      ctaText: 'ابھی آرڈر کریں',
    };
  }
  return {
    headline: cleanOffer ? `${cleanOffer} — ${productName}` : productName,
    subheadline: 'Available now at our store',
    ctaText: 'Order Now',
  };
}

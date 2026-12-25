import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { formatInr } from '../../utils/sanitize.js';
import { loadStoredImageBuffer } from '../../storage/storageProvider.js';
import type { SupportedLanguage } from '../providers/types.js';

export interface CataloguePdfInput {
  businessName: string;
  businessPhone?: string | null;
  businessCity?: string | null;
  catalogueTitle: string;
  catalogueDescription: string;
  language: SupportedLanguage;
  publicUrl: string;
  brandColor: string;
  watermarked: boolean;
  products: Array<{
    name: string;
    description: string;
    category: string;
    pricePaise: number;
    mrpPaise: number | null;
    unit: string;
    imageUrl?: string | null;
    isAvailable: boolean;
  }>;
}

const FONT_PATHS: Partial<Record<SupportedLanguage, string>> = {
  hi: '/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf',
  ur: '/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf',
};

export async function generateCataloguePdfBuffer(input: CataloguePdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `${input.catalogueTitle} - ${input.businessName}`, Author: 'DukaanAI' } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // Register multi-script fonts when installed in container/host
  const customFontPath = FONT_PATHS[input.language];
  let bodyFont = 'Helvetica';
  let boldFont = 'Helvetica-Bold';
  if (customFontPath && fs.existsSync(customFontPath)) {
    doc.registerFont('NotoLocal', customFontPath);
    bodyFont = 'NotoLocal';
    boldFont = 'NotoLocal';
  }

  const primary = /^#[0-9A-Fa-f]{6}$/.test(input.brandColor) ? input.brandColor : '#0F6A51';

  // Header band
  doc.rect(0, 0, doc.page.width, 130).fill(primary);
  doc.fillColor('#FFFFFF').font(boldFont).fontSize(26).text(input.catalogueTitle, 40, 34, { width: doc.page.width - 80 });
  doc.font(bodyFont).fontSize(13).fillColor('#E6F4EF').text(input.businessName, 40, 70, { width: doc.page.width - 80 });
  const metaLine = [input.businessCity, input.businessPhone ? `Phone/WhatsApp: ${input.businessPhone}` : null]
    .filter(Boolean)
    .join('  •  ');
  if (metaLine) {
    doc.fontSize(10).text(metaLine, 40, 94, { width: doc.page.width - 80 });
  }

  let y = 152;
  if (input.catalogueDescription) {
    doc.font(bodyFont).fontSize(11).fillColor('#3F4542').text(input.catalogueDescription, 40, y, { width: doc.page.width - 80 });
    y = doc.y + 18;
  }

  doc.font(bodyFont).fontSize(9).fillColor('#6B726E').text(`Online Catalogue: ${input.publicUrl}`, 40, y);
  y += 22;

  // Group products by category for clean readability
  const grouped = new Map<string, CataloguePdfInput['products']>();
  for (const p of input.products) {
    const key = p.category || 'General';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(p);
  }

  for (const [category, items] of grouped.entries()) {
    if (y > doc.page.height - 150) {
      doc.addPage();
      y = 48;
    }
    doc.font(boldFont).fontSize(13).fillColor(primary).text(category.toUpperCase(), 40, y);
    y += 22;
    doc.moveTo(40, y - 4).lineTo(doc.page.width - 40, y - 4).lineWidth(0.75).stroke('#DDD8CF');

    for (const item of items) {
      if (y > doc.page.height - 120) {
        doc.addPage();
        y = 48;
      }

      const cardH = 82;
      doc.roundedRect(40, y, doc.page.width - 80, cardH, 8).fillAndStroke('#FAF8F4', '#E5E0D6');

      // Thumbnail
      const imgRaw = await loadStoredImageBuffer(item.imageUrl);
      if (imgRaw) {
        try {
          const thumb = await sharp(imgRaw).resize(64, 64, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
          doc.image(thumb, 50, y + 9, { width: 64, height: 64 });
        } catch {
          doc.roundedRect(50, y + 9, 64, 64, 6).fill('#EAE6DE');
        }
      } else {
        doc.roundedRect(50, y + 9, 64, 64, 6).fill('#EAE6DE');
        doc.fillColor(primary).font(boldFont).fontSize(22).text((item.name.charAt(0) || 'P').toUpperCase(), 50, y + 29, {
          width: 64,
          align: 'center',
        });
      }

      doc.fillColor('#171B19').font(boldFont).fontSize(12).text(item.name, 128, y + 14, { width: 290, ellipsis: true });
      if (item.description) {
        doc.fillColor('#5A615D').font(bodyFont).fontSize(9.5).text(item.description, 128, y + 34, {
          width: 290,
          height: 36,
          ellipsis: true,
        });
      }

      const priceStr = formatInr(item.pricePaise).replace('₹', 'Rs. ');
      doc.fillColor(primary).font(boldFont).fontSize(13).text(priceStr, doc.page.width - 170, y + 16, {
        width: 118,
        align: 'right',
      });
      doc.fillColor('#6B726E').font(bodyFont).fontSize(9).text(`per ${item.unit}`, doc.page.width - 170, y + 36, {
        width: 118,
        align: 'right',
      });
      if (!item.isAvailable) {
        doc.fillColor('#B91C1C').font(boldFont).fontSize(8.5).text('Out of stock', doc.page.width - 170, y + 52, {
          width: 118,
          align: 'right',
        });
      }

      y += cardH + 10;
    }
    y += 10;
  }

  // Footer
  const footerText = input.watermarked
    ? `Created with DukaanAI • Prices entered by ${input.businessName}`
    : `${input.businessName} • Prices entered by store owner`;
  doc.font(bodyFont).fontSize(8.5).fillColor('#8B918D').text(footerText, 40, doc.page.height - 34, {
    width: doc.page.width - 80,
    align: 'center',
  });

  doc.end();
  return done;
}

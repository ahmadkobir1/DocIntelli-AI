import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { PNG } from 'pngjs';
import utifPkg from 'utif2';
import * as XLSX from 'xlsx';

const UTIF = (utifPkg as unknown as { default?: typeof utifPkg }).default ?? utifPkg;

// Compact 5x7 bitmap font for rendering crisp synthetic scanned receipt/invoice images in PNG & TIFF
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function renderLinesToRgba(lines: string[], width = 880, height = 640, scale = 3): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  // Crisp off-white paper background
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 250;
    rgba[i + 1] = 250;
    rgba[i + 2] = 248;
    rgba[i + 3] = 255;
  }

  let cursorY = 36;
  const lineSpacing = 7 * scale + 14;
  const charAdvance = 6 * scale;

  for (const line of lines) {
    let cursorX = 36;
    for (const ch of line.toUpperCase()) {
      const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
      for (let gy = 0; gy < 7; gy++) {
        const row = glyph[gy];
        for (let gx = 0; gx < 5; gx++) {
          if (row[gx] === '1') {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                const px = cursorX + gx * scale + sx;
                const py = cursorY + gy * scale + sy;
                if (px >= 0 && px < width && py >= 0 && py < height) {
                  const idx = (py * width + px) * 4;
                  rgba[idx] = 18;
                  rgba[idx + 1] = 22;
                  rgba[idx + 2] = 30;
                  rgba[idx + 3] = 255;
                }
              }
            }
          }
        }
      }
      cursorX += charAdvance;
    }
    cursorY += lineSpacing;
  }

  return rgba;
}

export function createInvoiceImagePng(lines: string[]): Buffer {
  const width = 920;
  const height = Math.max(520, lines.length * 36 + 80);
  const rgba = renderLinesToRgba(lines, width, height, 3);
  const png = new PNG({ width, height });
  Buffer.from(rgba).copy(png.data);
  return PNG.sync.write(png);
}

export function createInvoiceImageTiff(lines: string[]): Buffer {
  const width = 920;
  const height = Math.max(520, lines.length * 36 + 80);
  const rgba = renderLinesToRgba(lines, width, height, 3);
  const encoded = UTIF.encodeImage(rgba, width, height);
  return Buffer.from(encoded);
}

export async function createDigitalInvoicePdf(spec: {
  invoiceNumber: string;
  invoiceDate: string;
  supplierName: string;
  customerName: string;
  currency: string;
  items: Array<{ description: string; quantity: number; unitPrice: number; amount: number }>;
  subtotal: number;
  tax: number;
  total: number;
  extraPages?: number;
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const page = pdfDoc.addPage([612, 792]);
  let y = 740;

  page.drawText('COMMERCIAL INVOICE', { x: 48, y, size: 18, font: fontBold, color: rgb(0.06, 0.09, 0.16) });
  y -= 28;
  page.drawText(`Invoice Number: ${spec.invoiceNumber}`, { x: 48, y, size: 11, font: fontBold });
  page.drawText(`Invoice Date: ${spec.invoiceDate}`, { x: 350, y, size: 11, font: fontReg });
  y -= 20;
  page.drawText(`Supplier: ${spec.supplierName}`, { x: 48, y, size: 11, font: fontReg });
  y -= 18;
  page.drawText(`Bill To (Customer): ${spec.customerName}`, { x: 48, y, size: 11, font: fontReg });
  y -= 18;
  page.drawText(`Currency: ${spec.currency}`, { x: 48, y, size: 11, font: fontReg });

  y -= 32;
  page.drawText('Description', { x: 48, y, size: 10, font: fontBold });
  page.drawText('Qty', { x: 310, y, size: 10, font: fontBold });
  page.drawText('Unit Price', { x: 370, y, size: 10, font: fontBold });
  page.drawText('Amount', { x: 470, y, size: 10, font: fontBold });
  y -= 14;

  for (const item of spec.items) {
    page.drawText(item.description, { x: 48, y, size: 10, font: fontReg });
    page.drawText(String(item.quantity), { x: 310, y, size: 10, font: fontReg });
    page.drawText(item.unitPrice.toFixed(2), { x: 370, y, size: 10, font: fontReg });
    page.drawText(item.amount.toFixed(2), { x: 470, y, size: 10, font: fontReg });
    y -= 18;
  }

  y -= 18;
  page.drawText(`Subtotal: ${spec.currency} ${spec.subtotal.toFixed(2)}`, { x: 370, y, size: 11, font: fontReg });
  y -= 18;
  page.drawText(`Tax: ${spec.currency} ${spec.tax.toFixed(2)}`, { x: 370, y, size: 11, font: fontReg });
  y -= 20;
  page.drawText(`Total Due: ${spec.currency} ${spec.total.toFixed(2)}`, { x: 370, y, size: 12, font: fontBold });

  for (let p = 0; p < (spec.extraPages ?? 0); p++) {
    const appendix = pdfDoc.addPage([612, 792]);
    appendix.drawText(`Appendix Page ${p + 2} — Terms & Conditions for ${spec.invoiceNumber}`, {
      x: 48,
      y: 740,
      size: 11,
      font: fontReg,
    });
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

export function createMultiSheetXlsx(spec: {
  invoiceNumber: string;
  invoiceDate: string;
  supplierName: string;
  customerName: string;
  currency: string;
  items: Array<{ description: string; quantity: number; unitPrice: number; amount: number }>;
  subtotal: number;
  tax: number;
  total: number;
}): Buffer {
  const wb = XLSX.utils.book_new();
  const summarySheet = XLSX.utils.aoa_to_sheet([
    ['Field', 'Value'],
    ['Invoice Number', spec.invoiceNumber],
    ['Invoice Date', spec.invoiceDate],
    ['Supplier Name', spec.supplierName],
    ['Customer Name', spec.customerName],
    ['Currency', spec.currency],
    ['Subtotal', spec.subtotal],
    ['Tax', spec.tax],
    ['Total', spec.total],
  ]);
  const lineSheet = XLSX.utils.aoa_to_sheet([
    ['Description', 'Quantity', 'Unit Price', 'Amount'],
    ...spec.items.map((i) => [i.description, i.quantity, i.unitPrice, i.amount]),
  ]);

  XLSX.utils.book_append_sheet(wb, summarySheet, 'InvoiceSummary');
  XLSX.utils.book_append_sheet(wb, lineSheet, 'LineItems');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function createInvoiceCsv(spec: {
  invoiceNumber: string;
  invoiceDate: string;
  supplierName: string;
  customerName: string;
  currency: string;
  items: Array<{ description: string; quantity: number; unitPrice: number; amount: number }>;
  subtotal: number;
  tax: number;
  total: number;
}): Buffer {
  const lines = [
    'invoice_number,invoice_date,supplier_name,customer_name,currency,description,quantity,unit_price,amount,subtotal,tax,total',
    ...spec.items.map(
      (i) =>
        `"${spec.invoiceNumber}","${spec.invoiceDate}","${spec.supplierName}","${spec.customerName}","${spec.currency}","${i.description}",${i.quantity},${i.unitPrice},${i.amount},${spec.subtotal},${spec.tax},${spec.total}`
    ),
  ];
  return Buffer.from(lines.join('\n'), 'utf8');
}

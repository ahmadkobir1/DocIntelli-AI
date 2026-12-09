import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { PNG } from 'pngjs';
import { extractText, getDocumentProxy } from 'unpdf';
import utifPkg from 'utif2';
import * as XLSX from 'xlsx';

const UTIF = (utifPkg as unknown as { default?: typeof utifPkg }).default ?? utifPkg;
import type { DocumentKind } from '../src/types.ts';
import {
  extractAndOcrFromMedia,
  extractInvoiceFromText,
  generateTextEmbedding,
  type AiExtractionOutput,
} from './ai.ts';
import {
  addProcessingHistory,
  getDocumentRawRow,
  updateDocumentState,
  upsertDocumentEmbedding,
  upsertExtraction,
} from './db.ts';
import { validateAndPersistDocument } from './validator.ts';

export function detectDocumentKind(filename: string, mimeType: string): DocumentKind {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf' || mimeType === 'application/pdf') return 'pdf';
  if (
    ['.jpg', '.jpeg', '.png', '.tif', '.tiff'].includes(ext) ||
    ['image/jpeg', 'image/png', 'image/tiff'].includes(mimeType)
  ) {
    return 'image';
  }
  if (
    ['.xlsx', '.xls', '.csv'].includes(ext) ||
    [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'application/csv',
    ].includes(mimeType)
  ) {
    return 'spreadsheet';
  }
  throw new Error(
    `Unsupported file format "${ext || mimeType}". Accepted formats: PDF, JPG, PNG, TIFF, XLSX, XLS, CSV.`
  );
}

export function validateFileMagicBytes(buffer: Buffer, filename: string, docType: DocumentKind): void {
  if (!buffer || buffer.length === 0) {
    throw new Error('Corrupted or empty file (0 bytes).');
  }

  const ext = path.extname(filename).toLowerCase();
  if (docType === 'pdf') {
    const header = buffer.subarray(0, Math.min(1024, buffer.length)).toString('latin1');
    if (!header.includes('%PDF-')) {
      throw new Error('Corrupted PDF file: missing %PDF- file signature.');
    }
  } else if (docType === 'image') {
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isTiffLE =
      buffer.length >= 4 &&
      buffer[0] === 0x49 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x2a &&
      buffer[3] === 0x00;
    const isTiffBE =
      buffer.length >= 4 &&
      buffer[0] === 0x4d &&
      buffer[1] === 0x4d &&
      buffer[2] === 0x00 &&
      buffer[3] === 0x2a;

    if (ext === '.jpg' || ext === '.jpeg') {
      if (!isJpg) throw new Error('Corrupted JPEG image: invalid JPEG SOI header.');
    } else if (ext === '.png') {
      if (!isPng) throw new Error('Corrupted PNG image: invalid PNG signature.');
    } else if (ext === '.tif' || ext === '.tiff') {
      if (!isTiffLE && !isTiffBE) throw new Error('Corrupted TIFF image: invalid TIFF IFD header.');
    } else if (!isJpg && !isPng && !isTiffLE && !isTiffBE) {
      throw new Error('Corrupted or unrecognized image header.');
    }
  } else if (docType === 'spreadsheet') {
    if (ext === '.xlsx') {
      const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
      if (!isZip) {
        throw new Error('Corrupted XLSX spreadsheet: invalid ZIP container signature.');
      }
    }
  }
}

export interface ParsedSpreadsheetResult {
  sheetNames: string[];
  text: string;
  rowCount: number;
}

export function parseSpreadsheetBuffer(buffer: Buffer, filename: string): ParsedSpreadsheetResult {
  if (!buffer || buffer.length === 0) {
    throw new Error('Empty spreadsheet file.');
  }

  const ext = path.extname(filename).toLowerCase();
  if (ext === '.xlsx') {
    const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    if (!isZip) {
      throw new Error('Corrupted XLSX file: missing ZIP header.');
    }
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  } catch (err) {
    throw new Error(
      `Failed to parse spreadsheet: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('Spreadsheet contains no worksheets.');
  }

  const sections: string[] = [];
  let totalRows = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Array<unknown>>(sheet, {
      header: 1,
      defval: null,
      raw: false,
    });
    const nonEmptyRows = rows.filter((row) =>
      row.some((cell) => cell !== null && String(cell).trim() !== '')
    );
    totalRows += nonEmptyRows.length;
    if (nonEmptyRows.length === 0) continue;

    const csvText = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
    sections.push(`=== Sheet: ${sheetName} (${nonEmptyRows.length} rows) ===\n${csvText}`);
  }

  if (totalRows === 0 || sections.length === 0) {
    throw new Error('Spreadsheet worksheets contain no readable data rows.');
  }

  return {
    sheetNames: workbook.SheetNames,
    text: sections.join('\n\n'),
    rowCount: totalRows,
  };
}

export interface ParsedPdfResult {
  pageCount: number;
  text: string;
  isScanned: boolean;
  nonEmptyPages: number;
}

/**
 * Extracts text across large multi-page PDFs (supports 1000+ pages via 25-page streaming chunks).
 * Detects whether the PDF contains digital text or requires multimodal OCR.
 */
export async function parsePdfBuffer(buffer: Buffer): Promise<ParsedPdfResult> {
  validateFileMagicBytes(buffer, 'doc.pdf', 'pdf');

  let pdfProxy: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdfProxy = await getDocumentProxy(new Uint8Array(buffer));
  } catch (err) {
    throw new Error(
      `Corrupted PDF structure: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const totalPages = pdfProxy.numPages;
  if (totalPages === 0) {
    throw new Error('PDF contains 0 pages.');
  }

  const CHUNK_SIZE = 25;
  const pageTexts: string[] = [];
  let totalChars = 0;
  let nonEmptyPages = 0;

  for (let start = 1; start <= totalPages; start += CHUNK_SIZE) {
    const end = Math.min(start + CHUNK_SIZE - 1, totalPages);
    const pages = Array.from({ length: end - start + 1 }, (_, i) => start + i);
    const res = await extractText(pdfProxy, { pages, mergePages: false });
    const chunkArray = Array.isArray(res.text) ? res.text : [String(res.text)];

    chunkArray.forEach((txt, idx) => {
      const pageNum = pages[idx];
      const cleaned = txt.trim();
      totalChars += cleaned.length;
      if (cleaned.length > 0) {
        nonEmptyPages += 1;
        pageTexts.push(`--- Page ${pageNum} ---\n${cleaned}`);
      }
    });
  }

  try {
    if ('cleanup' in pdfProxy && typeof pdfProxy.cleanup === 'function') {
      await pdfProxy.cleanup();
    }
  } catch {
    // ignore proxy cleanup
  }

  const avgCharsPerPage = totalChars / totalPages;
  const isScanned = totalChars < 40 || (avgCharsPerPage < 15 && nonEmptyPages < totalPages * 0.2);

  return {
    pageCount: totalPages,
    text: pageTexts.join('\n\n'),
    isScanned,
    nonEmptyPages,
  };
}

export function convertTiffToPngPages(buffer: Buffer, maxPages = 10): Buffer[] {
  const ifds = UTIF.decode(buffer);
  if (!ifds || ifds.length === 0) {
    throw new Error('Corrupted TIFF image: no IFD frames found.');
  }

  const pngBuffers: Buffer[] = [];
  const count = Math.min(ifds.length, maxPages);

  for (let i = 0; i < count; i++) {
    const ifd = ifds[i];
    UTIF.decodeImage(buffer, ifd);
    const rgba = UTIF.toRGBA8(ifd);
    const width = ifd.width;
    const height = ifd.height;
    if (!width || !height || rgba.length === 0) {
      throw new Error(`Corrupted TIFF frame #${i + 1}: zero dimensions or empty raster.`);
    }

    const png = new PNG({ width, height });
    Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength).copy(png.data);
    pngBuffers.push(PNG.sync.write(png));
  }

  return pngBuffers;
}

async function sliceScannedPdfForOcr(
  buffer: Buffer,
  totalPages: number,
  maxPagesForOcr = 15
): Promise<Buffer> {
  if (totalPages <= maxPagesForOcr) {
    return buffer;
  }
  const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const subDoc = await PDFDocument.create();
  const indices = Array.from({ length: Math.min(totalPages, maxPagesForOcr) }, (_, i) => i);
  const copied = await subDoc.copyPages(srcDoc, indices);
  for (const page of copied) {
    subDoc.addPage(page);
  }
  const bytes = await subDoc.save();
  return Buffer.from(bytes);
}

/**
 * Selects high-signal financial pages when a digital PDF is very large (e.g., 1000 pages)
 * so AI extraction sees the cover/invoice/summary sections within context limits.
 */
function selectHighSignalTextWindow(fullText: string, pageCount: number): string {
  if (fullText.length <= 42000) return fullText;

  const pages = fullText.split(/(?=--- Page \d+ ---)/g);
  const financialKeywords = /(invoice|subtotal|total|tax|vat|gst|amount due|balance|bill to|vendor|supplier|line item)/i;
  const highSignal = pages.filter((p, idx) => idx < 3 || idx >= pages.length - 3 || financialKeywords.test(p));

  const joined = highSignal.join('\n\n');
  if (joined.length <= 42000) {
    return `[Large ${pageCount}-page PDF: filtered to ${highSignal.length} financial pages]\n\n${joined}`;
  }
  return `[Large ${pageCount}-page PDF excerpt]\n\n${joined.slice(0, 42000)}`;
}

export async function processDocumentById(documentId: string): Promise<void> {
  const doc = getDocumentRawRow(documentId);
  if (!doc) {
    throw new Error(`Document ${documentId} not found.`);
  }

  const startedAt = Date.now();
  updateDocumentState(documentId, { status: 'processing', error_message: null });
  addProcessingHistory({
    id: crypto.randomUUID(),
    document_id: documentId,
    stage: 'pipeline_started',
    status: 'processing',
    message: `Started processing ${doc.filename} (${doc.doc_type})`,
  });

  try {
    if (!fs.existsSync(doc.file_path)) {
      throw new Error('Stored source file is missing from disk.');
    }
    const buffer = fs.readFileSync(doc.file_path);

    // Stage 1: File integrity check
    const stage1Start = Date.now();
    validateFileMagicBytes(buffer, doc.filename, doc.doc_type);
    addProcessingHistory({
      id: crypto.randomUUID(),
      document_id: documentId,
      stage: 'integrity_check',
      status: 'completed',
      message: `Verified ${doc.doc_type} header (${buffer.length} bytes)`,
      duration_ms: Date.now() - stage1Start,
    });

    // Stage 2: Parse / OCR + AI Extraction
    let extracted: AiExtractionOutput;
    let rawText = '';
    let pageCount = 1;
    let sheetNames: string[] = [];
    let ocrUsed = false;

    const stage2Start = Date.now();
    if (doc.doc_type === 'spreadsheet') {
      const parsed = parseSpreadsheetBuffer(buffer, doc.filename);
      rawText = parsed.text;
      sheetNames = parsed.sheetNames;
      pageCount = parsed.sheetNames.length;

      updateDocumentState(documentId, { raw_text: rawText, sheet_names: sheetNames, page_count: pageCount });
      addProcessingHistory({
        id: crypto.randomUUID(),
        document_id: documentId,
        stage: 'spreadsheet_parse',
        status: 'completed',
        message: `Parsed ${sheetNames.length} sheet(s), ${parsed.rowCount} data rows`,
        duration_ms: Date.now() - stage2Start,
      });

      const stageAiStart = Date.now();
      extracted = await extractInvoiceFromText(rawText, {
        filename: doc.filename,
        docType: 'spreadsheet',
        sheetNames,
      });
      addProcessingHistory({
        id: crypto.randomUUID(),
        document_id: documentId,
        stage: 'ai_extraction',
        status: 'completed',
        message: `Extracted structured fields via Gemini AI`,
        duration_ms: Date.now() - stageAiStart,
      });
    } else if (doc.doc_type === 'pdf') {
      const parsedPdf = await parsePdfBuffer(buffer);
      pageCount = parsedPdf.pageCount;

      if (!parsedPdf.isScanned) {
        rawText = parsedPdf.text;
        updateDocumentState(documentId, { raw_text: rawText, page_count: pageCount, ocr_used: false });
        addProcessingHistory({
          id: crypto.randomUUID(),
          document_id: documentId,
          stage: 'pdf_text_extract',
          status: 'completed',
          message: `Extracted digital text from ${pageCount} page(s) (${parsedPdf.nonEmptyPages} text pages)`,
          duration_ms: Date.now() - stage2Start,
        });

        const stageAiStart = Date.now();
        const focusedText = selectHighSignalTextWindow(rawText, pageCount);
        extracted = await extractInvoiceFromText(focusedText, {
          filename: doc.filename,
          docType: 'pdf',
          pageCount,
        });
        addProcessingHistory({
          id: crypto.randomUUID(),
          document_id: documentId,
          stage: 'ai_extraction',
          status: 'completed',
          message: `Extracted structured invoice JSON from PDF text`,
          duration_ms: Date.now() - stageAiStart,
        });
      } else {
        ocrUsed = true;
        const ocrBuffer = await sliceScannedPdfForOcr(buffer, pageCount, 15);
        addProcessingHistory({
          id: crypto.randomUUID(),
          document_id: documentId,
          stage: 'ocr_prepare',
          status: 'completed',
          message: `Detected scanned PDF (${pageCount} pages); running multimodal Gemini OCR`,
          duration_ms: Date.now() - stage2Start,
        });

        const stageAiStart = Date.now();
        extracted = await extractAndOcrFromMedia(
          [{ mimeType: 'application/pdf', dataBase64: ocrBuffer.toString('base64') }],
          {
            filename: doc.filename,
            docType: 'scanned PDF',
            notes: `Document has ${pageCount} total page(s).`,
          }
        );
        rawText = extracted.ocr_text ?? '';
        updateDocumentState(documentId, { raw_text: rawText, page_count: pageCount, ocr_used: true });
        addProcessingHistory({
          id: crypto.randomUUID(),
          document_id: documentId,
          stage: 'ocr_ai_extraction',
          status: 'completed',
          message: `Completed OCR transcription (${rawText.length} chars) and structured extraction`,
          duration_ms: Date.now() - stageAiStart,
        });
      }
    } else {
      // Image (JPG, PNG, TIFF)
      ocrUsed = true;
      const ext = path.extname(doc.filename).toLowerCase();
      let mediaParts: Array<{ mimeType: string; dataBase64: string }> = [];

      if (ext === '.tif' || ext === '.tiff' || doc.mime_type === 'image/tiff') {
        const pngPages = convertTiffToPngPages(buffer, 10);
        pageCount = pngPages.length;
        mediaParts = pngPages.map((p) => ({
          mimeType: 'image/png',
          dataBase64: p.toString('base64'),
        }));
      } else {
        const mimeType =
          ext === '.png' || doc.mime_type === 'image/png' ? 'image/png' : 'image/jpeg';
        mediaParts = [{ mimeType, dataBase64: buffer.toString('base64') }];
      }

      addProcessingHistory({
        id: crypto.randomUUID(),
        document_id: documentId,
        stage: 'image_prepare',
        status: 'completed',
        message: `Prepared ${mediaParts.length} image frame(s) for multimodal OCR`,
        duration_ms: Date.now() - stage2Start,
      });

      const stageAiStart = Date.now();
      extracted = await extractAndOcrFromMedia(mediaParts, {
        filename: doc.filename,
        docType: 'image',
      });
      rawText = extracted.ocr_text ?? '';
      updateDocumentState(documentId, { raw_text: rawText, page_count: pageCount, ocr_used: true });
      addProcessingHistory({
        id: crypto.randomUUID(),
        document_id: documentId,
        stage: 'ocr_ai_extraction',
        status: 'completed',
        message: `Completed image OCR (${rawText.length} chars) and structured extraction`,
        duration_ms: Date.now() - stageAiStart,
      });
    }

    // Stage 3: Save extracted JSON
    upsertExtraction({
      id: crypto.randomUUID(),
      document_id: documentId,
      invoice_number: extracted.invoice_number,
      invoice_date: extracted.invoice_date,
      supplier_name: extracted.supplier_name,
      customer_name: extracted.customer_name,
      subtotal: extracted.subtotal,
      tax: extracted.tax,
      total: extracted.total,
      currency: extracted.currency,
      line_items: extracted.line_items,
      confidence: extracted.confidence,
      notes: extracted.notes,
      manually_corrected: false,
    });

    // Stage 4: Financial validation & cross-verification
    const stage4Start = Date.now();
    const validation = validateAndPersistDocument(
      {
        id: documentId,
        filename: doc.filename,
        doc_type: doc.doc_type,
        file_hash: doc.file_hash,
      },
      {
        invoice_number: extracted.invoice_number,
        invoice_date: extracted.invoice_date,
        supplier_name: extracted.supplier_name,
        customer_name: extracted.customer_name,
        subtotal: extracted.subtotal,
        tax: extracted.tax,
        total: extracted.total,
        currency: extracted.currency,
        line_items: extracted.line_items,
        confidence: extracted.confidence,
        notes: extracted.notes,
      }
    );
    addProcessingHistory({
      id: crypto.randomUUID(),
      document_id: documentId,
      stage: 'validation_cross_check',
      status: validation.needsReview ? 'needs_review' : 'completed',
      message: `Validation complete: ${validation.issues.length} issue(s), ${validation.crossVerifications.length} cross-check match(es)`,
      duration_ms: Date.now() - stage4Start,
    });

    // Stage 5: Semantic embedding indexing
    const stage5Start = Date.now();
    const summaryText = [
      `Filename: ${doc.filename}`,
      `Invoice: ${extracted.invoice_number ?? 'Unknown'}`,
      `Date: ${extracted.invoice_date ?? 'Unknown'}`,
      `Supplier: ${extracted.supplier_name ?? 'Unknown'}`,
      `Customer: ${extracted.customer_name ?? 'Unknown'}`,
      `Total: ${extracted.total ?? ''} ${extracted.currency ?? ''}`,
      `Line Items: ${extracted.line_items.map((l) => l.description).filter(Boolean).join(', ')}`,
      rawText.slice(0, 2000),
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const vector = await generateTextEmbedding(summaryText);
      if (vector.length > 0) {
        upsertDocumentEmbedding(documentId, vector, summaryText);
      }
      addProcessingHistory({
        id: crypto.randomUUID(),
        document_id: documentId,
        stage: 'semantic_indexing',
        status: 'completed',
        message: `Indexed ${vector.length}-dim semantic vector via gemini-embedding-2`,
        duration_ms: Date.now() - stage5Start,
      });
    } catch (embedErr) {
      addProcessingHistory({
        id: crypto.randomUUID(),
        document_id: documentId,
        stage: 'semantic_indexing',
        status: 'warning',
        message: `Vector indexing skipped: ${embedErr instanceof Error ? embedErr.message : String(embedErr)}`,
        duration_ms: Date.now() - stage5Start,
      });
    }

    const totalMs = Date.now() - startedAt;
    const finalStatus = validation.needsReview ? 'needs_review' : 'completed';
    updateDocumentState(documentId, {
      status: finalStatus,
      processing_ms: totalMs,
      ocr_used: ocrUsed,
      error_message: null,
    });

    addProcessingHistory({
      id: crypto.randomUUID(),
      document_id: documentId,
      stage: 'pipeline_finished',
      status: finalStatus,
      message: `Finished in ${totalMs}ms with status "${finalStatus}"`,
      duration_ms: totalMs,
    });
  } catch (err) {
    const totalMs = Date.now() - startedAt;
    const errorMessage = err instanceof Error ? err.message : String(err);
    updateDocumentState(documentId, {
      status: 'failed',
      error_message: errorMessage,
      processing_ms: totalMs,
    });
    addProcessingHistory({
      id: crypto.randomUUID(),
      document_id: documentId,
      stage: 'pipeline_failed',
      status: 'failed',
      message: errorMessage,
      duration_ms: totalMs,
    });
  }
}

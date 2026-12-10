import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { insertDocument, resetDbForTests } from '../server/db.ts';
import {
  convertTiffToPngPages,
  detectDocumentKind,
  parsePdfBuffer,
  parseSpreadsheetBuffer,
  validateFileMagicBytes,
} from '../server/pipeline.ts';
import {
  createDigitalInvoicePdf,
  createInvoiceCsv,
  createInvoiceImagePng,
  createInvoiceImageTiff,
  createMultiSheetXlsx,
} from '../server/sampleGenerator.ts';
import { evaluateInvoiceRules } from '../server/validator.ts';

describe('Document Format Detection & Magic Byte Validation', () => {
  it('identifies supported extensions accurately', () => {
    expect(detectDocumentKind('invoice.pdf', 'application/pdf')).toBe('pdf');
    expect(detectDocumentKind('scan.JPG', 'image/jpeg')).toBe('image');
    expect(detectDocumentKind('receipt.png', 'image/png')).toBe('image');
    expect(detectDocumentKind('batch.tiff', 'image/tiff')).toBe('image');
    expect(detectDocumentKind('ledger.xlsx', 'application/octet-stream')).toBe('spreadsheet');
    expect(detectDocumentKind('legacy.xls', 'application/vnd.ms-excel')).toBe('spreadsheet');
    expect(detectDocumentKind('export.csv', 'text/csv')).toBe('spreadsheet');
  });

  it('rejects unsupported file extensions', () => {
    expect(() => detectDocumentKind('script.exe', 'application/octet-stream')).toThrow(
      /Unsupported file format/
    );
  });

  it('rejects empty and corrupted files across formats', () => {
    expect(() => validateFileMagicBytes(Buffer.alloc(0), 'empty.pdf', 'pdf')).toThrow(/0 bytes/);
    expect(() =>
      validateFileMagicBytes(Buffer.from('CORRUPT'), 'bad.pdf', 'pdf')
    ).toThrow(/%PDF-/);
    expect(() =>
      validateFileMagicBytes(Buffer.from('NOT_PNG'), 'bad.png', 'image')
    ).toThrow(/PNG/);
    expect(() =>
      validateFileMagicBytes(Buffer.from('NOT_TIFF'), 'bad.tiff', 'image')
    ).toThrow(/TIFF/);
    expect(() =>
      validateFileMagicBytes(Buffer.from('NOT_ZIP'), 'bad.xlsx', 'spreadsheet')
    ).toThrow(/ZIP/);
  });
});

describe('Multi-Format Parsing (PDF, TIFF/PNG, Multi-Sheet XLSX, CSV)', () => {
  it('parses multi-sheet XLSX workbooks and preserves all sheet names', () => {
    const xlsxBuf = createMultiSheetXlsx({
      invoiceNumber: 'INV-100',
      invoiceDate: '2026-12-01',
      supplierName: 'Acme Corp',
      customerName: 'Beta LLC',
      currency: 'USD',
      items: [{ description: 'Widget A', quantity: 2, unitPrice: 50, amount: 100 }],
      subtotal: 100,
      tax: 10,
      total: 110,
    });

    const parsed = parseSpreadsheetBuffer(xlsxBuf, 'multi.xlsx');
    expect(parsed.sheetNames).toEqual(['InvoiceSummary', 'LineItems']);
    expect(parsed.text).toContain('=== Sheet: InvoiceSummary');
    expect(parsed.text).toContain('=== Sheet: LineItems');
    expect(parsed.text).toContain('INV-100');
  });

  it('parses CSV ledgers cleanly', () => {
    const csvBuf = createInvoiceCsv({
      invoiceNumber: 'CSV-22',
      invoiceDate: '2026-12-02',
      supplierName: 'Northstar Co',
      customerName: 'Beta LLC',
      currency: 'EUR',
      items: [{ description: 'Consulting', quantity: 3, unitPrice: 100, amount: 300 }],
      subtotal: 300,
      tax: 60,
      total: 360,
    });

    const parsed = parseSpreadsheetBuffer(csvBuf, 'ledger.csv');
    expect(parsed.sheetNames).toEqual(['Sheet1']);
    expect(parsed.text).toContain('CSV-22');
    expect(parsed.text).toContain('Northstar Co');
  });

  it('extracts text from large multi-page PDFs across 25-page chunks', async () => {
    const pdfBuf = await createDigitalInvoicePdf({
      invoiceNumber: 'INV-BIG-60',
      invoiceDate: '2026-12-05',
      supplierName: 'Titan Industrial',
      customerName: 'Meridian Corp',
      currency: 'USD',
      items: [{ description: 'Turbine Seal', quantity: 4, unitPrice: 250, amount: 1000 }],
      subtotal: 1000,
      tax: 80,
      total: 1080,
      extraPages: 59, // 60 pages total -> exercises 3 streaming chunks (1-25, 26-50, 51-60)
    });

    const parsed = await parsePdfBuffer(pdfBuf);
    expect(parsed.pageCount).toBe(60);
    expect(parsed.isScanned).toBe(false);
    expect(parsed.text).toContain('INV-BIG-60');
    expect(parsed.text).toContain('--- Page 60 ---');
  });

  it('decodes TIFF images to PNG buffers for OCR', () => {
    const tiffBuf = createInvoiceImageTiff(['INVOICE TIFF-1', 'TOTAL: 100.00']);
    const pngPages = convertTiffToPngPages(tiffBuf);
    expect(pngPages.length).toBe(1);
    // Verify PNG signature
    expect(pngPages[0][0]).toBe(0x89);
    expect(pngPages[0][1]).toBe(0x50);
    expect(pngPages[0][2]).toBe(0x4e);
    expect(pngPages[0][3]).toBe(0x47);
  });

  it('creates valid PNG receipt buffers', () => {
    const pngBuf = createInvoiceImagePng(['INVOICE PNG-1', 'TOTAL: 50.00']);
    expect(() => validateFileMagicBytes(pngBuf, 'receipt.png', 'image')).not.toThrow();
  });
});

describe('Financial Validation & Cross-Verification Rules', () => {
  const baseExtraction = {
    invoice_number: 'INV-500',
    invoice_date: '2026-12-01',
    supplier_name: 'Northstar Logistics',
    customer_name: 'Meridian LLC',
    subtotal: 1000,
    tax: 100,
    total: 1100,
    currency: 'USD',
    line_items: [
      { description: 'Service A', quantity: 2, unit_price: 300, amount: 600 },
      { description: 'Service B', quantity: 1, unit_price: 400, amount: 400 },
    ],
    confidence: {
      invoice_number: 'high' as const,
      total: 'high' as const,
    },
    notes: null,
  };

  it('passes clean invoice with zero validation issues', () => {
    const outcome = evaluateInvoiceRules(
      { id: 'doc-1', filename: 'inv.pdf', doc_type: 'pdf', file_hash: 'h1' },
      baseExtraction,
      []
    );
    expect(outcome.needsReview).toBe(false);
    expect(outcome.issues).toHaveLength(0);
  });

  it('flags missing fields, negative values, line-item math, and total mismatch', () => {
    const outcome = evaluateInvoiceRules(
      { id: 'doc-2', filename: 'bad.pdf', doc_type: 'pdf', file_hash: 'h2' },
      {
        ...baseExtraction,
        invoice_number: null,
        subtotal: 950,
        total: -10,
        line_items: [{ description: 'Bad Item', quantity: 2, unit_price: 300, amount: 500 }],
      },
      []
    );
    const codes = outcome.issues.map((i) => i.rule_code);
    expect(outcome.needsReview).toBe(true);
    expect(codes).toContain('MISSING_INVOICE_NUMBER');
    expect(codes).toContain('NEGATIVE_TOTAL');
    expect(codes).toContain('LINE_ITEM_MATH_MISMATCH');
    expect(codes).toContain('LINE_ITEMS_SUBTOTAL_MISMATCH');
    expect(codes).toContain('TOTAL_MISMATCH');
  });

  it('detects PDF-PDF duplicates and PDF-Excel discrepancies', () => {
    const outcome = evaluateInvoiceRules(
      { id: 'doc-pdf', filename: 'inv.pdf', doc_type: 'pdf', file_hash: 'hash-pdf' },
      baseExtraction,
      [
        {
          document_id: 'doc-xlsx',
          filename: 'ledger.xlsx',
          doc_type: 'spreadsheet',
          file_hash: 'hash-xlsx',
          invoice_number: 'INV-500',
          invoice_date: '2026-12-01',
          supplier_name: 'Northstar Logistics',
          customer_name: 'Meridian LLC',
          subtotal: 1000,
          tax: 100,
          total: 1250,
          currency: 'USD',
        },
        {
          document_id: 'doc-pdf-dup',
          filename: 'inv-copy.pdf',
          doc_type: 'pdf',
          file_hash: 'hash-pdf-2',
          invoice_number: 'INV-500',
          invoice_date: '2026-12-01',
          supplier_name: 'Northstar Logistics',
          customer_name: 'Meridian LLC',
          subtotal: 1000,
          tax: 100,
          total: 1100,
          currency: 'USD',
        },
      ]
    );

    const codes = outcome.issues.map((i) => i.rule_code);
    expect(codes).toContain('CROSS_VERIFICATION_MISMATCH');
    expect(codes).toContain('DUPLICATE_INVOICE');
    expect(outcome.crossVerifications.some((c) => c.match_type === 'pdf_excel' && c.status === 'discrepancy')).toBe(true);
    expect(outcome.crossVerifications.some((c) => c.match_type === 'pdf_pdf')).toBe(true);
  });
});

describe('REST API Endpoints Integration', () => {
  let server: Server;
  let baseUrl: string;
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerlens-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    process.env.LEDGERLENS_DB_PATH = dbPath;
    resetDbForTests(dbPath);

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    delete process.env.LEDGERLENS_DB_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves health and empty metrics cleanly', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);

    const mRes = await fetch(`${baseUrl}/api/metrics`);
    expect(mRes.status).toBe(200);
    const metrics = await mRes.json();
    expect(metrics.total_documents).toBe(0);
  });

  it('supports manual correction and automatic re-validation via PATCH', async () => {
    const docId = 'test-manual-doc-1';
    insertDocument({
      id: docId,
      filename: 'manual-test.pdf',
      mime_type: 'application/pdf',
      file_size: 1024,
      file_hash: 'manual-hash-1',
      file_path: path.join(tmpDir, 'manual.pdf'),
      doc_type: 'pdf',
      status: 'needs_review',
    });

    const patchRes = await fetch(`${baseUrl}/api/documents/${docId}/extraction`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invoice_number: 'INV-PATCH-01',
        invoice_date: '2026-12-08',
        supplier_name: 'Verified Supplier Inc',
        customer_name: 'Buyer Corp',
        subtotal: 200,
        tax: 20,
        total: 220,
        currency: 'USD',
        line_items: [{ description: 'Item 1', quantity: 2, unit_price: 100, amount: 200 }],
      }),
    });

    expect(patchRes.status).toBe(200);
    const detail = await patchRes.json();
    expect(detail.status).toBe('completed');
    expect(detail.extraction.manually_corrected).toBe(true);
    expect(detail.issues).toHaveLength(0);

    const listRes = await fetch(`${baseUrl}/api/documents?q=Verified%20Supplier`);
    const listData = await listRes.json();
    expect(listData.documents.some((d: { id: string }) => d.id === docId)).toBe(true);

    const delRes = await fetch(`${baseUrl}/api/documents/${docId}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);
  });

  it('handles upload validation and 404 errors gracefully', async () => {
    const form = new FormData();
    form.append('files', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');

    const uploadRes = await fetch(`${baseUrl}/api/documents/upload`, {
      method: 'POST',
      body: form,
    });
    expect(uploadRes.status).toBe(400);
    const uploadJson = await uploadRes.json();
    expect(uploadJson.rejected).toHaveLength(1);

    const notFoundRes = await fetch(`${baseUrl}/api/documents/non-existent-id`);
    expect(notFoundRes.status).toBe(404);

    const unknownApiRes = await fetch(`${baseUrl}/api/unknown-endpoint`);
    expect(unknownApiRes.status).toBe(404);
    expect(unknownApiRes.headers.get('content-type')).toContain('application/json');
    const unknownApiJson = await unknownApiRes.json();
    expect(unknownApiJson.error).toBe('API endpoint not found');
  });
});


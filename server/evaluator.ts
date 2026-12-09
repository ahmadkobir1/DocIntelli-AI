import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { EvaluationReport, EvaluationSampleResult } from '../src/types.ts';
import {
  getDocumentDetail,
  insertDocument,
  resolveSafeUploadPath,
  saveEvaluationRun,
} from './db.ts';
import { processDocumentById } from './pipeline.ts';
import {
  createDigitalInvoicePdf,
  createInvoiceCsv,
  createInvoiceImagePng,
  createInvoiceImageTiff,
  createMultiSheetXlsx,
} from './sampleGenerator.ts';

interface GroundTruthSample {
  sample_id: string;
  filename: string;
  mime_type: string;
  doc_type: 'pdf' | 'image' | 'spreadsheet';
  expected_status: 'completed' | 'needs_review' | 'failed';
  ground_truth: {
    invoice_number?: string | null;
    invoice_date?: string | null;
    supplier_name?: string | null;
    subtotal?: number | null;
    tax?: number | null;
    total?: number | null;
    currency?: string | null;
  } | null;
  buildBuffer: () => Promise<Buffer>;
}

function norm(v: string | null | undefined): string {
  return (v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function numMatch(a: number | null | undefined, b: number | null | undefined): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return a === b;
  return Math.abs(a - b) <= 0.02;
}

export async function buildLabeledEvaluationDataset(): Promise<GroundTruthSample[]> {
  return [
    {
      sample_id: 'eval-pdf-clean',
      filename: 'EVAL-INV-2026-101.pdf',
      mime_type: 'application/pdf',
      doc_type: 'pdf',
      expected_status: 'completed',
      ground_truth: {
        invoice_number: 'INV-2026-101',
        invoice_date: '2026-11-15',
        supplier_name: 'Northstar Logistics Corp',
        subtotal: 1500.0,
        tax: 120.0,
        total: 1620.0,
        currency: 'USD',
      },
      buildBuffer: () =>
        createDigitalInvoicePdf({
          invoiceNumber: 'INV-2026-101',
          invoiceDate: '2026-11-15',
          supplierName: 'Northstar Logistics Corp',
          customerName: 'Meridian Manufacturing LLC',
          currency: 'USD',
          items: [
            { description: 'Freight Forwarding Container A1', quantity: 2, unitPrice: 500.0, amount: 1000.0 },
            { description: 'Customs Brokerage Fee', quantity: 1, unitPrice: 500.0, amount: 500.0 },
          ],
          subtotal: 1500.0,
          tax: 120.0,
          total: 1620.0,
          extraPages: 2,
        }),
    },
    {
      sample_id: 'eval-xlsx-multisheet',
      filename: 'EVAL-EXP-2026-204.xlsx',
      mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      doc_type: 'spreadsheet',
      expected_status: 'completed',
      ground_truth: {
        invoice_number: 'EXP-2026-204',
        invoice_date: '2026-11-18',
        supplier_name: 'Helios Cloud Infrastructure',
        subtotal: 2400.0,
        tax: 240.0,
        total: 2640.0,
        currency: 'USD',
      },
      buildBuffer: async () =>
        createMultiSheetXlsx({
          invoiceNumber: 'EXP-2026-204',
          invoiceDate: '2026-11-18',
          supplierName: 'Helios Cloud Infrastructure',
          customerName: 'Meridian Manufacturing LLC',
          currency: 'USD',
          items: [
            { description: 'GPU Compute Cluster Node', quantity: 4, unitPrice: 500.0, amount: 2000.0 },
            { description: 'Managed Object Storage 20TB', quantity: 2, unitPrice: 200.0, amount: 400.0 },
          ],
          subtotal: 2400.0,
          tax: 240.0,
          total: 2640.0,
        }),
    },
    {
      sample_id: 'eval-csv-ledger',
      filename: 'EVAL-CSV-2026-309.csv',
      mime_type: 'text/csv',
      doc_type: 'spreadsheet',
      expected_status: 'completed',
      ground_truth: {
        invoice_number: 'CSV-2026-309',
        invoice_date: '2026-11-20',
        supplier_name: 'Kestrel Hardware Supply',
        subtotal: 850.0,
        tax: 68.0,
        total: 918.0,
        currency: 'USD',
      },
      buildBuffer: async () =>
        createInvoiceCsv({
          invoiceNumber: 'CSV-2026-309',
          invoiceDate: '2026-11-20',
          supplierName: 'Kestrel Hardware Supply',
          customerName: 'Meridian Manufacturing LLC',
          currency: 'USD',
          items: [
            { description: 'Industrial Barcode Scanner', quantity: 5, unitPrice: 120.0, amount: 600.0 },
            { description: 'Thermal Label Rolls', quantity: 10, unitPrice: 25.0, amount: 250.0 },
          ],
          subtotal: 850.0,
          tax: 68.0,
          total: 918.0,
        }),
    },
    {
      sample_id: 'eval-png-ocr',
      filename: 'EVAL-SCAN-412.png',
      mime_type: 'image/png',
      doc_type: 'image',
      expected_status: 'completed',
      ground_truth: {
        invoice_number: 'SCAN-412',
        invoice_date: '2026-11-22',
        supplier_name: 'APEX METRO CO',
        subtotal: 400.0,
        tax: 40.0,
        total: 440.0,
        currency: 'USD',
      },
      buildBuffer: async () =>
        createInvoiceImagePng([
          'INVOICE SCAN-412',
          'DATE: 2026-11-22',
          'SUPPLIER: APEX METRO CO',
          'CUSTOMER: MERIDIAN LLC',
          'CURRENCY: USD',
          'ITEM: SENSOR MODULE QTY 2 PRICE 200.00 AMT 400.00',
          'SUBTOTAL: 400.00',
          'TAX: 40.00',
          'TOTAL: 440.00',
        ]),
    },
    {
      sample_id: 'eval-tiff-ocr',
      filename: 'EVAL-TIFF-518.tiff',
      mime_type: 'image/tiff',
      doc_type: 'image',
      expected_status: 'completed',
      ground_truth: {
        invoice_number: 'TIFF-518',
        invoice_date: '2026-11-24',
        supplier_name: 'VANGUARD FREIGHT',
        subtotal: 300.0,
        tax: 30.0,
        total: 330.0,
        currency: 'USD',
      },
      buildBuffer: async () =>
        createInvoiceImageTiff([
          'INVOICE TIFF-518',
          'DATE: 2026-11-24',
          'SUPPLIER: VANGUARD FREIGHT',
          'CUSTOMER: MERIDIAN LLC',
          'CURRENCY: USD',
          'ITEM: PALLET DELIVERY QTY 3 PRICE 100.00 AMT 300.00',
          'SUBTOTAL: 300.00',
          'TAX: 30.00',
          'TOTAL: 330.00',
        ]),
    },
    {
      sample_id: 'eval-pdf-math-error',
      filename: 'EVAL-MISMATCH-601.pdf',
      mime_type: 'application/pdf',
      doc_type: 'pdf',
      expected_status: 'needs_review',
      ground_truth: {
        invoice_number: 'ERR-2026-601',
        invoice_date: '2026-11-25',
        supplier_name: 'Cobalt Industrial Ltd',
        subtotal: 1000.0,
        tax: 100.0,
        total: 1250.0, // Intentionally mismatched from 1000 + 100 = 1100
        currency: 'USD',
      },
      buildBuffer: () =>
        createDigitalInvoicePdf({
          invoiceNumber: 'ERR-2026-601',
          invoiceDate: '2026-11-25',
          supplierName: 'Cobalt Industrial Ltd',
          customerName: 'Meridian Manufacturing LLC',
          currency: 'USD',
          items: [
            { description: 'Precision Valve Assembly', quantity: 10, unitPrice: 100.0, amount: 1000.0 },
          ],
          subtotal: 1000.0,
          tax: 100.0,
          total: 1250.0,
        }),
    },
    {
      sample_id: 'eval-corrupted-pdf',
      filename: 'EVAL-CORRUPTED-999.pdf',
      mime_type: 'application/pdf',
      doc_type: 'pdf',
      expected_status: 'failed',
      ground_truth: null,
      buildBuffer: async () => Buffer.from('NOT-A-VALID-PDF-HEADER-CORRUPTED-STREAM', 'utf8'),
    },
  ];
}

export async function runLabeledEvaluation(): Promise<EvaluationReport> {
  const dataset = await buildLabeledEvaluationDataset();
  const runStart = Date.now();
  const results: EvaluationSampleResult[] = [];

  const fieldTotals: Record<string, { matched: number; total: number }> = {
    invoice_number: { matched: 0, total: 0 },
    invoice_date: { matched: 0, total: 0 },
    supplier_name: { matched: 0, total: 0 },
    subtotal: { matched: 0, total: 0 },
    tax: { matched: 0, total: 0 },
    total: { matched: 0, total: 0 },
    currency: { matched: 0, total: 0 },
  };

  for (const sample of dataset) {
    const buffer = await sample.buildBuffer();
    const docId = crypto.randomUUID();
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const storageName = `${docId}${path.extname(sample.filename)}`;
    const filePath = resolveSafeUploadPath(storageName);
    fs.writeFileSync(filePath, buffer);

    insertDocument({
      id: docId,
      filename: sample.filename,
      mime_type: sample.mime_type,
      file_size: buffer.length,
      file_hash: hash,
      file_path: filePath,
      doc_type: sample.doc_type,
      status: 'queued',
    });

    await processDocumentById(docId);
    const detail = getDocumentDetail(docId);

    const actualStatus = detail?.status ?? 'failed';
    const processingMs = detail?.processing_ms ?? 0;

    if (!sample.ground_truth) {
      // Expected failure scenario (corrupted document)
      const correctlyCaught = actualStatus === 'failed';
      results.push({
        sample_id: sample.sample_id,
        filename: sample.filename,
        doc_type: sample.doc_type,
        expected_status: sample.expected_status,
        actual_status: actualStatus,
        success: correctlyCaught,
        processing_ms: processingMs,
        field_matches: {},
        field_accuracy: correctlyCaught ? 1 : 0,
        error: detail?.error_message ?? undefined,
      });
      continue;
    }

    const ext = detail?.extraction;
    const gt = sample.ground_truth;
    const fieldMatches: Record<string, boolean> = {
      invoice_number: norm(ext?.invoice_number) === norm(gt.invoice_number),
      invoice_date: norm(ext?.invoice_date) === norm(gt.invoice_date),
      supplier_name:
        norm(ext?.supplier_name).includes(norm(gt.supplier_name)) ||
        norm(gt.supplier_name).includes(norm(ext?.supplier_name)),
      subtotal: numMatch(ext?.subtotal, gt.subtotal),
      tax: numMatch(ext?.tax, gt.tax),
      total: numMatch(ext?.total, gt.total),
      currency: norm(ext?.currency) === norm(gt.currency),
    };

    let matchedCount = 0;
    const keys = Object.keys(fieldMatches);
    for (const k of keys) {
      fieldTotals[k].total += 1;
      if (fieldMatches[k]) {
        matchedCount += 1;
        fieldTotals[k].matched += 1;
      }
    }

    const fieldAcc = matchedCount / keys.length;
    const statusOk =
      sample.expected_status === 'needs_review'
        ? actualStatus === 'needs_review'
        : actualStatus === 'completed' || actualStatus === 'needs_review';

    results.push({
      sample_id: sample.sample_id,
      filename: sample.filename,
      doc_type: sample.doc_type,
      expected_status: sample.expected_status,
      actual_status: actualStatus,
      success: statusOk && actualStatus !== 'failed',
      processing_ms: processingMs,
      field_matches: fieldMatches,
      field_accuracy: Number(fieldAcc.toFixed(4)),
      error: detail?.error_message ?? undefined,
    });
  }

  const totalMs = Date.now() - runStart;
  const successCount = results.filter((r) => r.success).length;
  const failureCount = results.length - successCount;

  const fieldAccuracy: Record<string, number> = {};
  let sumMatches = 0;
  let sumTotalFields = 0;
  for (const [field, counts] of Object.entries(fieldTotals)) {
    fieldAccuracy[field] =
      counts.total > 0 ? Number((counts.matched / counts.total).toFixed(4)) : 0;
    sumMatches += counts.matched;
    sumTotalFields += counts.total;
  }

  const report: EvaluationReport = {
    id: crypto.randomUUID(),
    dataset_size: results.length,
    success_count: successCount,
    failure_count: failureCount,
    success_rate: Number((successCount / results.length).toFixed(4)),
    failure_rate: Number((failureCount / results.length).toFixed(4)),
    overall_accuracy: sumTotalFields > 0 ? Number((sumMatches / sumTotalFields).toFixed(4)) : 0,
    avg_processing_ms: Math.round(
      results.reduce((acc, r) => acc + r.processing_ms, 0) / Math.max(results.length, 1)
    ),
    total_ms: totalMs,
    field_accuracy: fieldAccuracy,
    results,
    created_at: new Date().toISOString(),
  };

  saveEvaluationRun(report);
  return report;
}

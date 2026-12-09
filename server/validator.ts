import crypto from 'node:crypto';
import type {
  CrossVerificationDiscrepancy,
  DocumentKind,
  ExtractedInvoice,
  ValidationIssue,
} from '../src/types.ts';
import {
  listAllExtractedPeers,
  replaceCrossVerificationsForDoc,
  replaceValidationIssues,
} from './db.ts';

const NUMERIC_TOLERANCE = 0.02;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeStr(val: string | null | undefined): string {
  return (val ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isValidIsoDate(val: string | null | undefined): boolean {
  if (!val) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return false;
  const parsed = Date.parse(val.trim());
  return !Number.isNaN(parsed);
}

export interface PeerCandidate {
  document_id: string;
  filename: string;
  doc_type: DocumentKind;
  file_hash: string;
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  customer_name: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  currency: string | null;
}

export interface ValidationOutcome {
  issues: Array<Omit<ValidationIssue, 'created_at'>>;
  crossVerifications: Array<{
    id: string;
    source_doc_id: string;
    target_doc_id: string;
    match_type: 'pdf_pdf' | 'pdf_excel' | 'duplicate';
    invoice_number: string;
    status: 'matched' | 'discrepancy' | 'duplicate';
    discrepancies: CrossVerificationDiscrepancy[];
  }>;
  needsReview: boolean;
}

/**
 * Pure validation function so both production pipeline and unit tests can
 * verify invoice math, completeness, duplicates, and PDF/Excel cross-checks.
 */
export function evaluateInvoiceRules(
  doc: {
    id: string;
    filename: string;
    doc_type: DocumentKind;
    file_hash: string;
  },
  extraction: Omit<ExtractedInvoice, 'id' | 'document_id' | 'updated_at' | 'manually_corrected'>,
  peers: PeerCandidate[]
): ValidationOutcome {
  const issues: Array<Omit<ValidationIssue, 'created_at'>> = [];
  const crossVerifications: ValidationOutcome['crossVerifications'] = [];

  const pushIssue = (
    rule_code: string,
    severity: 'error' | 'warning',
    field: string,
    message: string,
    expected_value: string | null = null,
    actual_value: string | null = null
  ) => {
    issues.push({
      id: crypto.randomUUID(),
      document_id: doc.id,
      rule_code,
      severity,
      field,
      message,
      expected_value,
      actual_value,
      resolved: false,
    });
  };

  // 1. Missing required fields check
  if (!extraction.invoice_number || extraction.invoice_number.trim() === '') {
    pushIssue(
      'MISSING_INVOICE_NUMBER',
      'error',
      'invoice_number',
      'Invoice number could not be verified from the document.'
    );
  }
  if (!extraction.invoice_date || extraction.invoice_date.trim() === '') {
    pushIssue(
      'MISSING_INVOICE_DATE',
      'warning',
      'invoice_date',
      'Invoice date is missing.'
    );
  } else if (!isValidIsoDate(extraction.invoice_date)) {
    pushIssue(
      'INVALID_DATE_FORMAT',
      'warning',
      'invoice_date',
      'Invoice date is not in standard YYYY-MM-DD format.',
      'YYYY-MM-DD',
      extraction.invoice_date
    );
  }

  if (!extraction.supplier_name || extraction.supplier_name.trim() === '') {
    pushIssue(
      'MISSING_SUPPLIER',
      'error',
      'supplier_name',
      'Supplier or vendor name is missing.'
    );
  }

  if (extraction.total === null || extraction.total === undefined || Number.isNaN(extraction.total)) {
    pushIssue(
      'MISSING_TOTAL',
      'error',
      'total',
      'Total invoice amount is missing or illegible.'
    );
  }

  if (!extraction.currency || extraction.currency.trim() === '') {
    pushIssue(
      'MISSING_CURRENCY',
      'warning',
      'currency',
      'Currency code (e.g. USD, EUR) is missing.'
    );
  }

  // 2. Numeric validity checks
  if (extraction.subtotal !== null && extraction.subtotal < 0) {
    pushIssue(
      'NEGATIVE_SUBTOTAL',
      'error',
      'subtotal',
      'Subtotal cannot be negative.',
      '>= 0',
      String(extraction.subtotal)
    );
  }
  if (extraction.tax !== null && extraction.tax < 0) {
    pushIssue(
      'NEGATIVE_TAX',
      'error',
      'tax',
      'Tax amount cannot be negative.',
      '>= 0',
      String(extraction.tax)
    );
  }
  if (extraction.total !== null && extraction.total < 0) {
    pushIssue(
      'NEGATIVE_TOTAL',
      'error',
      'total',
      'Total amount cannot be negative.',
      '>= 0',
      String(extraction.total)
    );
  }

  // 3. Line item math consistency
  let lineItemsSum = 0;
  let validLineAmounts = 0;

  (extraction.line_items ?? []).forEach((item, index) => {
    const qty = item.quantity;
    const price = item.unit_price;
    const amt = item.amount;

    if (qty !== null && qty < 0) {
      pushIssue(
        'NEGATIVE_LINE_QUANTITY',
        'error',
        `line_items[${index}].quantity`,
        `Line item #${index + 1} (${item.description ?? 'Untitled'}) has negative quantity.`,
        '>= 0',
        String(qty)
      );
    }
    if (price !== null && price < 0) {
      pushIssue(
        'NEGATIVE_LINE_PRICE',
        'error',
        `line_items[${index}].unit_price`,
        `Line item #${index + 1} (${item.description ?? 'Untitled'}) has negative unit price.`,
        '>= 0',
        String(price)
      );
    }

    if (qty !== null && price !== null && amt !== null) {
      const expectedLine = round2(qty * price);
      if (Math.abs(expectedLine - amt) > NUMERIC_TOLERANCE) {
        pushIssue(
          'LINE_ITEM_MATH_MISMATCH',
          'error',
          `line_items[${index}].amount`,
          `Line item #${index + 1} (${item.description ?? 'Item'}) quantity × unit price does not equal line amount.`,
          expectedLine.toFixed(2),
          amt.toFixed(2)
        );
      }
    }

    if (amt !== null && !Number.isNaN(amt)) {
      lineItemsSum += amt;
      validLineAmounts += 1;
    }
  });

  // 4. Line items sum vs subtotal
  if (validLineAmounts > 0 && extraction.subtotal !== null) {
    const roundedLineSum = round2(lineItemsSum);
    if (Math.abs(roundedLineSum - extraction.subtotal) > NUMERIC_TOLERANCE) {
      pushIssue(
        'LINE_ITEMS_SUBTOTAL_MISMATCH',
        'error',
        'subtotal',
        'Sum of extracted line item amounts does not match invoice subtotal.',
        roundedLineSum.toFixed(2),
        extraction.subtotal.toFixed(2)
      );
    }
  }

  // 5. Subtotal + Tax = Total consistency
  if (extraction.subtotal !== null && extraction.total !== null) {
    const effectiveTax = extraction.tax ?? 0;
    const expectedTotal = round2(extraction.subtotal + effectiveTax);
    if (Math.abs(expectedTotal - extraction.total) > NUMERIC_TOLERANCE) {
      pushIssue(
        'TOTAL_MISMATCH',
        'error',
        'total',
        'Subtotal plus tax does not equal invoice total.',
        expectedTotal.toFixed(2),
        extraction.total.toFixed(2)
      );
    }
  }

  // 6. Low-confidence extraction warnings
  for (const [field, conf] of Object.entries(extraction.confidence ?? {})) {
    if (conf === 'low') {
      pushIssue(
        'LOW_EXTRACTION_CONFIDENCE',
        'warning',
        field,
        `Low AI/OCR confidence detected for field "${field}". Manual verification recommended.`
      );
    }
  }

  // 7. Duplicate detection & PDF-PDF / PDF-Excel cross-verification
  const normInv = normalizeStr(extraction.invoice_number);
  const normSup = normalizeStr(extraction.supplier_name);

  for (const peer of peers) {
    const sameFileHash = peer.file_hash === doc.file_hash;
    const peerInv = normalizeStr(peer.invoice_number);
    const peerSup = normalizeStr(peer.supplier_name);

    const sameInvoiceNumber = normInv.length > 0 && peerInv === normInv;
    const compatibleSupplier =
      normSup.length === 0 || peerSup.length === 0 || normSup === peerSup || normSup.includes(peerSup) || peerSup.includes(normSup);

    if (sameFileHash) {
      pushIssue(
        'DUPLICATE_FILE',
        'warning',
        'file_hash',
        `Exact duplicate file already uploaded (${peer.filename}).`,
        'Unique file',
        peer.filename
      );
      crossVerifications.push({
        id: crypto.randomUUID(),
        source_doc_id: doc.id,
        target_doc_id: peer.document_id,
        match_type: 'duplicate',
        invoice_number: extraction.invoice_number ?? peer.invoice_number ?? 'FILE-HASH',
        status: 'duplicate',
        discrepancies: [],
      });
      continue;
    }

    if (sameInvoiceNumber && compatibleSupplier) {
      const involvesSpreadsheet = doc.doc_type === 'spreadsheet' || peer.doc_type === 'spreadsheet';
      const bothPdfsOrImages = doc.doc_type !== 'spreadsheet' && peer.doc_type !== 'spreadsheet';

      const discrepancies: CrossVerificationDiscrepancy[] = [];
      const compareNumeric = (field: string, a: number | null, b: number | null) => {
        if (a !== null && b !== null && Math.abs(a - b) > NUMERIC_TOLERANCE) {
          discrepancies.push({
            field,
            source_value: a.toFixed(2),
            target_value: b.toFixed(2),
            delta: round2(a - b),
          });
        } else if ((a === null) !== (b === null)) {
          discrepancies.push({
            field,
            source_value: a !== null ? a.toFixed(2) : null,
            target_value: b !== null ? b.toFixed(2) : null,
          });
        }
      };

      compareNumeric('subtotal', extraction.subtotal, peer.subtotal);
      compareNumeric('tax', extraction.tax, peer.tax);
      compareNumeric('total', extraction.total, peer.total);

      if (
        extraction.currency &&
        peer.currency &&
        extraction.currency.trim().toUpperCase() !== peer.currency.trim().toUpperCase()
      ) {
        discrepancies.push({
          field: 'currency',
          source_value: extraction.currency,
          target_value: peer.currency,
        });
      }

      if (
        extraction.invoice_date &&
        peer.invoice_date &&
        extraction.invoice_date.trim() !== peer.invoice_date.trim()
      ) {
        discrepancies.push({
          field: 'invoice_date',
          source_value: extraction.invoice_date,
          target_value: peer.invoice_date,
        });
      }

      if (bothPdfsOrImages) {
        // Flag duplicate invoice between two PDFs/images and record PDF-PDF cross-check
        pushIssue(
          'DUPLICATE_INVOICE',
          discrepancies.length > 0 ? 'error' : 'warning',
          'invoice_number',
          discrepancies.length > 0
            ? `PDF–PDF cross-verification found ${discrepancies.length} discrepancy(s) against ${peer.filename} for invoice ${extraction.invoice_number}.`
            : `Duplicate invoice number ${extraction.invoice_number} also appears in ${peer.filename}.`,
          peer.total !== null ? peer.total.toFixed(2) : null,
          extraction.total !== null ? extraction.total.toFixed(2) : null
        );
      } else if (involvesSpreadsheet && discrepancies.length > 0) {
        pushIssue(
          'CROSS_VERIFICATION_MISMATCH',
          'error',
          discrepancies[0].field,
          `PDF–Excel cross-verification discrepancy against ${peer.filename} for invoice ${extraction.invoice_number}.`,
          discrepancies[0].target_value,
          discrepancies[0].source_value
        );
      }

      crossVerifications.push({
        id: crypto.randomUUID(),
        source_doc_id: doc.id,
        target_doc_id: peer.document_id,
        match_type: involvesSpreadsheet ? 'pdf_excel' : 'pdf_pdf',
        invoice_number: extraction.invoice_number ?? peer.invoice_number ?? 'UNKNOWN',
        status: discrepancies.length > 0 ? 'discrepancy' : 'matched',
        discrepancies,
      });
    }
  }

  const needsReview = issues.some((i) => i.severity === 'error' || i.severity === 'warning');
  return { issues, crossVerifications, needsReview };
}

export function validateAndPersistDocument(
  doc: {
    id: string;
    filename: string;
    doc_type: DocumentKind;
    file_hash: string;
  },
  extraction: Omit<ExtractedInvoice, 'id' | 'document_id' | 'updated_at' | 'manually_corrected'>
): ValidationOutcome {
  const peers = listAllExtractedPeers(doc.id);
  const outcome = evaluateInvoiceRules(doc, extraction, peers);
  replaceValidationIssues(doc.id, outcome.issues);
  replaceCrossVerificationsForDoc(doc.id, outcome.crossVerifications);
  return outcome;
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CrossVerification,
  CrossVerificationDiscrepancy,
  DocumentDetail,
  DocumentKind,
  DocumentStatus,
  DocumentSummary,
  EvaluationReport,
  ExtractedInvoice,
  FieldConfidence,
  LineItem,
  ProcessingEvent,
  SystemMetrics,
  ValidationIssue,
} from '../src/types.ts';

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string | null = null;

function resolveWritableDataDir(): string {
  const preferred = path.resolve(process.cwd(), 'data');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'ledgerlens-data');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

export function getUploadDir(): string {
  const dir = path.join(resolveWritableDataDir(), 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveSafeUploadPath(filename: string): string {
  const baseDir = getUploadDir();
  const safeName = path.basename(filename);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid upload storage path');
  }
  return resolved;
}

export function getDb(customPath?: string): DatabaseSync {
  const targetPath =
    customPath ??
    process.env.LEDGERLENS_DB_PATH ??
    path.join(resolveWritableDataDir(), 'ledgerlens.db');

  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors when switching test DB
    }
  }

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);

  dbInstance = db;
  currentDbPath = targetPath;
  return db;
}

export function resetDbForTests(customPath = ':memory:'): DatabaseSync {
  return getDb(customPath);
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_hash TEXT NOT NULL,
      file_path TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      sheet_names TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'queued',
      error_message TEXT,
      raw_text TEXT,
      processing_ms INTEGER,
      ocr_used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
    CREATE INDEX IF NOT EXISTS idx_documents_hash ON documents(file_hash);
    CREATE INDEX IF NOT EXISTS idx_documents_created ON documents(created_at DESC);

    CREATE TABLE IF NOT EXISTS extracted_invoices (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL UNIQUE,
      invoice_number TEXT,
      invoice_date TEXT,
      supplier_name TEXT,
      customer_name TEXT,
      subtotal REAL,
      tax REAL,
      total REAL,
      currency TEXT,
      line_items TEXT NOT NULL DEFAULT '[]',
      confidence TEXT NOT NULL DEFAULT '{}',
      notes TEXT,
      manually_corrected INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_invoices_number ON extracted_invoices(invoice_number);
    CREATE INDEX IF NOT EXISTS idx_invoices_supplier ON extracted_invoices(supplier_name);

    CREATE TABLE IF NOT EXISTS validation_issues (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      rule_code TEXT NOT NULL,
      severity TEXT NOT NULL,
      field TEXT NOT NULL,
      message TEXT NOT NULL,
      expected_value TEXT,
      actual_value TEXT,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_validation_doc ON validation_issues(document_id);

    CREATE TABLE IF NOT EXISTS cross_verifications (
      id TEXT PRIMARY KEY,
      source_doc_id TEXT NOT NULL,
      target_doc_id TEXT NOT NULL,
      match_type TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      status TEXT NOT NULL,
      discrepancies TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (source_doc_id) REFERENCES documents(id) ON DELETE CASCADE,
      FOREIGN KEY (target_doc_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_cross_source ON cross_verifications(source_doc_id);
    CREATE INDEX IF NOT EXISTS idx_cross_target ON cross_verifications(target_doc_id);

    CREATE TABLE IF NOT EXISTS processing_history (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      status TEXT NOT NULL,
      message TEXT NOT NULL,
      duration_ms INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_history_doc ON processing_history(document_id);

    CREATE TABLE IF NOT EXISTS document_embeddings (
      document_id TEXT PRIMARY KEY,
      embedding TEXT NOT NULL,
      content_summary TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS evaluation_runs (
      id TEXT PRIMARY KEY,
      dataset_size INTEGER NOT NULL,
      success_count INTEGER NOT NULL,
      failure_count INTEGER NOT NULL,
      success_rate REAL NOT NULL,
      failure_rate REAL NOT NULL,
      overall_accuracy REAL NOT NULL,
      avg_processing_ms REAL NOT NULL,
      total_ms INTEGER NOT NULL,
      field_accuracy TEXT NOT NULL,
      results TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

export function insertDocument(doc: {
  id: string;
  filename: string;
  mime_type: string;
  file_size: number;
  file_hash: string;
  file_path: string;
  doc_type: DocumentKind;
  page_count?: number;
  sheet_names?: string[];
  status?: DocumentStatus;
}): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO documents (
      id, filename, mime_type, file_size, file_hash, file_path, doc_type,
      page_count, sheet_names, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    doc.id,
    doc.filename,
    doc.mime_type,
    doc.file_size,
    doc.file_hash,
    doc.file_path,
    doc.doc_type,
    doc.page_count ?? 1,
    JSON.stringify(doc.sheet_names ?? []),
    doc.status ?? 'queued',
    now,
    now
  );
}

export function updateDocumentState(
  id: string,
  fields: {
    status?: DocumentStatus;
    error_message?: string | null;
    raw_text?: string | null;
    page_count?: number;
    sheet_names?: string[];
    processing_ms?: number | null;
    ocr_used?: boolean;
  }
): void {
  const db = getDb();
  const sets: string[] = ['updated_at = ?'];
  const values: Array<string | number | null> = [new Date().toISOString()];

  if (fields.status !== undefined) {
    sets.push('status = ?');
    values.push(fields.status);
  }
  if (fields.error_message !== undefined) {
    sets.push('error_message = ?');
    values.push(fields.error_message);
  }
  if (fields.raw_text !== undefined) {
    sets.push('raw_text = ?');
    values.push(fields.raw_text);
  }
  if (fields.page_count !== undefined) {
    sets.push('page_count = ?');
    values.push(fields.page_count);
  }
  if (fields.sheet_names !== undefined) {
    sets.push('sheet_names = ?');
    values.push(JSON.stringify(fields.sheet_names));
  }
  if (fields.processing_ms !== undefined) {
    sets.push('processing_ms = ?');
    values.push(fields.processing_ms);
  }
  if (fields.ocr_used !== undefined) {
    sets.push('ocr_used = ?');
    values.push(fields.ocr_used ? 1 : 0);
  }

  values.push(id);
  db.prepare(`UPDATE documents SET ${sets.join(', ')} WHERE id = ?`).run(...values);
}

export function addProcessingHistory(entry: {
  id: string;
  document_id: string;
  stage: string;
  status: string;
  message: string;
  duration_ms?: number | null;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO processing_history (id, document_id, stage, status, message, duration_ms, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.id,
    entry.document_id,
    entry.stage,
    entry.status,
    entry.message,
    entry.duration_ms ?? null,
    new Date().toISOString()
  );
}

export function upsertExtraction(extraction: {
  id: string;
  document_id: string;
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  customer_name: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  currency: string | null;
  line_items: LineItem[];
  confidence: Record<string, FieldConfidence>;
  notes: string | null;
  manually_corrected?: boolean;
}): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO extracted_invoices (
      id, document_id, invoice_number, invoice_date, supplier_name, customer_name,
      subtotal, tax, total, currency, line_items, confidence, notes, manually_corrected, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(document_id) DO UPDATE SET
      invoice_number = excluded.invoice_number,
      invoice_date = excluded.invoice_date,
      supplier_name = excluded.supplier_name,
      customer_name = excluded.customer_name,
      subtotal = excluded.subtotal,
      tax = excluded.tax,
      total = excluded.total,
      currency = excluded.currency,
      line_items = excluded.line_items,
      confidence = excluded.confidence,
      notes = excluded.notes,
      manually_corrected = excluded.manually_corrected,
      updated_at = excluded.updated_at`
  ).run(
    extraction.id,
    extraction.document_id,
    extraction.invoice_number,
    extraction.invoice_date,
    extraction.supplier_name,
    extraction.customer_name,
    extraction.subtotal,
    extraction.tax,
    extraction.total,
    extraction.currency,
    JSON.stringify(extraction.line_items ?? []),
    JSON.stringify(extraction.confidence ?? {}),
    extraction.notes,
    extraction.manually_corrected ? 1 : 0,
    now
  );
}

export function replaceValidationIssues(
  documentId: string,
  issues: Array<Omit<ValidationIssue, 'created_at'>>
): void {
  const db = getDb();
  db.prepare(`DELETE FROM validation_issues WHERE document_id = ?`).run(documentId);
  const stmt = db.prepare(
    `INSERT INTO validation_issues (
      id, document_id, rule_code, severity, field, message, expected_value, actual_value, resolved, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const now = new Date().toISOString();
  for (const issue of issues) {
    stmt.run(
      issue.id,
      issue.document_id,
      issue.rule_code,
      issue.severity,
      issue.field,
      issue.message,
      issue.expected_value,
      issue.actual_value,
      issue.resolved ? 1 : 0,
      now
    );
  }
}

export function replaceCrossVerificationsForDoc(
  documentId: string,
  records: Array<Omit<CrossVerification, 'created_at' | 'source_filename' | 'target_filename' | 'source_kind' | 'target_kind'>>
): void {
  const db = getDb();
  db.prepare(
    `DELETE FROM cross_verifications WHERE source_doc_id = ? OR target_doc_id = ?`
  ).run(documentId, documentId);

  const stmt = db.prepare(
    `INSERT INTO cross_verifications (
      id, source_doc_id, target_doc_id, match_type, invoice_number, status, discrepancies, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const now = new Date().toISOString();
  for (const r of records) {
    stmt.run(
      r.id,
      r.source_doc_id,
      r.target_doc_id,
      r.match_type,
      r.invoice_number,
      r.status,
      JSON.stringify(r.discrepancies),
      now
    );
  }
}

export function upsertDocumentEmbedding(
  documentId: string,
  embedding: number[],
  contentSummary: string
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO document_embeddings (document_id, embedding, content_summary, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(document_id) DO UPDATE SET
       embedding = excluded.embedding,
       content_summary = excluded.content_summary,
       updated_at = excluded.updated_at`
  ).run(documentId, JSON.stringify(embedding), contentSummary, new Date().toISOString());
}

export function getAllEmbeddings(): Array<{
  document_id: string;
  embedding: number[];
  content_summary: string;
}> {
  const db = getDb();
  const rows = db
    .prepare(`SELECT document_id, embedding, content_summary FROM document_embeddings`)
    .all() as Array<{ document_id: string; embedding: string; content_summary: string }>;

  return rows.map((row) => ({
    document_id: row.document_id,
    embedding: JSON.parse(row.embedding) as number[],
    content_summary: row.content_summary,
  }));
}

export function listDocuments(filters?: {
  status?: string;
  docType?: string;
  q?: string;
  limit?: number;
}): DocumentSummary[] {
  const db = getDb();
  const where: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.status && filters.status !== 'all') {
    where.push('d.status = ?');
    params.push(filters.status);
  }
  if (filters?.docType && filters.docType !== 'all') {
    where.push('d.doc_type = ?');
    params.push(filters.docType);
  }
  if (filters?.q && filters.q.trim().length > 0) {
    const pattern = `%${filters.q.trim()}%`;
    where.push(
      `(d.filename LIKE ? OR d.raw_text LIKE ? OR e.invoice_number LIKE ? OR e.supplier_name LIKE ? OR e.customer_name LIKE ?)`
    );
    params.push(pattern, pattern, pattern, pattern, pattern);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters?.limit ?? 200, 1), 500);

  const sql = `
    SELECT
      d.id, d.filename, d.mime_type, d.file_size, d.file_hash, d.doc_type,
      d.page_count, d.sheet_names, d.status, d.error_message, d.processing_ms,
      d.ocr_used, d.created_at, d.updated_at,
      e.invoice_number, e.invoice_date, e.supplier_name, e.customer_name,
      e.subtotal, e.tax, e.total, e.currency, e.manually_corrected,
      COALESCE(SUM(CASE WHEN v.resolved = 0 THEN 1 ELSE 0 END), 0) AS issue_count,
      COALESCE(SUM(CASE WHEN v.resolved = 0 AND v.severity = 'error' THEN 1 ELSE 0 END), 0) AS error_count,
      COALESCE(SUM(CASE WHEN v.resolved = 0 AND v.severity = 'warning' THEN 1 ELSE 0 END), 0) AS warning_count
    FROM documents d
    LEFT JOIN extracted_invoices e ON e.document_id = d.id
    LEFT JOIN validation_issues v ON v.document_id = d.id
    ${whereClause}
    GROUP BY d.id
    ORDER BY d.created_at DESC
    LIMIT ?
  `;
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  return rows.map(mapRowToSummary);
}

function mapRowToSummary(row: Record<string, unknown>): DocumentSummary {
  return {
    id: String(row.id),
    filename: String(row.filename),
    mime_type: String(row.mime_type),
    file_size: Number(row.file_size),
    file_hash: String(row.file_hash),
    doc_type: row.doc_type as DocumentKind,
    page_count: Number(row.page_count ?? 1),
    sheet_names: JSON.parse(String(row.sheet_names ?? '[]')) as string[],
    status: row.status as DocumentStatus,
    error_message: row.error_message ? String(row.error_message) : null,
    processing_ms: row.processing_ms !== null && row.processing_ms !== undefined ? Number(row.processing_ms) : null,
    ocr_used: Boolean(row.ocr_used),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    invoice_number: row.invoice_number ? String(row.invoice_number) : null,
    invoice_date: row.invoice_date ? String(row.invoice_date) : null,
    supplier_name: row.supplier_name ? String(row.supplier_name) : null,
    customer_name: row.customer_name ? String(row.customer_name) : null,
    subtotal: row.subtotal !== null && row.subtotal !== undefined ? Number(row.subtotal) : null,
    tax: row.tax !== null && row.tax !== undefined ? Number(row.tax) : null,
    total: row.total !== null && row.total !== undefined ? Number(row.total) : null,
    currency: row.currency ? String(row.currency) : null,
    manually_corrected: Boolean(row.manually_corrected),
    issue_count: Number(row.issue_count ?? 0),
    error_count: Number(row.error_count ?? 0),
    warning_count: Number(row.warning_count ?? 0),
  };
}

export function getDocumentRawRow(id: string): {
  id: string;
  filename: string;
  mime_type: string;
  file_size: number;
  file_hash: string;
  file_path: string;
  doc_type: DocumentKind;
  page_count: number;
  sheet_names: string[];
  status: DocumentStatus;
  error_message: string | null;
  raw_text: string | null;
} | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM documents WHERE id = ?`)
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    filename: String(row.filename),
    mime_type: String(row.mime_type),
    file_size: Number(row.file_size),
    file_hash: String(row.file_hash),
    file_path: String(row.file_path),
    doc_type: row.doc_type as DocumentKind,
    page_count: Number(row.page_count ?? 1),
    sheet_names: JSON.parse(String(row.sheet_names ?? '[]')) as string[],
    status: row.status as DocumentStatus,
    error_message: row.error_message ? String(row.error_message) : null,
    raw_text: row.raw_text ? String(row.raw_text) : null,
  };
}

export function getDocumentDetail(id: string): DocumentDetail | null {
  const db = getDb();
  const docRow = db
    .prepare(
      `SELECT
        d.*,
        e.invoice_number, e.invoice_date, e.supplier_name, e.customer_name,
        e.subtotal, e.tax, e.total, e.currency, e.manually_corrected
      FROM documents d
      LEFT JOIN extracted_invoices e ON e.document_id = d.id
      WHERE d.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!docRow) return null;

  const extractionRow = db
    .prepare(`SELECT * FROM extracted_invoices WHERE document_id = ?`)
    .get(id) as Record<string, unknown> | undefined;

  const extraction: ExtractedInvoice | null = extractionRow
    ? {
        id: String(extractionRow.id),
        document_id: String(extractionRow.document_id),
        invoice_number: extractionRow.invoice_number ? String(extractionRow.invoice_number) : null,
        invoice_date: extractionRow.invoice_date ? String(extractionRow.invoice_date) : null,
        supplier_name: extractionRow.supplier_name ? String(extractionRow.supplier_name) : null,
        customer_name: extractionRow.customer_name ? String(extractionRow.customer_name) : null,
        subtotal:
          extractionRow.subtotal !== null && extractionRow.subtotal !== undefined
            ? Number(extractionRow.subtotal)
            : null,
        tax:
          extractionRow.tax !== null && extractionRow.tax !== undefined
            ? Number(extractionRow.tax)
            : null,
        total:
          extractionRow.total !== null && extractionRow.total !== undefined
            ? Number(extractionRow.total)
            : null,
        currency: extractionRow.currency ? String(extractionRow.currency) : null,
        line_items: JSON.parse(String(extractionRow.line_items ?? '[]')) as LineItem[],
        confidence: JSON.parse(String(extractionRow.confidence ?? '{}')) as Record<
          string,
          FieldConfidence
        >,
        notes: extractionRow.notes ? String(extractionRow.notes) : null,
        manually_corrected: Boolean(extractionRow.manually_corrected),
        updated_at: String(extractionRow.updated_at),
      }
    : null;

  const issueRows = db
    .prepare(`SELECT * FROM validation_issues WHERE document_id = ? ORDER BY severity ASC, created_at ASC`)
    .all(id) as Array<Record<string, unknown>>;

  const issues: ValidationIssue[] = issueRows.map((r) => ({
    id: String(r.id),
    document_id: String(r.document_id),
    rule_code: String(r.rule_code),
    severity: r.severity as 'error' | 'warning',
    field: String(r.field),
    message: String(r.message),
    expected_value: r.expected_value ? String(r.expected_value) : null,
    actual_value: r.actual_value ? String(r.actual_value) : null,
    resolved: Boolean(r.resolved),
    created_at: String(r.created_at),
  }));

  const crossRows = db
    .prepare(
      `SELECT
        c.*,
        sd.filename AS source_filename, sd.doc_type AS source_kind,
        td.filename AS target_filename, td.doc_type AS target_kind
      FROM cross_verifications c
      JOIN documents sd ON sd.id = c.source_doc_id
      JOIN documents td ON td.id = c.target_doc_id
      WHERE c.source_doc_id = ? OR c.target_doc_id = ?
      ORDER BY c.created_at DESC`
    )
    .all(id, id) as Array<Record<string, unknown>>;

  const crossVerifications: CrossVerification[] = crossRows.map((r) => ({
    id: String(r.id),
    source_doc_id: String(r.source_doc_id),
    target_doc_id: String(r.target_doc_id),
    source_filename: String(r.source_filename),
    target_filename: String(r.target_filename),
    source_kind: r.source_kind as DocumentKind,
    target_kind: r.target_kind as DocumentKind,
    match_type: r.match_type as 'pdf_pdf' | 'pdf_excel' | 'duplicate',
    invoice_number: String(r.invoice_number),
    status: r.status as 'matched' | 'discrepancy' | 'duplicate',
    discrepancies: JSON.parse(String(r.discrepancies ?? '[]')) as CrossVerificationDiscrepancy[],
    created_at: String(r.created_at),
  }));

  const historyRows = db
    .prepare(`SELECT * FROM processing_history WHERE document_id = ? ORDER BY created_at ASC`)
    .all(id) as Array<Record<string, unknown>>;

  const history: ProcessingEvent[] = historyRows.map((r) => ({
    id: String(r.id),
    document_id: String(r.document_id),
    stage: String(r.stage),
    status: String(r.status),
    message: String(r.message),
    duration_ms: r.duration_ms !== null && r.duration_ms !== undefined ? Number(r.duration_ms) : null,
    created_at: String(r.created_at),
  }));

  const unresolvedErrors = issues.filter((i) => !i.resolved && i.severity === 'error').length;
  const unresolvedWarnings = issues.filter((i) => !i.resolved && i.severity === 'warning').length;

  const summary = mapRowToSummary({
    ...docRow,
    issue_count: unresolvedErrors + unresolvedWarnings,
    error_count: unresolvedErrors,
    warning_count: unresolvedWarnings,
  });

  return {
    ...summary,
    raw_text: docRow.raw_text ? String(docRow.raw_text) : null,
    extraction,
    issues,
    cross_verifications: crossVerifications,
    history,
  };
}

export function deleteDocument(id: string): boolean {
  const db = getDb();
  const row = db.prepare(`SELECT file_path FROM documents WHERE id = ?`).get(id) as
    | { file_path: string }
    | undefined;
  if (!row) return false;
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(id);
  try {
    if (row.file_path && fs.existsSync(row.file_path)) {
      fs.unlinkSync(row.file_path);
    }
  } catch {
    // non-fatal cleanup error
  }
  return true;
}

export function listAllCrossVerifications(): CrossVerification[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        c.*,
        sd.filename AS source_filename, sd.doc_type AS source_kind,
        td.filename AS target_filename, td.doc_type AS target_kind
      FROM cross_verifications c
      JOIN documents sd ON sd.id = c.source_doc_id
      JOIN documents td ON td.id = c.target_doc_id
      ORDER BY c.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    source_doc_id: String(r.source_doc_id),
    target_doc_id: String(r.target_doc_id),
    source_filename: String(r.source_filename),
    target_filename: String(r.target_filename),
    source_kind: r.source_kind as DocumentKind,
    target_kind: r.target_kind as DocumentKind,
    match_type: r.match_type as 'pdf_pdf' | 'pdf_excel' | 'duplicate',
    invoice_number: String(r.invoice_number),
    status: r.status as 'matched' | 'discrepancy' | 'duplicate',
    discrepancies: JSON.parse(String(r.discrepancies ?? '[]')) as CrossVerificationDiscrepancy[],
    created_at: String(r.created_at),
  }));
}

export function listAllExtractedPeers(excludeDocId: string): Array<{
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
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        d.id AS document_id, d.filename, d.doc_type, d.file_hash,
        e.invoice_number, e.invoice_date, e.supplier_name, e.customer_name,
        e.subtotal, e.tax, e.total, e.currency
      FROM documents d
      LEFT JOIN extracted_invoices e ON e.document_id = d.id
      WHERE d.id != ? AND d.status IN ('completed', 'needs_review')`
    )
    .all(excludeDocId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    document_id: String(r.document_id),
    filename: String(r.filename),
    doc_type: r.doc_type as DocumentKind,
    file_hash: String(r.file_hash),
    invoice_number: r.invoice_number ? String(r.invoice_number) : null,
    invoice_date: r.invoice_date ? String(r.invoice_date) : null,
    supplier_name: r.supplier_name ? String(r.supplier_name) : null,
    customer_name: r.customer_name ? String(r.customer_name) : null,
    subtotal: r.subtotal !== null && r.subtotal !== undefined ? Number(r.subtotal) : null,
    tax: r.tax !== null && r.tax !== undefined ? Number(r.tax) : null,
    total: r.total !== null && r.total !== undefined ? Number(r.total) : null,
    currency: r.currency ? String(r.currency) : null,
  }));
}

export function getSystemMetrics(): SystemMetrics {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queued,
        SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) AS processing,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'needs_review' THEN 1 ELSE 0 END) AS needs_review,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
        AVG(CASE WHEN processing_ms IS NOT NULL THEN processing_ms END) AS avg_ms,
        SUM(CASE WHEN ocr_used = 1 THEN 1 ELSE 0 END) AS ocr_docs,
        SUM(CASE WHEN doc_type = 'pdf' THEN 1 ELSE 0 END) AS pdf_count,
        SUM(CASE WHEN doc_type = 'image' THEN 1 ELSE 0 END) AS image_count,
        SUM(CASE WHEN doc_type = 'spreadsheet' THEN 1 ELSE 0 END) AS spreadsheet_count
      FROM documents`
    )
    .get() as Record<string, number | null>;

  const issueCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM validation_issues WHERE resolved = 0`)
    .get() as { cnt: number };

  const crossRow = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status != 'matched' THEN 1 ELSE 0 END) AS discrepancies
      FROM cross_verifications`
    )
    .get() as { total: number; discrepancies: number | null };

  const breakdownRows = db
    .prepare(
      `SELECT rule_code, COUNT(*) AS count
       FROM validation_issues
       WHERE resolved = 0
       GROUP BY rule_code
       ORDER BY count DESC`
    )
    .all() as Array<{ rule_code: string; count: number }>;

  return {
    total_documents: Number(counts.total ?? 0),
    queued: Number(counts.queued ?? 0),
    processing: Number(counts.processing ?? 0),
    completed: Number(counts.completed ?? 0),
    needs_review: Number(counts.needs_review ?? 0),
    failed: Number(counts.failed ?? 0),
    avg_processing_ms: Math.round(Number(counts.avg_ms ?? 0)),
    ocr_documents: Number(counts.ocr_docs ?? 0),
    total_validation_issues: Number(issueCountRow?.cnt ?? 0),
    cross_verifications_total: Number(crossRow?.total ?? 0),
    cross_verification_discrepancies: Number(crossRow?.discrepancies ?? 0),
    by_type: {
      pdf: Number(counts.pdf_count ?? 0),
      image: Number(counts.image_count ?? 0),
      spreadsheet: Number(counts.spreadsheet_count ?? 0),
    },
    issue_breakdown: breakdownRows.map((r) => ({
      rule_code: r.rule_code,
      count: Number(r.count),
    })),
  };
}

export function saveEvaluationRun(report: EvaluationReport): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO evaluation_runs (
      id, dataset_size, success_count, failure_count, success_rate, failure_rate,
      overall_accuracy, avg_processing_ms, total_ms, field_accuracy, results, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    report.id,
    report.dataset_size,
    report.success_count,
    report.failure_count,
    report.success_rate,
    report.failure_rate,
    report.overall_accuracy,
    report.avg_processing_ms,
    report.total_ms,
    JSON.stringify(report.field_accuracy),
    JSON.stringify(report.results),
    report.created_at
  );
}

export function getLatestEvaluationRun(): EvaluationReport | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM evaluation_runs ORDER BY created_at DESC LIMIT 1`)
    .get() as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: String(row.id),
    dataset_size: Number(row.dataset_size),
    success_count: Number(row.success_count),
    failure_count: Number(row.failure_count),
    success_rate: Number(row.success_rate),
    failure_rate: Number(row.failure_rate),
    overall_accuracy: Number(row.overall_accuracy),
    avg_processing_ms: Number(row.avg_processing_ms),
    total_ms: Number(row.total_ms),
    field_accuracy: JSON.parse(String(row.field_accuracy)),
    results: JSON.parse(String(row.results)),
    created_at: String(row.created_at),
  };
}

export interface GlobalValidationIssueRow extends ValidationIssue {
  filename: string;
  doc_type: DocumentKind;
  doc_status: DocumentStatus;
  invoice_number: string | null;
}

export function listAllValidationIssues(): GlobalValidationIssueRow[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        v.*,
        d.filename, d.doc_type, d.status AS doc_status,
        e.invoice_number
      FROM validation_issues v
      JOIN documents d ON d.id = v.document_id
      LEFT JOIN extracted_invoices e ON e.document_id = v.document_id
      ORDER BY v.resolved ASC, v.severity ASC, v.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    document_id: String(r.document_id),
    rule_code: String(r.rule_code),
    severity: r.severity as 'error' | 'warning',
    field: String(r.field),
    message: String(r.message),
    expected_value: r.expected_value ? String(r.expected_value) : null,
    actual_value: r.actual_value ? String(r.actual_value) : null,
    resolved: Boolean(r.resolved),
    created_at: String(r.created_at),
    filename: String(r.filename),
    doc_type: r.doc_type as DocumentKind,
    doc_status: r.doc_status as DocumentStatus,
    invoice_number: r.invoice_number ? String(r.invoice_number) : null,
  }));
}

export interface GlobalProcessingEventRow extends ProcessingEvent {
  filename: string;
  doc_type: DocumentKind;
}

export function listRecentProcessingHistory(limit = 80): GlobalProcessingEventRow[] {
  const db = getDb();
  const safeLimit = Math.min(Math.max(limit, 1), 250);
  const rows = db
    .prepare(
      `SELECT
        h.*,
        d.filename, d.doc_type
      FROM processing_history h
      JOIN documents d ON d.id = h.document_id
      ORDER BY h.created_at DESC
      LIMIT ?`
    )
    .all(safeLimit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    document_id: String(r.document_id),
    stage: String(r.stage),
    status: String(r.status),
    message: String(r.message),
    duration_ms: r.duration_ms !== null && r.duration_ms !== undefined ? Number(r.duration_ms) : null,
    created_at: String(r.created_at),
    filename: String(r.filename),
    doc_type: r.doc_type as DocumentKind,
  }));
}

export function listIncompleteDocumentIds(): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id FROM documents WHERE status IN ('queued', 'processing') ORDER BY created_at ASC`
    )
    .all() as Array<{ id: string }>;
  return rows.map((r) => String(r.id));
}


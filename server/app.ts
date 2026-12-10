import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { cosineSimilarity, generateTextEmbedding } from './ai.ts';
import {
  addProcessingHistory,
  deleteDocument,
  getAllEmbeddings,
  getDb,
  getDocumentDetail,
  getDocumentRawRow,
  getLatestEvaluationRun,
  getSystemMetrics,
  getUploadDir,
  insertDocument,
  listAllCrossVerifications,
  listAllValidationIssues,
  listDocuments,
  listRecentProcessingHistory,
  resolveSafeUploadPath,
  updateDocumentState,
  upsertExtraction,
} from './db.ts';
import { runLabeledEvaluation } from './evaluator.ts';
import { detectDocumentKind } from './pipeline.ts';
import { documentQueue } from './queue.ts';
import {
  createDigitalInvoicePdf,
  createInvoiceCsv,
  createInvoiceImagePng,
  createMultiSheetXlsx,
} from './sampleGenerator.ts';
import { validateAndPersistDocument } from './validator.ts';

export function createApp(): express.Express {
  getDb();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 50 * 1024 * 1024, // 50MB per document
      files: 20,
    },
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      queue: documentQueue.getStats(),
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  // Upload one or multiple documents (PDF, JPG, PNG, TIFF, XLSX, XLS, CSV)
  app.post('/api/documents/upload', upload.array('files', 20), (req: Request, res: Response) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: 'No files uploaded. Use multipart field name "files".' });
      return;
    }

    const accepted: Array<{ id: string; filename: string; doc_type: string; status: string }> = [];
    const rejected: Array<{ filename: string; error: string }> = [];

    for (const file of files) {
      const originalName = path.basename(file.originalname || 'document');
      try {
        const docType = detectDocumentKind(originalName, file.mimetype);
        const docId = crypto.randomUUID();
        const ext = path.extname(originalName).toLowerCase() || '.bin';
        const safeFilePath = resolveSafeUploadPath(`${docId}${ext}`);
        fs.writeFileSync(safeFilePath, file.buffer);

        const fileHash = crypto.createHash('sha256').update(file.buffer).digest('hex');

        insertDocument({
          id: docId,
          filename: originalName,
          mime_type: file.mimetype || 'application/octet-stream',
          file_size: file.size,
          file_hash: fileHash,
          file_path: safeFilePath,
          doc_type: docType,
          status: 'queued',
        });

        documentQueue.enqueue(docId);
        accepted.push({ id: docId, filename: originalName, doc_type: docType, status: 'queued' });
      } catch (err) {
        rejected.push({
          filename: originalName,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    res.status(accepted.length > 0 ? 202 : 400).json({
      accepted,
      rejected,
    });
  });

  // Load realistic sample documents demonstrating PDF-Excel cross-verification, OCR, and validation flagging
  app.post('/api/documents/seed-samples', async (req: Request, res: Response) => {
    try {
      const requestedKind =
        req.body && typeof req.body === 'object' && typeof (req.body as { kind?: unknown }).kind === 'string'
          ? (req.body as { kind: string }).kind
          : 'all';

      const allSamples: Array<{
        key: string;
        filename: string;
        mime_type: string;
        doc_type: 'pdf' | 'image' | 'spreadsheet';
        buffer: Buffer;
      }> = [
        {
          key: 'pdf',
          filename: 'INV-2026-8841_Northstar_Logistics.pdf',
          mime_type: 'application/pdf',
          doc_type: 'pdf',
          buffer: await createDigitalInvoicePdf({
            invoiceNumber: 'INV-2026-8841',
            invoiceDate: '2026-12-01',
            supplierName: 'Northstar Logistics Corp',
            customerName: 'Meridian Global Retail',
            currency: 'USD',
            items: [
              { description: 'Ocean Freight Container 40ft', quantity: 2, unitPrice: 1850.0, amount: 3700.0 },
              { description: 'Port Handling & Documentation', quantity: 1, unitPrice: 450.0, amount: 450.0 },
            ],
            subtotal: 4150.0,
            tax: 332.0,
            total: 4482.0,
            extraPages: 3,
          }),
        },
        {
          key: 'excel',
          filename: 'AP_Ledger_INV-2026-8841_CrossCheck.xlsx',
          mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          doc_type: 'spreadsheet',
          buffer: createMultiSheetXlsx({
            invoiceNumber: 'INV-2026-8841',
            invoiceDate: '2026-12-01',
            supplierName: 'Northstar Logistics Corp',
            customerName: 'Meridian Global Retail',
            currency: 'USD',
            items: [
              { description: 'Ocean Freight Container 40ft', quantity: 2, unitPrice: 1850.0, amount: 3700.0 },
              { description: 'Port Handling & Documentation', quantity: 1, unitPrice: 450.0, amount: 450.0 },
            ],
            subtotal: 4150.0,
            tax: 332.0,
            total: 4610.0, // Intentional PDF vs Excel cross-verification discrepancy ($4,482 vs $4,610)
          }),
        },
        {
          key: 'png',
          filename: 'Receipt_Scan_Apex_Depot_9902.png',
          mime_type: 'image/png',
          doc_type: 'image',
          buffer: createInvoiceImagePng([
            'INVOICE INV-9902',
            'DATE: 2026-12-03',
            'SUPPLIER: APEX DEPOT INC',
            'CUSTOMER: MERIDIAN RETAIL',
            'CURRENCY: USD',
            'ITEM: THERMAL PAPER QTY 4 PRICE 45.00 AMT 180.00',
            'ITEM: RACK MOUNT KIT QTY 1 PRICE 120.00 AMT 120.00',
            'SUBTOTAL: 300.00',
            'TAX: 24.00',
            'TOTAL: 324.00',
          ]),
        },
        {
          key: 'csv',
          filename: 'Vendor_Batch_INV-2026-7710.csv',
          mime_type: 'text/csv',
          doc_type: 'spreadsheet',
          buffer: createInvoiceCsv({
            invoiceNumber: 'INV-2026-7710',
            invoiceDate: '2026-12-04',
            supplierName: 'Solstice Packaging Ltd',
            customerName: 'Meridian Global Retail',
            currency: 'USD',
            items: [
              { description: 'Corrugated Shipping Boxes 100pk', quantity: 12, unitPrice: 48.5, amount: 582.0 },
              { description: 'Biodegradable Void Fill', quantity: 6, unitPrice: 35.0, amount: 210.0 },
            ],
            subtotal: 792.0,
            tax: 63.36,
            total: 855.36,
          }),
        },
        {
          key: 'corrupt',
          filename: 'Corrupted_Scan_Archive_004.pdf',
          mime_type: 'application/pdf',
          doc_type: 'pdf',
          buffer: Buffer.from('CORRUPTED_BINARY_PAYLOAD_NO_PDF_HEADER', 'utf8'),
        },
      ];

      const samples =
        requestedKind === 'all'
          ? allSamples
          : allSamples.filter((s) => s.key === requestedKind);

      if (samples.length === 0) {
        res.status(400).json({ error: `Unknown sample kind: ${requestedKind}` });
        return;
      }

      const queuedIds: string[] = [];
      for (const sample of samples) {
        const docId = crypto.randomUUID();
        const ext = path.extname(sample.filename).toLowerCase();
        const safePath = resolveSafeUploadPath(`${docId}${ext}`);
        fs.writeFileSync(safePath, sample.buffer);
        const fileHash = crypto.createHash('sha256').update(sample.buffer).digest('hex');

        insertDocument({
          id: docId,
          filename: sample.filename,
          mime_type: sample.mime_type,
          file_size: sample.buffer.length,
          file_hash: fileHash,
          file_path: safePath,
          doc_type: sample.doc_type,
          status: 'queued',
        });
        documentQueue.enqueue(docId);
        queuedIds.push(docId);
      }

      res.status(202).json({ queued: queuedIds.length, documentIds: queuedIds });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Search & list documents (supports keyword filtering & semantic vector similarity)
  app.get('/api/documents', async (req: Request, res: Response) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const docType = typeof req.query.docType === 'string' ? req.query.docType : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const mode = req.query.mode === 'semantic' ? 'semantic' : 'keyword';

      if (mode === 'semantic' && q.length > 0) {
        const allDocs = listDocuments({ status, docType, limit: 250 });
        const embeddings = getAllEmbeddings();
        const vectorMap = new Map(embeddings.map((e) => [e.document_id, e.embedding]));

        let queryVector: number[] = [];
        try {
          queryVector = await generateTextEmbedding(q);
        } catch (err) {
          res.status(503).json({
            error: `Semantic search unavailable: ${err instanceof Error ? err.message : String(err)}`,
          });
          return;
        }

        const qLower = q.toLowerCase();
        const scored = allDocs
          .map((doc) => {
            const vec = vectorMap.get(doc.id);
            const semanticScore = vec ? cosineSimilarity(queryVector, vec) : 0;
            const lexicalBoost =
              doc.filename.toLowerCase().includes(qLower) ||
              (doc.supplier_name ?? '').toLowerCase().includes(qLower) ||
              (doc.invoice_number ?? '').toLowerCase().includes(qLower)
                ? 0.15
                : 0;
            return {
              ...doc,
              similarity_score: Number((semanticScore + lexicalBoost).toFixed(4)),
            };
          })
          .filter((d) => (d.similarity_score ?? 0) > 0.25)
          .sort((a, b) => (b.similarity_score ?? 0) - (a.similarity_score ?? 0));

        res.json({ mode: 'semantic', documents: scored });
        return;
      }

      const documents = listDocuments({ status, docType, q });
      res.json({ mode: 'keyword', documents });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/documents/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const detail = getDocumentDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json(detail);
  });

  // Safe inline file preview for PDF / PNG / JPG in AI Extraction Review
  app.get('/api/documents/:id/file', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const row = getDocumentRawRow(id);
    if (!row) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const baseDir = getUploadDir();
    const resolved = path.resolve(row.file_path);
    if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Stored document file not available' });
      return;
    }

    const ext = path.extname(row.filename).toLowerCase();
    const previewMime =
      ext === '.pdf'
        ? 'application/pdf'
        : ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : null;

    if (!previewMime) {
      res.status(415).json({ error: 'Inline visual preview is available for PDF, PNG, and JPG files.' });
      return;
    }

    res.setHeader('Content-Type', previewMime);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  app.get('/api/documents/:id/status', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const row = getDocumentRawRow(id);
    if (!row) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({
      id: row.id,
      status: row.status,
      error_message: row.error_message,
      page_count: row.page_count,
    });
  });

  // Manual correction of extracted invoice fields + automatic re-validation
  app.patch('/api/documents/:id/extraction', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const doc = getDocumentRawRow(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const toStrOrNull = (val: unknown): string | null => {
      if (val === null || val === undefined) return null;
      const s = String(val).trim();
      return s.length > 0 ? s : null;
    };
    const toNumOrNull = (val: unknown): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const n = Number(val);
      if (!Number.isFinite(n)) {
        throw new Error('Numeric field contains an invalid number.');
      }
      return n;
    };

    try {
      const existing = getDocumentDetail(id)?.extraction;
      const rawItems = Array.isArray(body.line_items)
        ? body.line_items
        : existing?.line_items ?? [];

      const lineItems = rawItems.map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          description: toStrOrNull(obj.description),
          quantity: toNumOrNull(obj.quantity),
          unit_price: toNumOrNull(obj.unit_price),
          amount: toNumOrNull(obj.amount),
        };
      });

      const updatedPayload = {
        invoice_number:
          'invoice_number' in body ? toStrOrNull(body.invoice_number) : existing?.invoice_number ?? null,
        invoice_date:
          'invoice_date' in body ? toStrOrNull(body.invoice_date) : existing?.invoice_date ?? null,
        supplier_name:
          'supplier_name' in body ? toStrOrNull(body.supplier_name) : existing?.supplier_name ?? null,
        customer_name:
          'customer_name' in body ? toStrOrNull(body.customer_name) : existing?.customer_name ?? null,
        subtotal: 'subtotal' in body ? toNumOrNull(body.subtotal) : existing?.subtotal ?? null,
        tax: 'tax' in body ? toNumOrNull(body.tax) : existing?.tax ?? null,
        total: 'total' in body ? toNumOrNull(body.total) : existing?.total ?? null,
        currency: 'currency' in body ? toStrOrNull(body.currency) : existing?.currency ?? null,
        line_items: lineItems,
        confidence: existing?.confidence ?? {},
        notes: 'notes' in body ? toStrOrNull(body.notes) : existing?.notes ?? null,
      };

      upsertExtraction({
        id: existing?.id ?? crypto.randomUUID(),
        document_id: id,
        ...updatedPayload,
        manually_corrected: true,
      });

      const validation = validateAndPersistDocument(
        {
          id: doc.id,
          filename: doc.filename,
          doc_type: doc.doc_type,
          file_hash: doc.file_hash,
        },
        updatedPayload
      );

      const newStatus = validation.needsReview ? 'needs_review' : 'completed';
      updateDocumentState(id, { status: newStatus });

      addProcessingHistory({
        id: crypto.randomUUID(),
        document_id: id,
        stage: 'manual_correction',
        status: newStatus,
        message: `Manual review saved; re-validated with ${validation.issues.length} remaining issue(s)`,
      });

      res.json(getDocumentDetail(id));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Reprocess failed or flagged document
  app.post('/api/documents/:id/reprocess', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const doc = getDocumentRawRow(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    documentQueue.enqueue(id);
    res.status(202).json({ id, status: 'queued' });
  });

  app.delete('/api/documents/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const removed = deleteDocument(id);
    if (!removed) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ deleted: true, id });
  });

  app.get('/api/cross-verifications', (_req: Request, res: Response) => {
    res.json({ items: listAllCrossVerifications() });
  });

  app.get('/api/validation-issues', (_req: Request, res: Response) => {
    res.json({ items: listAllValidationIssues() });
  });

  app.get('/api/processing-history', (req: Request, res: Response) => {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 80;
    res.json({ items: listRecentProcessingHistory(Number.isFinite(limit) ? limit : 80) });
  });

  app.get('/api/metrics', (_req: Request, res: Response) => {
    res.json(getSystemMetrics());
  });

  app.get('/api/evaluation/latest', (_req: Request, res: Response) => {
    const report = getLatestEvaluationRun();
    res.json({ report });
  });

  app.post('/api/evaluation/run', async (_req: Request, res: Response) => {
    try {
      const report = await runLabeledEvaluation();
      res.json({ report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Ensure unmatched /api/* routes return JSON instead of falling through to SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Ensure Express / Multer / JSON-parser errors on /api/* return JSON instead of default HTML error pages
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const statusCandidate =
      err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
        ? err.status
        : err && typeof err === 'object' && 'statusCode' in err && typeof err.statusCode === 'number'
        ? err.statusCode
        : 500;
    const status = statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  return app;
}

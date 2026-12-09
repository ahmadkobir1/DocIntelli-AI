# LedgerLens — AI-Powered Document Intelligence System

LedgerLens is a full-stack financial document intelligence platform built with React, TypeScript, Express, SQLite (`node:sqlite` WAL), and the Google GenAI SDK (`@google/genai`). It automates ingestion, OCR, structured invoice extraction, arithmetic & cross-document validation, background job processing, and hybrid keyword + semantic search.

## Architecture Overview

```
+-----------------------+       Multipart Upload / REST       +------------------------------+
|  React + Tailwind UI  | <---------------------------------> |  Express REST API (server.ts)|
|  - Multi-file Upload  |                                     |  - Multer Ingestion          |
|  - Live Job Polling   |                                     |  - Search (Keyword/Semantic) |
|  - Manual Review Form |                                     |  - Manual Correction & Retry |
|  - Cross-Verification |                                     +--------------+---------------+
|  - Live Eval Metrics  |                                                    |
+-----------------------+                                                    v
                                                              +------------------------------+
                                                              |  Async Background Worker Pool|
                                                              |  (Concurrency = 3 + Retries) |
                                                              +--------------+---------------+
                                                                             |
         +-------------------------------------------------------------------+
         |                                  |                                |
         v                                  v                                v
+------------------+             +---------------------+          +---------------------+
| PDF / Image /    |             | Gemini AI Engine    |          | Validation & Cross- |
| Spreadsheet Parse|             | - gemini-4-hydrogen |          | Check Engine        |
| - unpdf (25-pg   | ----------> |   (JSON + Vision    | -------> | - Line-item math    |
|   chunks)        |             |    OCR, strict null)|          | - Subtotal+Tax=Total|
| - pdf-lib        |             | - gemini-embedding-2|          | - PDF-PDF duplicates|
| - utif2 + pngjs  |             |   (Vector Search)   |          | - PDF-Excel match   |
| - xlsx (SheetJS) |             +---------------------+          +----------+----------+
+------------------+                                                         |
                                                                             v
                                                              +------------------------------+
                                                              | SQLite (WAL) + Vector Store  |
                                                              | - documents                  |
                                                              | - extracted_invoices         |
                                                              | - validation_issues          |
                                                              | - cross_verifications        |
                                                              | - processing_history         |
                                                              | - document_embeddings        |
                                                              | - evaluation_runs            |
                                                              +------------------------------+
```

## Database Schema

1. `documents` — Document metadata (`id`, `filename`, `mime_type`, `file_size`, `file_hash`, `doc_type`, `page_count`, `sheet_names`, `status`, `error_message`, `raw_text`, `processing_ms`, `ocr_used`, `created_at`, `updated_at`).
2. `extracted_invoices` — Normalized JSON fields (`invoice_number`, `invoice_date`, `supplier_name`, `customer_name`, `subtotal`, `tax`, `total`, `currency`, `line_items`, `confidence`, `notes`, `manually_corrected`).
3. `validation_issues` — Flagged discrepancies (`rule_code`, `severity`, `field`, `message`, `expected_value`, `actual_value`, `resolved`).
4. `cross_verifications` — Cross-document comparisons (`source_doc_id`, `target_doc_id`, `match_type`, `invoice_number`, `status`, `discrepancies`).
5. `processing_history` — Stage-by-stage audit log (`stage`, `status`, `message`, `duration_ms`, `created_at`).
6. `document_embeddings` — Stored embedding vectors from `gemini-embedding-2` for cosine-similarity semantic search.
7. `evaluation_runs` — Historical benchmark metrics from labeled ground-truth dataset runs.

## Setup & Running Locally

1. Ensure Node.js `>= 22.14` is installed.
2. Configure `GEMINI_API_KEY` in the environment (or AI Studio Secrets panel).
3. Install dependencies and start the development server:
   ```bash
   npm install
   npm run dev
   ```
4. Run automated unit & integration tests:
   ```bash
   npm test
   ```
5. Run the labeled dataset benchmark evaluation:
   ```bash
   npm run evaluate
   ```

## AI Extraction Prompt & Anti-Hallucination Design

LedgerLens enforces strict structured JSON extraction using `responseSchema` and the following system prompt:
- Never invent, guess, or fabricate values not explicitly present in the document.
- Never auto-correct arithmetic errors during extraction so downstream validation rules catch real discrepancies.
- Return `null` and `"missing"` / `"low"` confidence for illegible or absent fields.

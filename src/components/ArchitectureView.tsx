export function ArchitectureView() {
  const endpoints = [
    ['POST', '/api/documents/upload', 'Upload up to 20 PDF, JPG, PNG, TIFF, XLSX, XLS, or CSV files and enqueue background jobs'],
    ['POST', '/api/documents/seed-samples', 'Generate and queue a sample financial batch demonstrating PDF–Excel reconciliation & OCR'],
    ['GET', '/api/documents', 'Search documents via keyword filtering or semantic vector search (?mode=semantic&q=...)'],
    ['GET', '/api/documents/:id', 'Fetch document metadata, extracted invoice JSON, validation issues, cross-checks, and history'],
    ['GET', '/api/documents/:id/status', 'Lightweight job status polling endpoint'],
    ['PATCH', '/api/documents/:id/extraction', 'Save manual corrections and automatically re-run validation & cross-verification rules'],
    ['POST', '/api/documents/:id/reprocess', 'Re-enqueue a failed or flagged document for fresh OCR/AI extraction'],
    ['GET', '/api/cross-verifications', 'List all PDF–PDF, PDF–Spreadsheet, and duplicate file reconciliation results'],
    ['POST', '/api/evaluation/run', 'Execute labeled ground-truth dataset benchmark and persist measured metrics'],
  ];

  const tables = [
    ['documents', 'id, filename, mime_type, file_size, file_hash, doc_type, page_count, sheet_names, status, raw_text, processing_ms, ocr_used'],
    ['extracted_invoices', 'id, document_id, invoice_number, invoice_date, supplier_name, customer_name, subtotal, tax, total, currency, line_items, confidence, manually_corrected'],
    ['validation_issues', 'id, document_id, rule_code, severity, field, message, expected_value, actual_value, resolved'],
    ['cross_verifications', 'id, source_doc_id, target_doc_id, match_type, invoice_number, status, discrepancies'],
    ['processing_history', 'id, document_id, stage, status, message, duration_ms, created_at'],
    ['document_embeddings', 'document_id, embedding (768/3072-dim vector), content_summary'],
    ['evaluation_runs', 'id, dataset_size, success_rate, failure_rate, overall_accuracy, avg_processing_ms, field_accuracy, results'],
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          System Architecture & REST API Reference
        </h2>
        <p className="text-sm text-slate-600 mt-0.5">
          End-to-end processing pipeline, relational SQLite + vector schema, and backend endpoints.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="text-xs font-mono text-blue-700">01. Ingestion & Parsing</div>
          <h3 className="text-sm font-semibold text-slate-900">Multi-Format Pipeline</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Validates magic bytes, extracts digital PDFs in 25-page streaming chunks (scaling to 1000+ pages), converts multi-page TIFFs via UTIF2/PNGJS, parses multi-sheet XLSX/XLS/CSV with SheetJS, and routes scanned PDFs/images to multimodal Gemini OCR.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="text-xs font-mono text-blue-700">02. AI & Validation</div>
          <h3 className="text-sm font-semibold text-slate-900">Anti-Hallucination & Math Checks</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Strict schema-enforced extraction returns null for illegible values rather than guessing. Downstream rules verify line-item math, subtotal + tax = total, missing fields, duplicate invoices, and PDF–PDF / PDF–Excel cross-verification.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="text-xs font-mono text-blue-700">03. Queue & Semantic Search</div>
          <h3 className="text-sm font-semibold text-slate-900">Async Worker Pool & Vectors</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Concurrent background queue processes uploads asynchronously with exponential backoff retries. Semantic search embeds documents and queries via Gemini Embeddings and ranks cosine similarity alongside keyword filtering.
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
          REST API Endpoints
        </div>
        <table className="w-full text-xs">
          <tbody className="divide-y divide-slate-200">
            {endpoints.map(([method, route, desc]) => (
              <tr key={route + method}>
                <td className="px-4 py-2.5 font-mono font-semibold text-blue-700 w-20">{method}</td>
                <td className="px-4 py-2.5 font-mono text-slate-900 w-72">{route}</td>
                <td className="px-4 py-2.5 text-slate-600">{desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
          Database Schema (SQLite WAL + Vector Embeddings)
        </div>
        <table className="w-full text-xs">
          <tbody className="divide-y divide-slate-200">
            {tables.map(([table, columns]) => (
              <tr key={table}>
                <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 w-48 align-top">
                  {table}
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-600">{columns}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

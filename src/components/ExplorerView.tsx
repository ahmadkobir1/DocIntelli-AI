import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { DocumentKind, DocumentStatus, DocumentSummary } from '../types';

interface ExplorerViewProps {
  documents: DocumentSummary[];
  loading: boolean;
  searchQuery: string;
  statusFilter: 'all' | DocumentStatus;
  typeFilter: 'all' | DocumentKind;
  onSearchChange: (q: string) => void;
  onStatusChange: (status: 'all' | DocumentStatus) => void;
  onTypeChange: (kind: 'all' | DocumentKind) => void;
  onInspectDocument: (docId: string) => void;
  onReprocessDocument: (docId: string) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onGoUpload: () => void;
}

const PAGE_SIZE = 10;

export function ExplorerView({
  documents,
  loading,
  searchQuery,
  statusFilter,
  typeFilter,
  onSearchChange,
  onStatusChange,
  onTypeChange,
  onInspectDocument,
  onReprocessDocument,
  onDeleteDocument,
  onGoUpload,
}: ExplorerViewProps) {
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(documents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pagedDocs = documents.slice(startIdx, startIdx + PAGE_SIZE);

  const renderFormatBadge = (doc: DocumentSummary) => {
    const ext = doc.filename.split('.').pop()?.toUpperCase() || doc.doc_type.toUpperCase();
    const cls =
      doc.doc_type === 'pdf'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : doc.doc_type === 'spreadsheet'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-blue-50 text-blue-700 border-blue-200';
    return (
      <span className={`px-2 py-0.5 text-[10px] font-mono font-semibold border rounded ${cls}`}>
        {ext}
      </span>
    );
  };

  const renderStatus = (doc: DocumentSummary) => {
    if (doc.status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Success
        </span>
      );
    }
    if (doc.status === 'needs_review') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
          <AlertCircle className="w-3.5 h-3.5" />
          Needs Review ({doc.issue_count})
        </span>
      );
    }
    if (doc.status === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
          <AlertCircle className="w-3.5 h-3.5" />
          Error
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        {doc.status === 'processing' ? 'Processing' : 'Queued'}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Document Explorer</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Browse, filter, inspect, and manage all uploaded documents.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoUpload}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          + Upload Documents
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="flex-1 flex items-center gap-2">
          <div className="relative flex-1 max-w-xl">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setPage(1);
                onSearchChange(e.target.value);
              }}
              placeholder="Search documents by invoice number, supplier, or text..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by document type"
            value={typeFilter}
            onChange={(e) => {
              setPage(1);
              onTypeChange(e.target.value as 'all' | DocumentKind);
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
          >
            <option value="all">All Types</option>
            <option value="pdf">PDF</option>
            <option value="image">Images (JPG/PNG/TIFF)</option>
            <option value="spreadsheet">Spreadsheets (XLSX/XLS/CSV)</option>
          </select>

          <select
            aria-label="Filter by document status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              onStatusChange(e.target.value as 'all' | DocumentStatus);
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
          >
            <option value="all">All Status</option>
            <option value="completed">Success</option>
            <option value="needs_review">Needs Review</option>
            <option value="failed">Error / Failed</option>
            <option value="queued">Queued</option>
            <option value="processing">Processing</option>
          </select>
        </div>
      </div>

      {/* Main Document Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading documents...</div>
        ) : documents.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900">No documents found</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Upload invoices, scanned receipts, or Excel/CSV spreadsheets to populate the document explorer.
            </p>
            <button
              type="button"
              onClick={onGoUpload}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Go to Document Upload
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3 w-12">#</th>
                    <th className="text-left font-semibold px-4 py-3">Document Name</th>
                    <th className="text-left font-semibold px-4 py-3">Type</th>
                    <th className="text-left font-semibold px-4 py-3">Invoice #</th>
                    <th className="text-right font-semibold px-4 py-3">Total</th>
                    <th className="text-left font-semibold px-4 py-3">Status</th>
                    <th className="text-left font-semibold px-4 py-3">Processed At</th>
                    <th className="text-right font-semibold px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedDocs.map((doc, idx) => (
                    <tr
                      key={doc.id}
                      onClick={() => onInspectDocument(doc.id)}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-400">
                        {startIdx + idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-slate-900 truncate max-w-[240px]">
                          {doc.filename}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                          {doc.supplier_name ?? `${doc.page_count} page(s)`}
                        </div>
                      </td>
                      <td className="px-4 py-3">{renderFormatBadge(doc)}</td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-800 whitespace-nowrap">
                        {doc.invoice_number ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono tabular-nums font-medium text-right text-slate-900 whitespace-nowrap">
                        {doc.total !== null
                          ? `${doc.currency ? `${doc.currency} ` : ''}${doc.total.toFixed(2)}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderStatus(doc)}</td>
                      <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(doc.updated_at).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspectDocument(doc.id)}
                            title="Review extraction"
                            className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onReprocessDocument(doc.id)}
                            title="Reprocess job"
                            className="p-1.5 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 rounded transition-colors"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteDocument(doc.id)}
                            title="Delete document"
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span className="tabular-nums">
                Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, documents.length)} of{' '}
                {documents.length} documents
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2.5 font-mono tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

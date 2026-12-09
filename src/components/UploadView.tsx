import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import type { DocumentSummary } from '../types';

interface UploadViewProps {
  documents: DocumentSummary[];
  uploading: boolean;
  seeding: boolean;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onSeedSample: (kind: 'all' | 'pdf' | 'excel' | 'csv' | 'png') => Promise<void>;
  onInspectDocument: (docId: string) => void;
  onViewAllDocuments: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadView({
  documents,
  uploading,
  seeding,
  onUploadFiles,
  onSeedSample,
  onInspectDocument,
  onViewAllDocuments,
}: UploadViewProps) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const recentUploads = documents.slice(0, 8);

  const renderTypeTag = (doc: DocumentSummary) => {
    const ext = doc.filename.split('.').pop()?.toUpperCase() || doc.doc_type.toUpperCase();
    const color =
      doc.doc_type === 'pdf'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : doc.doc_type === 'spreadsheet'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-blue-50 text-blue-700 border-blue-200';
    return (
      <span className={`px-2 py-0.5 text-[10px] font-mono font-semibold border rounded ${color}`}>
        {ext}
      </span>
    );
  };

  const renderStatusIcon = (doc: DocumentSummary) => {
    if (doc.status === 'completed') {
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
    }
    if (doc.status === 'needs_review') {
      return <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />;
    }
    if (doc.status === 'failed') {
      return <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />;
    }
    return <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Upload Documents</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Upload multiple files. Supports PDF, JPG, PNG, TIFF, XLSX, XLS, and CSV.
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Dropzone + Uploaded Queue */}
        <div className="lg:col-span-8 space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files) {
                void onUploadFiles(e.dataTransfer.files);
              }
            }}
            className={`bg-white border-2 border-dashed rounded-xl p-10 text-center transition-colors ${
              dragOver
                ? 'border-blue-600 bg-blue-50/50'
                : 'border-blue-300/80 hover:border-blue-500'
            }`}
          >
            <div className="w-16 h-16 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
              <CloudUpload className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">Drag &amp; Drop Files Here</h2>
            <p className="text-xs text-slate-400 my-1.5">or</p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="mt-1 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 transition-colors"
            >
              {uploading ? 'Uploading Files...' : 'Browse Files'}
            </button>
            <p className="text-xs text-slate-500 mt-4">
              Supported: PDF, JPG, PNG, TIFF, XLSX, XLS, CSV · Max Size: 50MB per file
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Uploaded Files ({documents.length})
              </h3>
              <button
                type="button"
                onClick={onViewAllDocuments}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                View All in Explorer →
              </button>
            </div>

            {recentUploads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No files uploaded yet. Drop files above or use Quick Upload on the right.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentUploads.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onInspectDocument(doc.id)}
                    className="w-full px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {renderTypeTag(doc)}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {doc.filename}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {doc.invoice_number ? `Invoice ${doc.invoice_number} · ` : ''}
                          {doc.status === 'completed'
                            ? 'Verified Clean'
                            : doc.status === 'needs_review'
                            ? `${doc.issue_count} validation issue(s)`
                            : doc.status === 'failed'
                            ? doc.error_message ?? 'Processing failed'
                            : 'Background OCR & AI extraction running'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {formatBytes(doc.file_size)}
                      </span>
                      {renderStatusIcon(doc)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Quick Upload Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Quick Upload</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Generate real sample financial files and queue them for live AI extraction.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeedSample('pdf')}
              className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <FileText className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Sample Invoice PDF (Multi-page)</span>
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeedSample('excel')}
              className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Sample Excel Ledger (XLSX)</span>
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeedSample('csv')}
              className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-teal-600 shrink-0" />
              <span>Sample CSV Batch Export</span>
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeedSample('png')}
              className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <ImageIcon className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Sample Scanned Receipt (PNG OCR)</span>
            </button>
          </div>

          <button
            type="button"
            disabled={seeding}
            onClick={() => void onSeedSample('all')}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 transition-colors"
          >
            {seeding ? 'Queuing Samples...' : 'Upload Full Sample Batch'}
          </button>
        </div>
      </div>
    </div>
  );
}

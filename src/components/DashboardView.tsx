import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  GitCompare,
  Play,
  Search,
  Upload,
} from 'lucide-react';
import type { DocumentSummary, SystemMetrics } from '../types';

interface DashboardViewProps {
  metrics: SystemMetrics | null;
  documents: DocumentSummary[];
  onNavigate: (
    screen: 'upload' | 'explorer' | 'review' | 'validation' | 'compare' | 'search' | 'settings'
  ) => void;
  onInspectDocument: (docId: string) => void;
  onRunEvaluation: () => void;
}

export function DashboardView({
  metrics,
  documents,
  onNavigate,
  onInspectDocument,
  onRunEvaluation,
}: DashboardViewProps) {
  const total = metrics?.total_documents ?? documents.length;
  const completed = metrics?.completed ?? 0;
  const processingOrReview = (metrics?.needs_review ?? 0) + (metrics?.processing ?? 0) + (metrics?.queued ?? 0);
  const failed = metrics?.failed ?? 0;

  const successRate = total > 0 ? Math.round((completed / total) * 100) : 0;
  const reviewRate = total > 0 ? Math.round((processingOrReview / total) * 100) : 0;
  const failRate = total > 0 ? Math.round((failed / total) * 100) : 0;

  const pdfCount = metrics?.by_type.pdf ?? 0;
  const imageCount = metrics?.by_type.image ?? 0;
  const sheetCount = metrics?.by_type.spreadsheet ?? 0;
  const typeTotal = Math.max(pdfCount + imageCount + sheetCount, 1);

  const pdfPct = Math.round((pdfCount / typeTotal) * 100);
  const imgPct = Math.round((imageCount / typeTotal) * 100);
  const sheetPct = Math.max(0, 100 - pdfPct - imgPct);

  // Build real timeline series grouped by day (or fallback slots when empty)
  const dayBuckets = new Map<string, { label: string; success: number; review: number; failed: number }>();
  const orderedDocs = [...documents].reverse();
  for (const d of orderedDocs) {
    const dt = new Date(d.created_at);
    const key = dt.toISOString().slice(0, 10);
    const label = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const entry = dayBuckets.get(key) ?? { label, success: 0, review: 0, failed: 0 };
    if (d.status === 'completed') entry.success += 1;
    else if (d.status === 'failed') entry.failed += 1;
    else entry.review += 1;
    dayBuckets.set(key, entry);
  }
  const series = Array.from(dayBuckets.values()).slice(-7);
  const chartPoints =
    series.length > 0
      ? series
      : [
          { label: 'Today', success: 0, review: 0, failed: 0 },
        ];

  const maxVal = Math.max(
    1,
    ...chartPoints.map((p) => Math.max(p.success, p.review, p.failed))
  );

  // SVG Donut math
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const pdfLen = total > 0 ? (pdfCount / typeTotal) * circumference : 0;
  const imgLen = total > 0 ? (imageCount / typeTotal) * circumference : 0;
  const sheetLen = total > 0 ? (sheetCount / typeTotal) * circumference : 0;

  const recentDocs = documents.slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-slate-900">Dashboard</h1>
        <div className="text-xs text-slate-500 font-mono tabular-nums">
          Avg Processing Latency: {metrics?.avg_processing_ms ?? 0} ms · OCR Docs: {metrics?.ocr_documents ?? 0}
        </div>
      </div>

      {/* Top 4 Colored KPI Cards (Screen 3) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('explorer')}
          className="text-left rounded-xl p-5 text-white bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] shadow-sm hover:brightness-105 transition-all"
        >
          <div className="flex items-start justify-between">
            <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-3xl font-bold font-mono tabular-nums">{total}</div>
              <div className="text-xs text-blue-100 mt-0.5">Total Documents</div>
              <div className="text-[11px] text-blue-200 mt-1">
                {pdfCount} PDF · {imageCount} Img · {sheetCount} Sheet
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('explorer')}
          className="text-left rounded-xl p-5 text-white bg-gradient-to-br from-[#16A34A] to-[#15803D] shadow-sm hover:brightness-105 transition-all"
        >
          <div className="flex items-start justify-between">
            <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-3xl font-bold font-mono tabular-nums">{completed}</div>
              <div className="text-xs text-emerald-100 mt-0.5">Verified Clean</div>
              <div className="text-[11px] text-emerald-100/90 mt-1 font-mono tabular-nums">
                {successRate}% pass rate
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('validation')}
          className="text-left rounded-xl p-5 text-white bg-gradient-to-br from-[#F59E0B] to-[#D97706] shadow-sm hover:brightness-105 transition-all"
        >
          <div className="flex items-start justify-between">
            <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-3xl font-bold font-mono tabular-nums">
                {processingOrReview}
              </div>
              <div className="text-xs text-amber-50 mt-0.5">Review / Active</div>
              <div className="text-[11px] text-amber-100 mt-1 font-mono tabular-nums">
                {reviewRate}% of volume
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('validation')}
          className="text-left rounded-xl p-5 text-white bg-gradient-to-br from-[#EF4444] to-[#DC2626] shadow-sm hover:brightness-105 transition-all"
        >
          <div className="flex items-start justify-between">
            <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-3xl font-bold font-mono tabular-nums">{failed}</div>
              <div className="text-xs text-red-100 mt-0.5">Failed Jobs</div>
              <div className="text-[11px] text-red-100/90 mt-1 font-mono tabular-nums">
                {failRate}% failure · {metrics?.total_validation_issues ?? 0} flags
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* Middle Row: Processing Overview Chart + Document Types Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Processing Overview</h2>
              <p className="text-xs text-slate-500">Live document outcomes grouped by ingestion date</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                Verified
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                Review
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
                Failed
              </span>
            </div>
          </div>

          <div className="h-52 flex items-end gap-4 pt-4 px-2 border-b border-slate-200">
            {chartPoints.map((pt) => (
              <div key={pt.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                <div className="w-full flex items-end justify-center gap-1.5 h-40">
                  <div
                    title={`Verified: ${pt.success}`}
                    className="w-4 bg-emerald-600 rounded-t transition-all"
                    style={{ height: `${Math.max(4, Math.round((pt.success / maxVal) * 140))}px` }}
                  />
                  <div
                    title={`Review: ${pt.review}`}
                    className="w-4 bg-amber-500 rounded-t transition-all"
                    style={{ height: `${Math.max(4, Math.round((pt.review / maxVal) * 140))}px` }}
                  />
                  <div
                    title={`Failed: ${pt.failed}`}
                    className="w-4 bg-red-600 rounded-t transition-all"
                    style={{ height: `${Math.max(4, Math.round((pt.failed / maxVal) * 140))}px` }}
                  />
                </div>
                <span className="text-[11px] font-mono text-slate-500 pb-1.5">{pt.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Document Types</h2>
            <p className="text-xs text-slate-500">Format distribution across repository</p>
          </div>

          <div className="flex items-center justify-around gap-4 my-4">
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="16"
                />
                {total > 0 && (
                  <>
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth="16"
                      strokeDasharray={`${pdfLen} ${circumference}`}
                      strokeDashoffset={0}
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke="#16A34A"
                      strokeWidth="16"
                      strokeDasharray={`${imgLen} ${circumference}`}
                      strokeDashoffset={-pdfLen}
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="16"
                      strokeDasharray={`${sheetLen} ${circumference}`}
                      strokeDashoffset={-(pdfLen + imgLen)}
                    />
                  </>
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {total}
                </span>
                <span className="text-[11px] text-slate-500">Total</span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-6">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" />
                  PDF
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {total > 0 ? `${pdfPct}%` : '0%'} ({pdfCount})
                </span>
              </div>
              <div className="flex items-center justify-between gap-6">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                  Images
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {total > 0 ? `${imgPct}%` : '0%'} ({imageCount})
                </span>
              </div>
              <div className="flex items-center justify-between gap-6">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                  Excel / CSV
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {total > 0 ? `${sheetPct}%` : '0%'} ({sheetCount})
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Activity + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              View All →
            </button>
          </div>
          {recentDocs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No processed documents yet. Upload files or run the sample batch to populate activity.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onInspectDocument(doc.id)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 rounded uppercase shrink-0">
                      {doc.doc_type}
                    </span>
                    <span className="text-xs font-medium text-slate-900 truncate">
                      {doc.filename}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    <span
                      className={
                        doc.status === 'completed'
                          ? 'text-emerald-700 font-medium'
                          : doc.status === 'needs_review'
                          ? 'text-amber-700 font-medium'
                          : doc.status === 'failed'
                          ? 'text-red-700 font-medium'
                          : 'text-blue-700 font-medium'
                      }
                    >
                      {doc.status === 'completed'
                        ? 'Processed Successfully'
                        : doc.status === 'needs_review'
                        ? 'Needs Review'
                        : doc.status === 'failed'
                        ? 'Failed'
                        : 'Processing'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {new Date(doc.updated_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Quick Actions</h2>
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="w-full px-4 py-2.5 flex items-center gap-3 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <Upload className="w-4 h-4" />
              Upload Documents
            </button>
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="w-full px-4 py-2.5 flex items-center gap-3 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
            >
              <Search className="w-4 h-4 text-blue-600" />
              Search Documents (Keyword &amp; Semantic)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="w-full px-4 py-2.5 flex items-center gap-3 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
            >
              <GitCompare className="w-4 h-4 text-emerald-600" />
              PDF vs Excel Cross-Verification
            </button>
            <button
              type="button"
              onClick={onRunEvaluation}
              className="w-full px-4 py-2.5 flex items-center gap-3 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
            >
              <Play className="w-4 h-4 text-amber-600" />
              Run Benchmark Evaluation Suite
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

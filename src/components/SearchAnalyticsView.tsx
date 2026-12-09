import { useState } from 'react';
import { Search } from 'lucide-react';
import { EvaluationView } from './EvaluationView';
import type { DocumentSummary, EvaluationReport, SystemMetrics } from '../types';

interface SearchAnalyticsViewProps {
  documents: DocumentSummary[];
  metrics: SystemMetrics | null;
  searchQuery: string;
  searchMode: 'keyword' | 'semantic';
  onSearchChange: (q: string) => void;
  onModeChange: (mode: 'keyword' | 'semantic') => void;
  onInspectDocument: (docId: string) => void;
  evaluationReport: EvaluationReport | null;
  runningEval: boolean;
  evalError: string | null;
  onRunEvaluation: () => Promise<void>;
}

export function SearchAnalyticsView({
  documents,
  metrics,
  searchQuery,
  searchMode,
  onSearchChange,
  onModeChange,
  onInspectDocument,
  evaluationReport,
  runningEval,
  evalError,
  onRunEvaluation,
}: SearchAnalyticsViewProps) {
  const [activeTab, setActiveTab] = useState<'search' | 'evaluation'>('search');

  const pdfSuccess = documents.filter((d) => d.doc_type === 'pdf' && d.status === 'completed').length;
  const pdfOther = documents.filter((d) => d.doc_type === 'pdf' && d.status !== 'completed').length;
  const imgSuccess = documents.filter((d) => d.doc_type === 'image' && d.status === 'completed').length;
  const imgOther = documents.filter((d) => d.doc_type === 'image' && d.status !== 'completed').length;
  const sheetSuccess = documents.filter((d) => d.doc_type === 'spreadsheet' && d.status === 'completed').length;
  const sheetOther = documents.filter((d) => d.doc_type === 'spreadsheet' && d.status !== 'completed').length;

  const groups = [
    { label: 'PDF', success: pdfSuccess, flagged: pdfOther },
    { label: 'Image', success: imgSuccess, flagged: imgOther },
    { label: 'Excel / CSV', success: sheetSuccess, flagged: sheetOther },
  ];
  const maxBar = Math.max(1, ...groups.map((g) => Math.max(g.success, g.flagged)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Search &amp; Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Hybrid keyword filtering, Gemini embedding semantic search, and labeled benchmark analytics.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setActiveTab('search');
              onModeChange('keyword');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'search' && searchMode === 'keyword'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Keyword Search
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('search');
              onModeChange('semantic');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'search' && searchMode === 'semantic'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semantic Search
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('evaluation')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'evaluation'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Analytics &amp; Evaluation
          </button>
        </div>
      </div>

      {activeTab === 'search' ? (
        <div className="space-y-5">
          {/* Search Input Row */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={
                  searchMode === 'semantic'
                    ? 'Ask semantically (e.g., "ocean freight container logistics" or "packaging supplies")...'
                    : 'Search invoice number, supplier name, amount, or raw text...'
                }
                className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="px-4 py-2.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg flex items-center justify-center shrink-0">
              Mode: {searchMode === 'semantic' ? 'Vector Cosine (gemini-embedding-2)' : 'SQL Keyword'}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Search Results Table */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Search Results ({documents.length})
                </h2>
                <span className="text-xs text-slate-500">Click any row to open review</span>
              </div>

              {documents.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  {searchQuery
                    ? 'No matching documents found for your query.'
                    : 'Enter a keyword or semantic query above, or browse all indexed records.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="text-left font-semibold px-4 py-2.5">Invoice #</th>
                        <th className="text-left font-semibold px-4 py-2.5">Supplier / File</th>
                        <th className="text-right font-semibold px-4 py-2.5">Total</th>
                        {searchMode === 'semantic' && (
                          <th className="text-right font-semibold px-4 py-2.5">Similarity</th>
                        )}
                        <th className="text-left font-semibold px-4 py-2.5">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {documents.map((doc) => (
                        <tr
                          key={doc.id}
                          onClick={() => onInspectDocument(doc.id)}
                          className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-2.5 font-mono font-semibold text-blue-700 whitespace-nowrap">
                            {doc.invoice_number ?? '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900 truncate max-w-[200px]">
                              {doc.supplier_name ?? doc.filename}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                              {doc.filename}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                            {doc.total !== null
                              ? `${doc.currency ? `${doc.currency} ` : ''}${doc.total.toFixed(2)}`
                              : '—'}
                          </td>
                          {searchMode === 'semantic' && (
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-blue-700">
                              {doc.similarity_score !== undefined
                                ? `${(doc.similarity_score * 100).toFixed(0)}%`
                                : '—'}
                            </td>
                          )}
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {doc.invoice_date ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Right Analytics Overview Chart matching Screen 8 */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Analytics Overview</h2>
                  <p className="text-xs text-slate-500">Clean vs flagged documents by format</p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                    Success
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
                    Review/Fail
                  </span>
                </div>
              </div>

              <div className="h-48 flex items-end justify-around gap-4 border-b border-slate-200 px-3 pt-4">
                {groups.map((g) => (
                  <div key={g.label} className="flex flex-col items-center gap-2 h-full justify-end">
                    <div className="flex items-end gap-2 h-36">
                      <div
                        title={`Success: ${g.success}`}
                        className="w-7 bg-emerald-600 rounded-t transition-all"
                        style={{
                          height: `${Math.max(4, Math.round((g.success / maxBar) * 130))}px`,
                        }}
                      />
                      <div
                        title={`Review/Fail: ${g.flagged}`}
                        className="w-7 bg-red-600 rounded-t transition-all"
                        style={{
                          height: `${Math.max(4, Math.round((g.flagged / maxBar) * 130))}px`,
                        }}
                      />
                    </div>
                    <span className="text-xs font-medium text-slate-600 pb-1.5">{g.label}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Avg Processing Time</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {metrics?.avg_processing_ms ?? 0} ms
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Cross-Checks</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {metrics?.cross_verifications_total ?? 0}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <EvaluationView
          report={evaluationReport}
          running={runningEval}
          error={evalError}
          onRunEvaluation={onRunEvaluation}
        />
      )}
    </div>
  );
}

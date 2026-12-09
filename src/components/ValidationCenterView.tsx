import { useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { GlobalValidationIssue, SystemMetrics } from '../types';

interface ValidationCenterViewProps {
  issues: GlobalValidationIssue[];
  metrics: SystemMetrics | null;
  onInspectDocument: (docId: string) => void;
}

type ValidationFilter = 'all' | 'error' | 'warning' | 'duplicates' | 'inconsistencies';

export function ValidationCenterView({
  issues,
  metrics,
  onInspectDocument,
}: ValidationCenterViewProps) {
  const [filter, setFilter] = useState<ValidationFilter>('all');

  const unresolved = issues.filter((i) => !i.resolved);
  const errorCount = unresolved.filter((i) => i.severity === 'error').length;
  const warningCount = unresolved.filter((i) => i.severity === 'warning').length;
  const duplicateCount = unresolved.filter((i) =>
    i.rule_code.includes('DUPLICATE')
  ).length;
  const mismatchCount = unresolved.filter(
    (i) =>
      i.rule_code.includes('MISMATCH') ||
      i.rule_code.includes('CROSS_VERIFICATION')
  ).length;

  const totalDocs = metrics?.total_documents ?? 0;
  const cleanDocs = metrics?.completed ?? 0;
  const accuracyRate = totalDocs > 0 ? ((cleanDocs / totalDocs) * 100).toFixed(1) : '100.0';

  const filtered = unresolved.filter((item) => {
    if (filter === 'error') return item.severity === 'error';
    if (filter === 'warning') return item.severity === 'warning';
    if (filter === 'duplicates') return item.rule_code.includes('DUPLICATE');
    if (filter === 'inconsistencies')
      return (
        item.rule_code.includes('MISMATCH') ||
        item.rule_code.includes('CROSS_VERIFICATION')
      );
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Validation Center</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Audit missing fields, arithmetic mismatches, duplicate invoices, and cross-verification discrepancies.
        </p>
      </div>

      {/* Top 3 Summary Cards matching Screen 6 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl p-5 bg-red-50/80 border border-red-200 flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-red-900">
              {errorCount}
            </div>
            <div className="text-xs font-medium text-red-700">Validation Errors</div>
          </div>
        </div>

        <div className="rounded-xl p-5 bg-amber-50/80 border border-amber-200 flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-900">
              {warningCount}
            </div>
            <div className="text-xs font-medium text-amber-800">Warnings</div>
          </div>
        </div>

        <div className="rounded-xl p-5 bg-emerald-50/80 border border-emerald-200 flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-900">
              {accuracyRate}%
            </div>
            <div className="text-xs font-medium text-emerald-700">Clean Pass Rate</div>
          </div>
        </div>
      </div>

      {/* Tabs matching Screen 6 */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All (${unresolved.length})`],
              ['error', `Errors (${errorCount})`],
              ['warning', `Warnings (${warningCount})`],
              ['duplicates', `Duplicates (${duplicateCount})`],
              ['inconsistencies', `Inconsistencies (${mismatchCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                filter === key
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-900">No unresolved validation issues</p>
            <p className="text-xs text-slate-500">
              All documents in this category passed financial verification checks cleanly.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-4 py-3 w-12">#</th>
                  <th className="text-left font-semibold px-4 py-3">Invoice / File</th>
                  <th className="text-left font-semibold px-4 py-3">Issue Type</th>
                  <th className="text-left font-semibold px-4 py-3">Details</th>
                  <th className="text-left font-semibold px-4 py-3">Severity</th>
                  <th className="text-right font-semibold px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((issue, idx) => (
                  <tr key={issue.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-mono font-semibold text-slate-900">
                        {issue.invoice_number ?? 'Unassigned'}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {issue.filename}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-blue-700">{issue.rule_code}</div>
                      <div className="text-[11px] font-mono text-slate-500">{issue.field}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 max-w-md">
                      <div>{issue.message}</div>
                      {(issue.expected_value || issue.actual_value) && (
                        <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                          Expected: {issue.expected_value ?? '—'} · Actual:{' '}
                          {issue.actual_value ?? '—'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                      {issue.severity === 'error' ? (
                        <span className="text-red-700">Open Error</span>
                      ) : (
                        <span className="text-amber-700">Review</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectDocument(issue.document_id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 rounded-md transition-colors"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

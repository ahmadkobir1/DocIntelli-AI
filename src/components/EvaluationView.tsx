import { Play } from 'lucide-react';
import type { EvaluationReport } from '../types';

interface EvaluationViewProps {
  report: EvaluationReport | null;
  running: boolean;
  error: string | null;
  onRunEvaluation: () => Promise<void>;
}

export function EvaluationView({
  report,
  running,
  error,
  onRunEvaluation,
}: EvaluationViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Labeled Dataset Evaluation & Benchmark
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Executes the live pipeline against a 7-document ground-truth suite (multi-page PDF, XLSX, CSV, PNG OCR, TIFF OCR, arithmetic mismatch, and corrupted PDF) and measures actual accuracy and latency.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRunEvaluation()}
          disabled={running}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          {running ? 'Running Live Benchmark...' : 'Run Benchmark Suite'}
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-md border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      {!report && !running ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No evaluation run recorded yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click "Run Benchmark Suite" to measure real field-level extraction accuracy, processing latency, success rate, and failure detection rate.
          </p>
        </div>
      ) : null}

      {report && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-4">
              <div className="text-xs text-slate-500">Field Extraction Accuracy</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {(report.overall_accuracy * 100).toFixed(1)}%
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500">Document Success Rate</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
                {(report.success_rate * 100).toFixed(1)}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {report.success_count} / {report.dataset_size} passed
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500">Pipeline Failure Rate</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {(report.failure_rate * 100).toFixed(1)}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {report.failure_count} failed expectations
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500">Avg Processing Time</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {report.avg_processing_ms} ms
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Total batch: {report.total_ms} ms
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Per-Field Accuracy</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.entries(report.field_accuracy).map(([field, score]) => (
                <div key={field} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-700">{field}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {(score * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${Math.round(score * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Sample File</th>
                  <th className="text-left font-medium px-4 py-2.5">Type</th>
                  <th className="text-left font-medium px-4 py-2.5">Expected</th>
                  <th className="text-left font-medium px-4 py-2.5">Actual</th>
                  <th className="text-right font-medium px-4 py-2.5">Field Accuracy</th>
                  <th className="text-right font-medium px-4 py-2.5">Latency</th>
                  <th className="text-left font-medium px-4 py-2.5">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.results.map((r) => (
                  <tr key={r.sample_id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 text-xs font-mono text-slate-900">{r.filename}</td>
                    <td className="px-4 py-2.5 text-xs uppercase font-mono text-slate-600">
                      {r.doc_type}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{r.expected_status}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-900">{r.actual_status}</td>
                    <td className="px-4 py-2.5 text-xs text-right font-mono tabular-nums">
                      {(r.field_accuracy * 100).toFixed(0)}%
                    </td>
                    <td className="px-4 py-2.5 text-xs text-right font-mono tabular-nums text-slate-600">
                      {r.processing_ms} ms
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium">
                      {r.success ? (
                        <span className="text-emerald-700">Pass</span>
                      ) : (
                        <span className="text-red-700">Fail</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

import type { GlobalProcessingEvent } from '../types';

interface SystemLogsViewProps {
  events: GlobalProcessingEvent[];
  onInspectDocument: (docId: string) => void;
}

export function SystemLogsView({ events, onInspectDocument }: SystemLogsViewProps) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">System Processing Logs</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Real-time audit history of ingestion, OCR, AI extraction, validation, and manual corrections.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {events.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No processing events recorded yet. Upload documents to view stage-by-stage execution logs.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-4 py-2.5">Timestamp</th>
                  <th className="text-left font-semibold px-4 py-2.5">Document</th>
                  <th className="text-left font-semibold px-4 py-2.5">Stage</th>
                  <th className="text-left font-semibold px-4 py-2.5">Status</th>
                  <th className="text-left font-semibold px-4 py-2.5">Details</th>
                  <th className="text-right font-semibold px-4 py-2.5">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onInspectDocument(ev.document_id)}
                        className="font-medium text-blue-700 hover:underline truncate max-w-[200px] block"
                      >
                        {ev.filename}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-800 whitespace-nowrap">
                      {ev.stage}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium">
                      <span
                        className={
                          ev.status === 'failed'
                            ? 'text-red-700'
                            : ev.status === 'needs_review' || ev.status === 'warning'
                            ? 'text-amber-700'
                            : ev.status === 'completed'
                            ? 'text-emerald-700'
                            : 'text-blue-700'
                        }
                      >
                        {ev.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{ev.message}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {ev.duration_ms !== null ? `${ev.duration_ms} ms` : '—'}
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

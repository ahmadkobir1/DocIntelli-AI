import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileText } from 'lucide-react';
import { fetchJson } from '../lib/api';
import type { CrossVerification, DocumentDetail } from '../types';

interface CompareViewProps {
  items: CrossVerification[];
  onInspectDocument: (docId: string) => void;
}

export function CompareView({ items, onInspectDocument }: CompareViewProps) {
  const [selectedPairId, setSelectedPairId] = useState<string | null>(null);
  const [sourceDetail, setSourceDetail] = useState<DocumentDetail | null>(null);
  const [targetDetail, setTargetDetail] = useState<DocumentDetail | null>(null);
  const [loadingPair, setLoadingPair] = useState(false);

  const activePair =
    items.find((i) => i.id === selectedPairId) ?? (items.length > 0 ? items[0] : null);

  useEffect(() => {
    if (!activePair) {
      setSourceDetail(null);
      setTargetDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingPair(true);
    Promise.all([
      fetchJson<DocumentDetail>(`/api/documents/${encodeURIComponent(activePair.source_doc_id)}`).catch(
        () => null
      ),
      fetchJson<DocumentDetail>(`/api/documents/${encodeURIComponent(activePair.target_doc_id)}`).catch(
        () => null
      ),
    ])
      .then(([src, tgt]) => {
        if (!cancelled) {
          setSourceDetail(src);
          setTargetDetail(tgt);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPair(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activePair?.id, activePair?.source_doc_id, activePair?.target_doc_id]);

  const renderDocCard = (
    detail: DocumentDetail | null,
    fallbackName: string | undefined,
    fallbackId: string,
    isSpreadsheet: boolean,
    discrepancyFields: Set<string>
  ) => {
    const ext = detail?.extraction;
    const headerBg = isSpreadsheet
      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
      : 'bg-rose-50 border-rose-200 text-rose-900';

    const formatNum = (n: number | null | undefined) =>
      n !== null && n !== undefined ? `$${n.toFixed(2)}` : '—';

    return (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex-1 min-w-0">
        <div className={`px-4 py-3 border-b flex items-center justify-between gap-3 ${headerBg}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {isSpreadsheet ? (
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
            ) : (
              <FileText className="w-5 h-5 text-rose-700 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-bold">
                {isSpreadsheet ? 'Spreadsheet Data' : 'PDF / Image Data'}
              </div>
              <div className="text-[11px] truncate opacity-80">
                {detail?.filename ?? fallbackName ?? fallbackId}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onInspectDocument(fallbackId)}
            className="px-2.5 py-1 text-[11px] font-medium bg-white/90 border border-slate-200 rounded text-slate-800 hover:bg-white shrink-0"
          >
            Inspect
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-medium px-3 py-2">Item</th>
                  <th className="text-right font-medium px-2 py-2">Qty</th>
                  <th className="text-right font-medium px-2 py-2">Unit Price</th>
                  <th className="text-right font-medium px-3 py-2">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!ext || ext.line_items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                      {loadingPair ? 'Loading line items...' : 'No line items extracted'}
                    </td>
                  </tr>
                ) : (
                  ext.line_items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 text-slate-800">{item.description ?? '—'}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700">
                        {item.quantity ?? '—'}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700">
                        {formatNum(item.unit_price)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatNum(item.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="space-y-1.5 text-xs border-t border-slate-100 pt-3">
            <div
              className={`flex justify-between px-2 py-1 rounded ${
                discrepancyFields.has('subtotal') ? 'bg-red-50 text-red-800 font-semibold' : 'text-slate-700'
              }`}
            >
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatNum(ext?.subtotal)}</span>
            </div>
            <div
              className={`flex justify-between px-2 py-1 rounded ${
                discrepancyFields.has('tax') ? 'bg-red-50 text-red-800 font-semibold' : 'text-slate-700'
              }`}
            >
              <span>Tax</span>
              <span className="font-mono tabular-nums">{formatNum(ext?.tax)}</span>
            </div>
            <div
              className={`flex justify-between px-2 py-1.5 rounded font-semibold ${
                discrepancyFields.has('total')
                  ? 'bg-red-100 text-red-900'
                  : 'bg-slate-50 text-slate-900'
              }`}
            >
              <span>Total</span>
              <span className="font-mono tabular-nums">{formatNum(ext?.total)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const discrepancySet = new Set(activePair?.discrepancies.map((d) => d.field) ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">PDF vs Excel &amp; Cross-Document Comparison</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Side-by-side verification across PDF invoices, scanned receipts, and Excel/CSV ledgers.
          </p>
        </div>

        {items.length > 0 && (
          <select
            aria-label="Select comparison pair"
            value={activePair?.id ?? ''}
            onChange={(e) => setSelectedPairId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 max-w-md"
          >
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.invoice_number} · {item.source_filename} ↔ {item.target_filename} ({item.status})
              </option>
            ))}
          </select>
        )}
      </div>

      {!activePair ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">No comparison pairs detected yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Upload matching PDF invoices and Excel/CSV files (or load the sample batch from Upload Documents) to compare line items and totals side by side.
          </p>
        </div>
      ) : (
        <>
          {/* Side-by-Side Comparison Stage matching Screen 7 */}
          <div className="flex flex-col lg:flex-row items-stretch gap-4">
            {renderDocCard(
              sourceDetail,
              activePair.source_filename,
              activePair.source_doc_id,
              activePair.source_kind === 'spreadsheet',
              discrepancySet
            )}

            <div className="flex items-center justify-center shrink-0 py-2">
              <div className="w-11 h-11 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                VS
              </div>
            </div>

            {renderDocCard(
              targetDetail,
              activePair.target_filename,
              activePair.target_doc_id,
              activePair.target_kind === 'spreadsheet',
              discrepancySet
            )}
          </div>

          {/* Bottom Match / Discrepancy Banner */}
          {activePair.status === 'matched' ? (
            <div className="px-5 py-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center justify-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              Data Matched Successfully for Invoice {activePair.invoice_number}
            </div>
          ) : (
            <div className="px-5 py-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {activePair.status === 'duplicate'
                  ? `Duplicate Detected for Invoice ${activePair.invoice_number}`
                  : `Cross-Verification Discrepancy Detected for Invoice ${activePair.invoice_number}`}
              </div>
              {activePair.discrepancies.map((d, i) => (
                <div key={i} className="font-mono tabular-nums pl-6">
                  • Field <strong>{d.field}</strong>: Source = {d.source_value ?? 'null'} vs Target ={' '}
                  {d.target_value ?? 'null'}
                  {d.delta !== undefined ? ` (Delta: ${d.delta.toFixed(2)})` : ''}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

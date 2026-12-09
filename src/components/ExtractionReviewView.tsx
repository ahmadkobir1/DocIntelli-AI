import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { DocumentDetail, DocumentSummary, LineItem } from '../types';

interface ExtractionReviewViewProps {
  documents: DocumentSummary[];
  detail: DocumentDetail | null;
  loading: boolean;
  onSelectDocument: (id: string) => void;
  onSaveCorrection: (
    id: string,
    payload: {
      invoice_number: string | null;
      invoice_date: string | null;
      supplier_name: string | null;
      customer_name: string | null;
      subtotal: number | null;
      tax: number | null;
      total: number | null;
      currency: string | null;
      line_items: LineItem[];
      notes: string | null;
    }
  ) => Promise<void>;
  onReprocess: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function ExtractionReviewView({
  documents,
  detail,
  loading,
  onSelectDocument,
  onSaveCorrection,
  onReprocess,
  onDelete,
}: ExtractionReviewViewProps) {
  const [rightTab, setRightTab] = useState<'extracted' | 'raw' | 'history'>('extracted');
  const [leftView, setLeftView] = useState<'visual' | 'text'>('visual');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [subtotal, setSubtotal] = useState('');
  const [tax, setTax] = useState('');
  const [total, setTotal] = useState('');
  const [currency, setCurrency] = useState('');
  const [notes, setNotes] = useState('');
  const [lineItems, setLineItems] = useState<LineItem[]>([]);

  useEffect(() => {
    if (!detail?.extraction) {
      setInvoiceNumber('');
      setInvoiceDate('');
      setSupplierName('');
      setCustomerName('');
      setSubtotal('');
      setTax('');
      setTotal('');
      setCurrency('');
      setNotes('');
      setLineItems([]);
      return;
    }
    const e = detail.extraction;
    setInvoiceNumber(e.invoice_number ?? '');
    setInvoiceDate(e.invoice_date ?? '');
    setSupplierName(e.supplier_name ?? '');
    setCustomerName(e.customer_name ?? '');
    setSubtotal(e.subtotal !== null ? String(e.subtotal) : '');
    setTax(e.tax !== null ? String(e.tax) : '');
    setTotal(e.total !== null ? String(e.total) : '');
    setCurrency(e.currency ?? '');
    setNotes(e.notes ?? '');
    setLineItems(e.line_items ?? []);
    setSaveNotice(null);
    setSaveError(null);
  }, [detail]);

  const handleExportJson = () => {
    if (!detail) return;
    const blob = new Blob([JSON.stringify(detail.extraction ?? detail, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${detail.filename.replace(/\.[^.]+$/, '')}_extracted.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    setSaveNotice(null);
    setSaveError(null);
    try {
      await onSaveCorrection(detail.id, {
        invoice_number: invoiceNumber.trim() || null,
        invoice_date: invoiceDate.trim() || null,
        supplier_name: supplierName.trim() || null,
        customer_name: customerName.trim() || null,
        subtotal: subtotal.trim() === '' ? null : Number(subtotal),
        tax: tax.trim() === '' ? null : Number(tax),
        total: total.trim() === '' ? null : Number(total),
        currency: currency.trim() || null,
        line_items: lineItems,
        notes: notes.trim() || null,
      });
      setSaveNotice('Saved corrections and re-ran validation rules.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const updateLineItem = (index: number, field: keyof LineItem, value: string) => {
    setLineItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'description') return { ...item, description: value || null };
        return { ...item, [field]: value.trim() === '' ? null : Number(value) };
      })
    );
  };

  const ext = detail?.filename.split('.').pop()?.toLowerCase() ?? '';
  const supportsVisualPreview =
    detail && (ext === 'pdf' || ext === 'png' || ext === 'jpg' || ext === 'jpeg') && detail.status !== 'failed';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold text-slate-900">AI Extraction Review</h1>
          {documents.length > 0 && (
            <select
              aria-label="Select document to review"
              value={detail?.id ?? ''}
              onChange={(e) => {
                if (e.target.value) onSelectDocument(e.target.value);
              }}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 max-w-xs focus:outline-none focus:border-blue-600"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename} ({d.status})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {detail && (
            <>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => void onReprocess(detail.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reprocess
              </button>
              <button
                type="button"
                onClick={() => void onDelete(detail.id)}
                aria-label="Delete document"
                className="p-2 text-slate-500 hover:text-red-600 bg-white border border-slate-200 hover:bg-red-50 rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {!detail && !loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">No document selected for review</p>
          <p className="text-xs text-slate-500">
            Upload a document or select one from Document Explorer to inspect its visual preview and extracted fields.
          </p>
        </div>
      )}

      {loading && !detail && (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-slate-500">
          Loading extraction details...
        </div>
      )}

      {detail && (
        <>
          {/* Status Banner matching Screen 5 */}
          {detail.status === 'completed' && (
            <div className="px-4 py-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Extraction completed and validated cleanly. Review fields or adjust line items below if needed.
              </span>
            </div>
          )}
          {detail.status === 'needs_review' && (
            <div className="px-4 py-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {detail.issues.length} validation finding(s) detected. Correct any mismatched values below and click Approve &amp; Save.
              </span>
            </div>
          )}
          {detail.status === 'failed' && (
            <div className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>Pipeline Failure: {detail.error_message ?? 'Unknown error'}</span>
              </div>
              <button
                type="button"
                onClick={() => void onReprocess(detail.id)}
                className="px-3 py-1 text-xs font-semibold bg-white border border-red-200 rounded text-red-700 hover:bg-red-100 shrink-0"
              >
                Retry Job
              </button>
            </div>
          )}

          {/* Split Two-Pane Preview + Editable Extraction */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left Document Preview */}
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 truncate">
                  {detail.filename}
                </span>
                <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-md shrink-0">
                  <button
                    type="button"
                    onClick={() => setLeftView('visual')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                      leftView === 'visual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Document View
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftView('text')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                      leftView === 'text' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Parsed Text
                  </button>
                </div>
              </div>

              <div className="p-4 bg-slate-100 min-h-[520px] flex flex-col">
                {leftView === 'visual' && supportsVisualPreview ? (
                  ext === 'pdf' ? (
                    <iframe
                      title={detail.filename}
                      src={`/api/documents/${encodeURIComponent(detail.id)}/file`}
                      className="w-full h-[520px] bg-white border border-slate-200 rounded-lg"
                    />
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-lg p-3 flex items-center justify-center min-h-[520px]">
                      <img
                        src={`/api/documents/${encodeURIComponent(detail.id)}/file`}
                        alt={detail.filename}
                        className="max-w-full max-h-[500px] object-contain"
                      />
                    </div>
                  )
                ) : (
                  <pre className="flex-1 p-4 text-xs font-mono bg-white border border-slate-200 rounded-lg whitespace-pre-wrap break-words text-slate-800 max-h-[520px] overflow-y-auto">
                    {detail.raw_text || 'No extracted text available for this file.'}
                  </pre>
                )}
              </div>
            </div>

            {/* Right Extracted Information & Validation */}
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-md">
                  {(
                    [
                      ['extracted', 'Extracted Information'],
                      ['raw', 'Raw Text / OCR'],
                      ['history', `Audit Log (${detail.history.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRightTab(key)}
                      className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        rightTab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {detail.processing_ms ? `${detail.processing_ms} ms` : ''}
                </span>
              </div>

              <div className="p-5 space-y-5">
                {rightTab === 'extracted' && (
                  <>
                    {detail.issues.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold text-slate-900">
                          Validation Findings ({detail.issues.length})
                        </h3>
                        <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                          {detail.issues.map((issue) => (
                            <div key={issue.id} className="p-3 text-xs space-y-1">
                              <div className="flex items-center justify-between">
                                <span
                                  className={`font-semibold ${
                                    issue.severity === 'error' ? 'text-red-700' : 'text-amber-700'
                                  }`}
                                >
                                  {issue.severity.toUpperCase()} · {issue.rule_code}
                                </span>
                                <span className="font-mono text-slate-500">{issue.field}</span>
                              </div>
                              <p className="text-slate-700">{issue.message}</p>
                              {(issue.expected_value || issue.actual_value) && (
                                <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                  Expected: {issue.expected_value ?? '—'} · Actual: {issue.actual_value ?? '—'}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleSave} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Invoice Number</span>
                          <input
                            type="text"
                            value={invoiceNumber}
                            onChange={(e) => setInvoiceNumber(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Invoice Date</span>
                          <input
                            type="text"
                            value={invoiceDate}
                            onChange={(e) => setInvoiceDate(e.target.value)}
                            placeholder="YYYY-MM-DD"
                            className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Supplier Name</span>
                          <input
                            type="text"
                            value={supplierName}
                            onChange={(e) => setSupplierName(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Customer Name</span>
                          <input
                            type="text"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Subtotal</span>
                          <input
                            type="number"
                            step="0.01"
                            value={subtotal}
                            onChange={(e) => setSubtotal(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Tax</span>
                          <input
                            type="number"
                            step="0.01"
                            value={tax}
                            onChange={(e) => setTax(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Total</span>
                          <input
                            type="number"
                            step="0.01"
                            value={total}
                            onChange={(e) => setTotal(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-600">Currency</span>
                          <input
                            type="text"
                            value={currency}
                            onChange={(e) => setCurrency(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-900">
                            Line Items ({lineItems.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLineItems((prev) => [
                                ...prev,
                                { description: '', quantity: 1, unit_price: 0, amount: 0 },
                              ])
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Row
                          </button>
                        </div>

                        <div className="border border-slate-200 rounded-lg overflow-hidden">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <tr>
                                <th className="text-left font-medium px-3 py-2">Item</th>
                                <th className="text-right font-medium px-2 py-2 w-16">Qty</th>
                                <th className="text-right font-medium px-2 py-2 w-24">Unit Price</th>
                                <th className="text-right font-medium px-2 py-2 w-24">Total</th>
                                <th className="w-8" />
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {lineItems.length === 0 ? (
                                <tr>
                                  <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                                    No line items extracted.
                                  </td>
                                </tr>
                              ) : (
                                lineItems.map((item, idx) => (
                                  <tr key={idx}>
                                    <td className="p-1.5">
                                      <input
                                        type="text"
                                        value={item.description ?? ''}
                                        onChange={(e) =>
                                          updateLineItem(idx, 'description', e.target.value)
                                        }
                                        className="w-full px-2 py-1 text-xs border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="p-1.5">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={item.quantity ?? ''}
                                        onChange={(e) =>
                                          updateLineItem(idx, 'quantity', e.target.value)
                                        }
                                        className="w-full px-2 py-1 text-xs text-right font-mono tabular-nums border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="p-1.5">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={item.unit_price ?? ''}
                                        onChange={(e) =>
                                          updateLineItem(idx, 'unit_price', e.target.value)
                                        }
                                        className="w-full px-2 py-1 text-xs text-right font-mono tabular-nums border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="p-1.5">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={item.amount ?? ''}
                                        onChange={(e) =>
                                          updateLineItem(idx, 'amount', e.target.value)
                                        }
                                        className="w-full px-2 py-1 text-xs text-right font-mono tabular-nums border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="p-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLineItems((prev) => prev.filter((_, i) => i !== idx))
                                        }
                                        aria-label="Remove item"
                                        className="text-slate-400 hover:text-red-600"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {saveNotice && (
                        <div className="text-xs text-emerald-700 flex items-center gap-1.5">
                          <Check className="w-4 h-4" />
                          {saveNotice}
                        </div>
                      )}
                      {saveError && <div className="text-xs text-red-700">{saveError}</div>}

                      <div className="flex flex-wrap items-center gap-3 pt-2">
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50 transition-colors"
                        >
                          <Check className="w-4 h-4" />
                          {saving ? 'Saving...' : 'Approve & Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onReprocess(detail.id)}
                          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                        >
                          <RefreshCw className="w-4 h-4" />
                          Re-Run Extraction
                        </button>
                      </div>
                    </form>
                  </>
                )}

                {rightTab === 'raw' && (
                  <pre className="p-4 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg whitespace-pre-wrap break-words text-slate-800 max-h-[500px] overflow-y-auto">
                    {detail.raw_text || 'No raw text extracted yet.'}
                  </pre>
                )}

                {rightTab === 'history' && (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {detail.history.map((event) => (
                      <div key={event.id} className="p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-slate-900">
                            {event.stage}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {event.duration_ms !== null ? `${event.duration_ms} ms` : ''}
                          </span>
                        </div>
                        <p className="text-slate-600">{event.message}</p>
                        <div className="text-[11px] font-mono text-slate-400">
                          {new Date(event.created_at).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

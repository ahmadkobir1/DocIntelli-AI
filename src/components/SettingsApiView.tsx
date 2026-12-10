import { useState } from 'react';
import { Bell, CheckCircle2, Copy, Play } from 'lucide-react';
import { enableWebPushNotifications } from '../firebase';
import { fetchJson } from '../lib/api';
import { ArchitectureView } from './ArchitectureView';

interface SettingsApiViewProps {
  geminiConfigured: boolean;
  queueStats: { pending: number; active: number; concurrency: number };
  firebaseUserEmail: string | null;
  isFirebaseAuthenticated: boolean;
}

export function SettingsApiView({
  geminiConfigured,
  queueStats,
  firebaseUserEmail,
  isFirebaseAuthenticated,
}: SettingsApiViewProps) {
  const [subTab, setSubTab] = useState<'api' | 'architecture'>('api');
  const [copied, setCopied] = useState(false);
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [enablingPush, setEnablingPush] = useState(false);

  const apiBaseUrl = `${window.location.origin}/api`;

  const handleCopy = () => {
    void navigator.clipboard.writeText(apiBaseUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const runLiveProbe = async (endpoint: string) => {
    setProbing(true);
    try {
      const json = await fetchJson<unknown>(endpoint);
      setProbeResult(JSON.stringify(json, null, 2));
    } catch (err) {
      setProbeResult(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setProbing(false);
    }
  };

  const apiCapabilities = [
    ['Upload Documents', 'POST /api/documents/upload'],
    ['Get Processing Status', 'GET /api/documents/:id/status'],
    ['Search Documents (Keyword & Semantic)', 'GET /api/documents?mode=semantic&q=...'],
    ['Manual Review & Re-Validation', 'PATCH /api/documents/:id/extraction'],
    ['Reprocess Failed Job', 'POST /api/documents/:id/reprocess'],
    ['Cross-Verification Matrix', 'GET /api/cross-verifications'],
    ['Run Labeled Benchmark', 'POST /api/evaluation/run'],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Settings &amp; API Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            REST API configuration, Firebase integration, database schema, and architecture.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('api')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'api' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            API &amp; Firebase
          </button>
          <button
            type="button"
            onClick={() => setSubTab('architecture')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'architecture' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Database &amp; Architecture
          </button>
        </div>
      </div>

      {subTab === 'api' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* API Information Card matching Screen 9 */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <h2 className="text-base font-semibold text-slate-900">API &amp; Cloud Integration</h2>

              <div className="space-y-4 text-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 w-36 shrink-0">
                    Base URL
                  </span>
                  <div className="flex-1 flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 truncate">
                      {apiBaseUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 w-36 shrink-0">
                    Firebase Project
                  </span>
                  <div className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800">
                    docintelli (docintelli.firebaseapp.com) ·{' '}
                    {isFirebaseAuthenticated
                      ? `Signed in (${firebaseUserEmail ?? 'Active'})`
                      : 'Demo Session (Sign in via profile menu for Firestore sync)'}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 w-36 shrink-0">
                    AI Runtime
                  </span>
                  <div className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800">
                    {geminiConfigured
                      ? 'Server-side Gemini SDK configured (Settings > Secrets)'
                      : 'Gemini API key pending in Settings > Secrets'}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 w-36 shrink-0">
                    Web Push (FCM)
                  </span>
                  <div className="flex-1 flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg">
                    <span className="font-mono text-slate-700 truncate">
                      {pushStatus ?? 'VAPID Key Pair configured · Click to register device'}
                    </span>
                    <button
                      type="button"
                      disabled={enablingPush}
                      onClick={async () => {
                        setEnablingPush(true);
                        try {
                          const res = await enableWebPushNotifications();
                          setPushStatus(res.message);
                        } catch (err) {
                          setPushStatus(
                            err instanceof Error ? err.message : 'Failed to enable push alerts'
                          );
                        } finally {
                          setEnablingPush(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded disabled:opacity-50 shrink-0"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      {enablingPush ? 'Enabling...' : 'Enable Push Alerts'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 w-36 shrink-0">
                    Worker Pool
                  </span>
                  <div className="flex-1 text-xs font-mono tabular-nums text-slate-800">
                    {queueStats.concurrency} concurrent workers · {queueStats.active} active ·{' '}
                    {queueStats.pending} queued
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={probing}
                  onClick={() => void runLiveProbe('/api/health')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Play className="w-3.5 h-3.5" />
                  Test GET /api/health
                </button>
                <button
                  type="button"
                  disabled={probing}
                  onClick={() => void runLiveProbe('/api/metrics')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Play className="w-3.5 h-3.5" />
                  Test GET /api/metrics
                </button>
              </div>

              {probeResult && (
                <pre className="p-3.5 text-xs font-mono bg-slate-900 text-slate-100 rounded-lg overflow-x-auto max-h-48">
                  {probeResult}
                </pre>
              )}
            </div>

            {/* API Endpoints Card matching Screen 9 */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">API Endpoints</h2>
              <div className="space-y-3">
                {apiCapabilities.map(([label, route]) => (
                  <div key={route} className="flex items-start gap-2.5 text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-medium text-slate-900">{label}</div>
                      <div className="font-mono text-[11px] text-slate-500">{route}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="px-5 py-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              REST API and background worker pool are active and serving requests.
            </div>
            <button
              type="button"
              onClick={() => setSubTab('architecture')}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-emerald-200 rounded-lg text-emerald-800 hover:bg-emerald-100 shrink-0"
            >
              View Schema &amp; Docs
            </button>
          </div>
        </div>
      ) : (
        <ArchitectureView />
      )}
    </div>
  );
}

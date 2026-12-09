import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FileCheck2,
  FileSearch,
  FolderOpen,
  GitCompare,
  LayoutDashboard,
  Loader2,
  LogOut,
  Settings,
  ShieldAlert,
  UploadCloud,
  User,
} from 'lucide-react';
import { CompareView } from './components/CompareView';
import { DashboardView } from './components/DashboardView';
import { ExplorerView } from './components/ExplorerView';
import { ExtractionReviewView } from './components/ExtractionReviewView';
import { LoginView } from './components/LoginView';
import { SearchAnalyticsView } from './components/SearchAnalyticsView';
import { SettingsApiView } from './components/SettingsApiView';
import { SystemLogsView } from './components/SystemLogsView';
import { UploadView } from './components/UploadView';
import { ValidationCenterView } from './components/ValidationCenterView';
import type {
  CrossVerification,
  DocumentDetail,
  DocumentKind,
  DocumentStatus,
  DocumentSummary,
  EvaluationReport,
  GlobalProcessingEvent,
  GlobalValidationIssue,
  LineItem,
  SystemMetrics,
} from './types';

type ScreenKey =
  | 'dashboard'
  | 'upload'
  | 'explorer'
  | 'review'
  | 'validation'
  | 'compare'
  | 'search'
  | 'settings'
  | 'logs';

export default function App() {
  const [signedInUser, setSignedInUser] = useState<{ name: string; email: string } | null>({
    name: 'Ahmad Kobir',
    email: 'ahmadkobir51423@gmail.com',
  });
  const [screen, setScreen] = useState<ScreenKey>('dashboard');
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [crossVerifications, setCrossVerifications] = useState<CrossVerification[]>([]);
  const [validationIssues, setValidationIssues] = useState<GlobalValidationIssue[]>([]);
  const [processingHistory, setProcessingHistory] = useState<GlobalProcessingEvent[]>([]);
  const [evaluationReport, setEvaluationReport] = useState<EvaluationReport | null>(null);
  const [healthInfo, setHealthInfo] = useState<{
    geminiConfigured: boolean;
    queue: { pending: number; active: number; concurrency: number };
  }>({
    geminiConfigured: true,
    queue: { pending: 0, active: 0, concurrency: 3 },
  });

  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<DocumentDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [loadingDocs, setLoadingDocs] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [runningEval, setRunningEval] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'keyword' | 'semantic'>('keyword');
  const [statusFilter, setStatusFilter] = useState<'all' | DocumentStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | DocumentKind>('all');

  const fetchDocuments = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (typeFilter !== 'all') params.set('docType', typeFilter);
      if (searchQuery.trim()) {
        params.set('q', searchQuery.trim());
        params.set('mode', searchMode);
      }
      const res = await fetch(`/api/documents?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load documents');
      const docs = (data.documents ?? []) as DocumentSummary[];
      setDocuments(docs);
      setBannerError(null);
      setSelectedDocId((prev) => prev ?? (docs[0]?.id ?? null));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load documents');
    } finally {
      setLoadingDocs(false);
    }
  }, [searchMode, searchQuery, statusFilter, typeFilter]);

  const fetchWorkspaceData = useCallback(async () => {
    try {
      const [mRes, cRes, vRes, hRes, healthRes] = await Promise.all([
        fetch('/api/metrics'),
        fetch('/api/cross-verifications'),
        fetch('/api/validation-issues'),
        fetch('/api/processing-history?limit=100'),
        fetch('/api/health'),
      ]);
      if (mRes.ok) setMetrics(await mRes.json());
      if (cRes.ok) {
        const cData = await cRes.json();
        setCrossVerifications(cData.items ?? []);
      }
      if (vRes.ok) {
        const vData = await vRes.json();
        setValidationIssues(vData.items ?? []);
      }
      if (hRes.ok) {
        const hData = await hRes.json();
        setProcessingHistory(hData.items ?? []);
      }
      if (healthRes.ok) {
        const hl = await healthRes.json();
        setHealthInfo({
          geminiConfigured: Boolean(hl.geminiConfigured),
          queue: hl.queue ?? { pending: 0, active: 0, concurrency: 3 },
        });
      }
    } catch {
      // ignore transient background refresh failure
    }
  }, []);

  const fetchDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`);
      if (res.ok) {
        setSelectedDetail(await res.json());
      }
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const fetchLatestEval = useCallback(async () => {
    try {
      const res = await fetch('/api/evaluation/latest');
      if (res.ok) {
        const data = await res.json();
        setEvaluationReport(data.report ?? null);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void fetchDocuments();
    void fetchWorkspaceData();
    void fetchLatestEval();
  }, [fetchDocuments, fetchWorkspaceData, fetchLatestEval]);

  useEffect(() => {
    if (selectedDocId) {
      void fetchDetail(selectedDocId);
    }
  }, [selectedDocId, fetchDetail]);

  const hasActiveJobs = documents.some(
    (d) => d.status === 'queued' || d.status === 'processing'
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = setInterval(() => {
      void fetchDocuments();
      void fetchWorkspaceData();
      if (selectedDocId) {
        void fetchDetail(selectedDocId);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [hasActiveJobs, fetchDocuments, fetchWorkspaceData, fetchDetail, selectedDocId]);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    setBannerError(null);
    try {
      const formData = new FormData();
      for (const file of files) formData.append('files', file);
      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload rejected');
      if (Array.isArray(data.rejected) && data.rejected.length > 0) {
        setBannerError(
          data.rejected
            .map((r: { filename: string; error: string }) => `${r.filename}: ${r.error}`)
            .join(' · ')
        );
      }
      await fetchDocuments();
      await fetchWorkspaceData();
      if (data.accepted?.[0]?.id) {
        setSelectedDocId(data.accepted[0].id);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSeedSample = async (kind: 'all' | 'pdf' | 'excel' | 'csv' | 'png') => {
    setSeeding(true);
    setBannerError(null);
    try {
      const res = await fetch('/api/documents/seed-samples', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to queue sample documents');
      await fetchDocuments();
      await fetchWorkspaceData();
      if (data.documentIds?.[0]) {
        setSelectedDocId(data.documentIds[0]);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Sample upload failed');
    } finally {
      setSeeding(false);
    }
  };

  const handleInspectDocument = (id: string) => {
    setSelectedDocId(id);
    setScreen('review');
    void fetchDetail(id);
  };

  const handleSaveCorrection = async (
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
  ) => {
    const res = await fetch(`/api/documents/${encodeURIComponent(id)}/extraction`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save corrections');
    setSelectedDetail(data);
    await fetchDocuments();
    await fetchWorkspaceData();
  };

  const handleReprocess = async (id: string) => {
    await fetch(`/api/documents/${encodeURIComponent(id)}/reprocess`, { method: 'POST' });
    await fetchDocuments();
    await fetchWorkspaceData();
    await fetchDetail(id);
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (selectedDocId === id) {
      setSelectedDocId(null);
      setSelectedDetail(null);
    }
    await fetchDocuments();
    await fetchWorkspaceData();
  };

  const handleRunEvaluation = async () => {
    setRunningEval(true);
    setEvalError(null);
    try {
      const res = await fetch('/api/evaluation/run', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Evaluation failed');
      setEvaluationReport(data.report);
      await fetchDocuments();
      await fetchWorkspaceData();
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Evaluation failed');
    } finally {
      setRunningEval(false);
    }
  };

  if (!signedInUser) {
    return <LoginView onSignIn={(u) => setSignedInUser(u)} />;
  }

  const navItems: Array<{ key: ScreenKey; label: string; icon: typeof LayoutDashboard }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'upload', label: 'Upload Documents', icon: UploadCloud },
    { key: 'explorer', label: 'Document Explorer', icon: FolderOpen },
    { key: 'review', label: 'AI Extraction Review', icon: FileCheck2 },
    { key: 'validation', label: 'Validation Center', icon: ShieldAlert },
    { key: 'compare', label: 'Compare Documents', icon: GitCompare },
    { key: 'search', label: 'Search & Analytics', icon: BarChart3 },
    { key: 'settings', label: 'Settings & API', icon: Settings },
    { key: 'logs', label: 'System Logs', icon: Activity },
  ];

  const activeLabel = navItems.find((n) => n.key === screen)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-900 flex flex-col lg:flex-row">
      {/* Deep Navy-Cobalt Sidebar matching DocIntelli Showcase */}
      <aside className="w-full lg:w-[248px] shrink-0 bg-gradient-to-b from-[#0B1F4B] via-[#0F2862] to-[#13337B] text-white flex flex-col justify-between">
        <div className="p-4 space-y-5">
          <button
            type="button"
            onClick={() => setScreen('dashboard')}
            className="flex items-center gap-2.5 px-2 py-1 text-left whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-500/25 border border-blue-300/30 flex items-center justify-center">
              <FileSearch className="w-4 h-4 text-cyan-200" />
            </div>
            <span className="text-lg font-bold tracking-tight">DocIntelli</span>
          </button>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = screen === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setScreen(item.key)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-blue-100/80 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex items-center justify-between px-5 py-3.5 border-t border-white/10 text-xs text-blue-100/90">
          <div className="inline-flex items-center gap-2">
            {hasActiveJobs ? (
              <Loader2 className="w-3.5 h-3.5 text-cyan-300 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span>{hasActiveJobs ? 'Queue Active' : 'Pipeline Ready'}</span>
          </div>
          <span className="font-mono tabular-nums text-[11px] text-blue-200">
            {metrics?.total_documents ?? documents.length} docs
          </span>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="h-14 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0">
          <div className="text-sm text-slate-500 whitespace-nowrap truncate">
            <span>DocIntelli</span>
            <span className="mx-2 text-slate-300">/</span>
            <span className="font-semibold text-slate-900">{activeLabel}</span>
          </div>

          <div className="flex items-center gap-4 shrink-0 relative">
            <button
              type="button"
              onClick={() => setScreen('upload')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Upload Documents
            </button>

            <button
              type="button"
              onClick={() => setUserMenuOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center">
                <User className="w-3.5 h-3.5" />
              </span>
              <span>{signedInUser.name}</span>
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 top-12 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-30 text-xs">
                <div className="px-3 py-2 border-b border-slate-100">
                  <div className="font-semibold text-slate-900">{signedInUser.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{signedInUser.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setSignedInUser(null);
                  }}
                  className="w-full mt-1 px-3 py-2 flex items-center gap-2 text-left text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out (View Login Page)
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {bannerError && (
            <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-center justify-between gap-4">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {screen === 'dashboard' && (
            <DashboardView
              metrics={metrics}
              documents={documents}
              onNavigate={(target) => setScreen(target)}
              onInspectDocument={handleInspectDocument}
              onRunEvaluation={() => {
                setScreen('search');
                void handleRunEvaluation();
              }}
            />
          )}

          {screen === 'upload' && (
            <UploadView
              documents={documents}
              uploading={uploading}
              seeding={seeding}
              onUploadFiles={handleUploadFiles}
              onSeedSample={handleSeedSample}
              onInspectDocument={handleInspectDocument}
              onViewAllDocuments={() => setScreen('explorer')}
            />
          )}

          {screen === 'explorer' && (
            <ExplorerView
              documents={documents}
              loading={loadingDocs}
              searchQuery={searchQuery}
              statusFilter={statusFilter}
              typeFilter={typeFilter}
              onSearchChange={setSearchQuery}
              onStatusChange={setStatusFilter}
              onTypeChange={setTypeFilter}
              onInspectDocument={handleInspectDocument}
              onReprocessDocument={handleReprocess}
              onDeleteDocument={handleDelete}
              onGoUpload={() => setScreen('upload')}
            />
          )}

          {screen === 'review' && (
            <ExtractionReviewView
              documents={documents}
              detail={selectedDetail}
              loading={loadingDetail}
              onSelectDocument={(id) => {
                setSelectedDocId(id);
                void fetchDetail(id);
              }}
              onSaveCorrection={handleSaveCorrection}
              onReprocess={handleReprocess}
              onDelete={handleDelete}
            />
          )}

          {screen === 'validation' && (
            <ValidationCenterView
              issues={validationIssues}
              metrics={metrics}
              onInspectDocument={handleInspectDocument}
            />
          )}

          {screen === 'compare' && (
            <CompareView
              items={crossVerifications}
              onInspectDocument={handleInspectDocument}
            />
          )}

          {screen === 'search' && (
            <SearchAnalyticsView
              documents={documents}
              metrics={metrics}
              searchQuery={searchQuery}
              searchMode={searchMode}
              onSearchChange={setSearchQuery}
              onModeChange={setSearchMode}
              onInspectDocument={handleInspectDocument}
              evaluationReport={evaluationReport}
              runningEval={runningEval}
              evalError={evalError}
              onRunEvaluation={handleRunEvaluation}
            />
          )}

          {screen === 'settings' && (
            <SettingsApiView
              geminiConfigured={healthInfo.geminiConfigured}
              queueStats={healthInfo.queue}
            />
          )}

          {screen === 'logs' && (
            <SystemLogsView
              events={processingHistory}
              onInspectDocument={handleInspectDocument}
            />
          )}
        </main>
      </div>
    </div>
  );
}

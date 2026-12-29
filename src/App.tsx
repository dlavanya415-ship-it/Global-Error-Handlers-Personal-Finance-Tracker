import { useEffect, useState } from 'react';
import {
  FileCode2,
  LayoutDashboard,
  Menu,
  Play,
  ScrollText,
  ShieldAlert,
  Table2,
  X,
} from 'lucide-react';
import { ErrorSimulatorView } from './components/ErrorSimulatorView';
import { LedgerView } from './components/LedgerView';
import { LogsView } from './components/LogsView';
import { OverviewView } from './components/OverviewView';
import { ProjectFilesView } from './components/ProjectFilesView';
import { fetchSummary, runVerificationSuite } from './lib/api';
import type { LedgerSummaryResponse, VerificationResult, ViewId } from './lib/types';

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'ledger', label: 'Ledger Explorer', icon: Table2 },
  { id: 'simulator', label: 'Error Simulator', icon: ShieldAlert },
  { id: 'logs', label: 'Log Stream', icon: ScrollText },
  { id: 'files', label: 'Project Files', icon: FileCode2 },
];

export default function App() {
  const [view, setView] = useState<ViewId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [summary, setSummary] = useState<LedgerSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [suiteResults, setSuiteResults] = useState<VerificationResult[]>([]);
  const [runningSuite, setRunningSuite] = useState(false);
  const [traceFilterForLogs, setTraceFilterForLogs] = useState('');

  useEffect(() => {
    void (async () => {
      setLoading(true);
      const res = await fetchSummary({ limit: '25' });
      if (res.ok && res.data) {
        setSummary(res.data);
      } else {
        setError(res.errorText || 'Unable to connect to ledger backend.');
      }
      setLoading(false);
    })();
  }, []);

  async function handleRunSuite() {
    setRunningSuite(true);
    try {
      const results = await runVerificationSuite();
      setSuiteResults(results);
      const refreshed = await fetchSummary({ limit: '25' });
      if (refreshed.ok && refreshed.data) {
        setSummary(refreshed.data);
      }
    } finally {
      setRunningSuite(false);
    }
  }

  function handleNavigate(next: ViewId) {
    setView(next);
    setMobileMenuOpen(false);
    if (next !== 'logs') {
      setTraceFilterForLogs('');
    }
  }

  function handleOpenLogsWithTrace(traceId: string) {
    setTraceFilterForLogs(traceId);
    setView('logs');
  }

  const currentLabel = NAV_ITEMS.find((i) => i.id === view)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-6">
          <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Finance Tracker
          </span>
        </div>
        <nav className="flex-1 space-y-1 p-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 px-6 py-4 text-xs text-slate-500">
          <p className="font-medium text-slate-700">Level 27 Reference</p>
          <p className="mt-0.5 font-mono">Spring Boot 3.4.4 · Java 21</p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <span className="text-sm font-bold text-slate-900">Finance Tracker</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="space-y-1 p-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: breadcrumb left, 1 primary CTA right */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-500 sm:inline whitespace-nowrap">
                Personal Finance Tracker
              </span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-slate-900">{currentLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRunSuite()}
            disabled={runningSuite}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            {runningSuite ? 'Running Suite…' : 'Run Verification Suite'}
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {view === 'overview' && (
            <OverviewView
              summary={summary}
              loading={loading}
              error={error}
              suiteResults={suiteResults}
              runningSuite={runningSuite}
              onRunSuite={() => void handleRunSuite()}
              onNavigate={handleNavigate}
            />
          )}
          {view === 'ledger' && (
            <LedgerView
              initialSummary={summary}
              onSummaryUpdate={(updated) => setSummary(updated)}
            />
          )}
          {view === 'simulator' && (
            <ErrorSimulatorView
              suiteResults={suiteResults}
              runningSuite={runningSuite}
              onRunSuite={() => void handleRunSuite()}
              onOpenLogsWithTrace={handleOpenLogsWithTrace}
            />
          )}
          {view === 'logs' && <LogsView initialTraceFilter={traceFilterForLogs} />}
          {view === 'files' && <ProjectFilesView />}
        </main>
      </div>
    </div>
  );
}

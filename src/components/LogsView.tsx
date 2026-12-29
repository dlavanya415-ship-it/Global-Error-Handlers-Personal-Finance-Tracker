import { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { fetchLogs } from '../lib/api';
import type { LogEntry } from '../lib/types';

interface LogsViewProps {
  initialTraceFilter: string;
}

const LEVELS = ['ALL', 'INFO', 'WARN', 'ERROR', 'DEBUG'] as const;

export function LogsView({ initialTraceFilter }: LogsViewProps) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [level, setLevel] = useState<string>('ALL');
  const [traceFilter, setTraceFilter] = useState(initialTraceFilter);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setTraceFilter(initialTraceFilter);
  }, [initialTraceFilter]);

  async function load(activeLevel = level, activeTrace = traceFilter) {
    setLoading(true);
    const items = await fetchLogs(activeLevel, activeTrace);
    setLogs(items);
    setLoading(false);
  }

  useEffect(() => {
    void load(level, traceFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, traceFilter]);

  async function handleClear() {
    await fetch('/api/logs', { method: 'DELETE' });
    setLogs([]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Structured MDC Log Stream</h1>
          <p className="mt-1 text-sm text-slate-600">
            Formatted with the exact <span className="font-mono text-xs">logback-spring.xml</span> pattern including <span className="font-mono text-xs">[traceId=...]</span> correlation and CR/LF sanitization.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleClear()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevel(lvl)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                level === lvl ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={traceFilter}
          onChange={(e) => setTraceFilter(e.target.value)}
          placeholder="Filter by traceId (e.g. tr-suite-)"
          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none sm:w-72"
        />
      </div>

      {/* Terminal Output */}
      <section className="rounded-xl border border-slate-200 bg-slate-950 p-4">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2 font-mono text-[11px] text-slate-400">
          <span>%d %-5level [personal-finance-tracker] [traceId=%X{'{traceId:-none}'}] %logger - %replace(%msg)</span>
          <span className="tabular-nums">{logs.length} lines</span>
        </div>
        {logs.length === 0 ? (
          <p className="py-8 text-center font-mono text-xs text-slate-400">
            No log entries match the active filter. Execute a query or error scenario to emit events.
          </p>
        ) : (
          <div className="max-h-[32rem] space-y-1.5 overflow-auto font-mono text-[11px] leading-relaxed">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className={`rounded px-2 py-1 break-all ${
                  entry.level === 'ERROR'
                    ? 'bg-red-950/60 text-red-200'
                    : entry.level === 'WARN'
                    ? 'bg-amber-950/40 text-amber-200'
                    : entry.level === 'DEBUG'
                    ? 'text-slate-400'
                    : 'text-slate-200'
                }`}
              >
                {entry.formatted}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

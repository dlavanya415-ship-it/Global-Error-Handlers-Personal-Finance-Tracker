import { useState } from 'react';
import { CheckCircle2, Play, XCircle } from 'lucide-react';
import { ERROR_SCENARIOS, ErrorScenario, hasNoStackTraceLeak, rawRequest } from '../lib/api';
import type { VerificationResult } from '../lib/types';

interface ErrorSimulatorViewProps {
  suiteResults: VerificationResult[];
  runningSuite: boolean;
  onRunSuite: () => void;
  onOpenLogsWithTrace: (traceId: string) => void;
}

export function ErrorSimulatorView({
  suiteResults,
  runningSuite,
  onRunSuite,
  onOpenLogsWithTrace,
}: ErrorSimulatorViewProps) {
  const [selectedId, setSelectedId] = useState<string>(ERROR_SCENARIOS[2].id);
  const [customTraceId, setCustomTraceId] = useState('');
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<{
    scenario: ErrorScenario;
    status: number;
    traceId: string;
    durationMs: number;
    formattedBody: string;
    noStackLeak: boolean;
  } | null>(null);

  const selected = ERROR_SCENARIOS.find((s) => s.id === selectedId) ?? ERROR_SCENARIOS[0];

  async function runSingle(scenario: ErrorScenario) {
    setSelectedId(scenario.id);
    setSending(true);
    const headers: Record<string, string> = { ...(scenario.headers ?? {}) };
    if (customTraceId.trim()) {
      headers['X-Trace-Id'] = customTraceId;
    }
    const raw = await rawRequest(scenario.path, {
      method: scenario.method,
      headers,
      body: scenario.body,
    });
    setSending(false);
    setLastResult({
      scenario,
      status: raw.status,
      traceId: raw.traceId,
      durationMs: raw.durationMs,
      formattedBody: raw.json ? JSON.stringify(raw.json, null, 2) : raw.rawBody,
      noStackLeak: hasNoStackTraceLeak(raw.rawBody),
    });
  }

  const suiteMap = new Map(suiteResults.map((r) => [r.id, r]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Error Path Simulator</h1>
          <p className="mt-1 text-sm text-slate-600">
            Fire live HTTP requests against the mirrored <span className="font-mono text-xs">GlobalExceptionHandler</span> and verify status codes, correlation IDs, and stack-trace suppression.
          </p>
        </div>
        <button
          type="button"
          onClick={onRunSuite}
          disabled={runningSuite}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Play className="h-3.5 w-3.5" />
          {runningSuite ? 'Running all 12…' : 'Run All 12 Scenarios'}
        </button>
      </div>

      {/* Optional custom traceId header override */}
      <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-slate-600">
          <span className="font-medium text-slate-900">Inbound X-Trace-Id override</span> (optional — unsafe headers with newlines or spaces are replaced automatically)
        </div>
        <input
          type="text"
          value={customTraceId}
          onChange={(e) => setCustomTraceId(e.target.value)}
          placeholder="e.g. tr-custom-debug-01"
          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none sm:w-64"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Scenario List */}
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700">
            Scenarios ({ERROR_SCENARIOS.length})
          </div>
          <div className="divide-y divide-slate-100">
            {ERROR_SCENARIOS.map((scenario) => {
              const res = suiteMap.get(scenario.id);
              const isSelected = scenario.id === selectedId;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => void runSingle(scenario)}
                  className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-xs font-semibold text-slate-900">{scenario.name}</p>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {scenario.method} {scenario.expectedStatus} · {scenario.expectedCode}
                    </p>
                  </div>
                  {res && (
                    <span className="mt-0.5 flex items-center gap-1 font-mono text-[11px] shrink-0">
                      {res.passed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-red-700" />
                      )}
                      <span className={res.passed ? 'text-emerald-700' : 'text-red-700'}>
                        {res.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Response Inspector */}
        <div className="space-y-4 lg:col-span-7">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{selected.name}</h2>
                <p className="mt-1 text-xs text-slate-600">{selected.description}</p>
              </div>
              <button
                type="button"
                onClick={() => void runSingle(selected)}
                disabled={sending}
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {sending ? 'Sending…' : 'Send Request'}
              </button>
            </div>

            <div className="rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-700 break-all">
              <span className="font-semibold text-blue-700">{selected.method}</span> {selected.path}
              {selected.body && (
                <pre className="mt-2 overflow-auto border-t border-slate-200 pt-2 text-[11px] text-slate-600">
                  {selected.body}
                </pre>
              )}
            </div>

            {lastResult && lastResult.scenario.id === selected.id ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                  <span
                    className={`font-semibold ${
                      lastResult.status >= 500
                        ? 'text-red-700'
                        : lastResult.status >= 400
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    HTTP {lastResult.status}
                  </span>
                  <span className="text-slate-600">{lastResult.durationMs.toFixed(2)} ms</span>
                  <span className="text-slate-600">
                    Stack leak check:{' '}
                    <strong className={lastResult.noStackLeak ? 'text-emerald-700' : 'text-red-700'}>
                      {lastResult.noStackLeak ? 'CLEAN' : 'LEAK DETECTED'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenLogsWithTrace(lastResult.traceId)}
                    className="text-blue-700 hover:underline"
                  >
                    Inspect logs for {lastResult.traceId}
                  </button>
                </div>

                <pre className="max-h-96 overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                  {lastResult.formattedBody}
                </pre>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500">
                Click any scenario on the left or press Send Request to inspect the live JSON response.
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

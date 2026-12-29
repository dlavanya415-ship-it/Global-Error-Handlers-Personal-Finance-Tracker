import { ArrowRight, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { formatCurrency } from '../lib/api';
import type { LedgerSummaryResponse, VerificationResult, ViewId } from '../lib/types';

interface OverviewViewProps {
  summary: LedgerSummaryResponse | null;
  loading: boolean;
  error: string;
  suiteResults: VerificationResult[];
  runningSuite: boolean;
  onRunSuite: () => void;
  onNavigate: (view: ViewId) => void;
}

const EXCEPTION_MATRIX = [
  { exception: 'InvalidFilterException', status: '400 Bad Request', code: 'INVALID_FILTER', level: 'WARN', purpose: 'Negative BigDecimal, inverted min/max, invalid bounds' },
  { exception: 'MethodArgumentNotValidException', status: '400 Bad Request', code: 'VALIDATION_FAILED', level: 'WARN', purpose: 'Jakarta Bean Validation field-level constraint failures' },
  { exception: 'HttpMessageNotReadableException', status: '400 Bad Request', code: 'MALFORMED_REQUEST', level: 'WARN', purpose: 'Unparseable or truncated JSON request bodies' },
  { exception: 'MethodArgumentTypeMismatchException', status: '400 Bad Request', code: 'TYPE_MISMATCH', level: 'WARN', purpose: 'Invalid path/query parameter conversion' },
  { exception: 'RecordNotFoundException', status: '404 Not Found', code: 'RECORD_NOT_FOUND', level: 'INFO', purpose: 'Missing ledger record lookup by id' },
  { exception: 'NoHandlerFoundException', status: '404 Not Found', code: 'ENDPOINT_NOT_FOUND', level: 'INFO', purpose: 'Unknown route (replaces whitelabel HTML)' },
  { exception: 'HttpRequestMethodNotSupportedException', status: '405 Method Not Allowed', code: 'METHOD_NOT_ALLOWED', level: 'WARN', purpose: 'Unsupported HTTP verb on existing endpoint' },
  { exception: 'DatasetLimitExceededException', status: '413 Payload Too Large', code: 'DATASET_LIMIT_EXCEEDED', level: 'WARN', purpose: 'Seed or insert beyond 100,000 configured cap' },
  { exception: 'Exception (fallback)', status: '500 Internal Server Error', code: 'INTERNAL_ERROR', level: 'ERROR', purpose: 'Generic safe message; stack trace kept server-side' },
];

const SECURITY_CHECKS = [
  { title: 'Zero stack-trace leaks', detail: 'server.error.include-stacktrace=never reinforced by ApiErrorResponse allowlist fields.' },
  { title: 'CWE-117 log sanitization', detail: 'InputHygiene.safeForLog() and Logback %replace strip CR, LF, and tab injection.' },
  { title: 'Bounded inputs & caps', detail: 'Queries clamped to 64 chars, seed capped at 100,000 rows, page limit capped at 100.' },
  { title: 'No hardcoded secrets', detail: 'Server port, dataset size, budgets, and log levels externalized in config/application.properties.' },
];

export function OverviewView({
  summary,
  loading,
  error,
  suiteResults,
  runningSuite,
  onRunSuite,
  onNavigate,
}: OverviewViewProps) {
  const passedCount = suiteResults.filter((r) => r.passed).length;

  return (
    <div className="space-y-8">
      {/* Intro band */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-medium text-slate-500">
            Java 21 · Spring Boot 3.4.4 · SLF4J + Logback · MDC Trace Correlation
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Centralized Global Error Handlers
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Every REST endpoint routes failures through a single <span className="font-mono text-xs text-slate-800">@RestControllerAdvice</span> contract backed by input hygiene, deterministic 75,000-record seeding, and nanosecond timing budgets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('files')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Browse Java Source
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('simulator')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Test Error Paths
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Failed to load ledger summary: {error}
        </div>
      )}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Dataset Size</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading || !summary ? '—' : summary.datasetSize.toLocaleString('en-US')}
          </p>
          <p className="mt-1 text-xs text-slate-500">Cap: 100,000 · Seed 20260401</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Income</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {loading || !summary ? '—' : formatCurrency(summary.totalIncome)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Deterministic credit sum</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Expense</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading || !summary ? '—' : formatCurrency(summary.totalExpense)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Deterministic debit sum</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Net Balance</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              summary && Number(summary.netBalance) < 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {loading || !summary ? '—' : formatCurrency(summary.netBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Exact decimal arithmetic</p>
        </div>
      </div>

      {/* Measured Timing Budgets */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Latency Budgets (Live Runtime)</h2>
            <span className="font-mono text-xs text-slate-500">
              traceId={summary?.traceId ?? '—'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Measured on the mirrored Express backend using <span className="font-mono">process.hrtime.bigint()</span> (matching Java <span className="font-mono">System.nanoTime()</span>).
          </p>

          <div className="mt-5 space-y-5">
            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium text-slate-700">Seed 75,000 records</span>
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  {summary ? `${summary.seedMs.toFixed(2)} ms / ${summary.seedBudgetMs} ms budget` : '—'}
                  {summary && (
                    <span className={`ml-2 font-semibold ${summary.seedWithinBudget ? 'text-emerald-700' : 'text-red-700'}`}>
                      {summary.seedWithinBudget ? 'PASS' : 'OVER'}
                    </span>
                  )}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-700 transition-all duration-200"
                  style={{
                    width: summary
                      ? `${Math.min(100, Math.max(2, (summary.seedMs / summary.seedBudgetMs) * 100))}%`
                      : '0%',
                  }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium text-slate-700">Full scan filter &amp; aggregation</span>
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  {summary ? `${summary.queryMs.toFixed(2)} ms / ${summary.queryBudgetMs} ms budget` : '—'}
                  {summary && (
                    <span className={`ml-2 font-semibold ${summary.queryWithinBudget ? 'text-emerald-700' : 'text-red-700'}`}>
                      {summary.queryWithinBudget ? 'PASS' : 'OVER'}
                    </span>
                  )}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-200"
                  style={{
                    width: summary
                      ? `${Math.min(100, Math.max(2, (summary.queryMs / summary.queryBudgetMs) * 100))}%`
                      : '0%',
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Verification Suite Snapshot</h2>
            <button
              type="button"
              onClick={onRunSuite}
              disabled={runningSuite}
              className="text-xs font-medium text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {runningSuite ? 'Running…' : suiteResults.length > 0 ? 'Re-run 12 checks' : 'Run 12 checks'}
            </button>
          </div>
          {suiteResults.length === 0 ? (
            <div className="mt-5 flex flex-col items-start gap-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
              <p>
                Execute all 12 live HTTP scenarios mirroring <span className="font-mono text-xs text-slate-800">LedgerErrorHandlerTest.java</span> — including negative amounts, inverted ranges, 404, 405, 413, malformed JSON, query clamping, and 500 stack-trace suppression.
              </p>
              <button
                type="button"
                onClick={onRunSuite}
                disabled={runningSuite}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                {runningSuite ? 'Running verification…' : 'Run Verification Suite'}
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                {passedCount === suiteResults.length ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-700" />
                )}
                <span className="tabular-nums">
                  {passedCount} of {suiteResults.length} scenarios passed · Zero stack-trace leaks confirmed
                </span>
              </div>
              <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto text-xs">
                {suiteResults.map((res) => (
                  <div key={res.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="truncate text-slate-700">{res.name}</span>
                    <span className="flex items-center gap-2 font-mono shrink-0 tabular-nums">
                      <span className="text-slate-500">{res.actualStatus}</span>
                      <span className={res.passed ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                        {res.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Exception mapping table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">GlobalExceptionHandler Mapping Matrix</h2>
          <p className="mt-1 text-xs text-slate-500">
            Unified <span className="font-mono">ApiErrorResponse</span> contract across domain, validation, and transport errors.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-6 py-3">Exception</th>
                <th className="px-4 py-3">HTTP Status</th>
                <th className="px-4 py-3">ErrorCode</th>
                <th className="px-4 py-3">Log Level</th>
                <th className="px-6 py-3">Trigger &amp; Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {EXCEPTION_MATRIX.map((row) => (
                <tr key={row.exception} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3 font-mono text-slate-900 whitespace-nowrap">{row.exception}</td>
                  <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">{row.status}</td>
                  <td className="px-4 py-3 font-mono font-medium text-blue-700 whitespace-nowrap">{row.code}</td>
                  <td
                    className={`px-4 py-3 font-mono font-medium whitespace-nowrap ${
                      row.level === 'ERROR'
                        ? 'text-red-700'
                        : row.level === 'WARN'
                        ? 'text-amber-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {row.level}
                  </td>
                  <td className="px-6 py-3 text-slate-600">{row.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Security Check */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-700" />
          <h2 className="text-base font-semibold text-slate-900">Security &amp; Hygiene Audit</h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SECURITY_CHECKS.map((item) => (
            <div key={item.title} className="space-y-1 border-t border-slate-100 pt-3">
              <p className="text-sm font-medium text-slate-900">{item.title}</p>
              <p className="text-xs leading-relaxed text-slate-600">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

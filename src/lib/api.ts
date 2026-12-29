import type {
  LedgerSummaryResponse,
  LogEntry,
  ProjectFileDetail,
  ProjectFileMeta,
  VerificationResult,
} from './types';

export interface HttpResult {
  status: number;
  statusText: string;
  traceId: string;
  durationMs: number;
  rawBody: string;
  json: unknown;
}

export async function rawRequest(
  path: string,
  options: RequestInit & { traceId?: string } = {}
): Promise<HttpResult> {
  const headers = new Headers(options.headers);
  if (options.traceId) {
    headers.set('X-Trace-Id', options.traceId);
  }
  const start = performance.now();
  const res = await fetch(path, { ...options, headers });
  const durationMs = Math.round((performance.now() - start) * 100) / 100;
  const rawBody = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(rawBody);
  } catch {
    json = null;
  }
  return {
    status: res.status,
    statusText: res.statusText,
    traceId: res.headers.get('X-Trace-Id') ?? 'none',
    durationMs,
    rawBody,
    json,
  };
}

export function formatCurrency(value: string | number): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '$0.00';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function hasNoStackTraceLeak(rawBody: string): boolean {
  const forbidden = ['stackTrace', 'java.lang.', 'org.springframework.', 'at com.personalfinance.', 'node_modules/'];
  return forbidden.every((token) => !rawBody.includes(token));
}

export async function fetchSummary(params: {
  q?: string;
  type?: string;
  category?: string;
  minAmount?: string;
  maxAmount?: string;
  limit?: string;
  traceId?: string;
}): Promise<{ ok: boolean; status: number; data: LedgerSummaryResponse | null; errorText: string; raw: HttpResult }> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.type) qs.set('type', params.type);
  if (params.category) qs.set('category', params.category);
  if (params.minAmount) qs.set('minAmount', params.minAmount);
  if (params.maxAmount) qs.set('maxAmount', params.maxAmount);
  if (params.limit) qs.set('limit', params.limit);
  const query = qs.toString();
  const url = query ? `/api/ledger/summary?${query}` : '/api/ledger/summary';
  const raw = await rawRequest(url, { traceId: params.traceId });
  if (raw.status >= 200 && raw.status < 300 && raw.json) {
    return { ok: true, status: raw.status, data: raw.json as LedgerSummaryResponse, errorText: '', raw };
  }
  const errObj = raw.json as { message?: string; code?: string } | null;
  return {
    ok: false,
    status: raw.status,
    data: null,
    errorText: errObj ? `${errObj.code ?? raw.status}: ${errObj.message ?? raw.statusText}` : raw.statusText,
    raw,
  };
}

export async function fetchLogs(level = 'ALL', traceId = ''): Promise<LogEntry[]> {
  const qs = new URLSearchParams();
  if (level && level !== 'ALL') qs.set('level', level);
  if (traceId.trim()) qs.set('traceId', traceId.trim());
  const url = qs.toString() ? `/api/logs?${qs.toString()}` : '/api/logs';
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = (await res.json()) as { logs: LogEntry[] };
  return data.logs ?? [];
}

export async function fetchProjectFiles(): Promise<ProjectFileMeta[]> {
  const res = await fetch('/api/project-files');
  if (!res.ok) return [];
  const data = (await res.json()) as { files: ProjectFileMeta[] };
  return data.files ?? [];
}

export async function fetchProjectFile(path: string): Promise<ProjectFileDetail | null> {
  const res = await fetch(`/api/project-file?path=${encodeURIComponent(path)}`);
  if (!res.ok) return null;
  return (await res.json()) as ProjectFileDetail;
}

export interface ErrorScenario {
  id: string;
  name: string;
  description: string;
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  body?: string;
  headers?: Record<string, string>;
  expectedStatus: number;
  expectedCode: string;
}

export const ERROR_SCENARIOS: ErrorScenario[] = [
  {
    id: 'budget-ok',
    name: '75k Summary & Budget Check',
    description: 'Verifies deterministic full-scan aggregation across 75,000 records stays inside timing budgets.',
    method: 'GET',
    path: '/api/ledger/summary',
    headers: { 'X-Trace-Id': 'tr-suite-summary-01' },
    expectedStatus: 200,
    expectedCode: 'OK',
  },
  {
    id: 'hygiene-clamp',
    name: 'Control-Char Strip & Query Clamp',
    description: 'Sends CR/LF, null bytes, tabs, and a 120-character query; expects clean, clamped 64-char output.',
    method: 'GET',
    path: `/api/ledger/summary?q=${encodeURIComponent('  \u0000\r\nSalary\t\t' + 'x'.repeat(120))}`,
    headers: { 'X-Trace-Id': 'tr-suite-hygiene-02' },
    expectedStatus: 200,
    expectedCode: 'OK',
  },
  {
    id: 'negative-amount',
    name: 'Negative minAmount Filter',
    description: 'Triggers InvalidFilterException via non-negative BigDecimal hygiene check.',
    method: 'GET',
    path: '/api/ledger/summary?minAmount=-10.50',
    headers: { 'X-Trace-Id': 'tr-suite-negamt-03' },
    expectedStatus: 400,
    expectedCode: 'INVALID_FILTER',
  },
  {
    id: 'inverted-range',
    name: 'Inverted Amount Range',
    description: 'Passes minAmount > maxAmount to trigger INVALID_FILTER with structured details.',
    method: 'GET',
    path: '/api/ledger/summary?minAmount=500.00&maxAmount=100.00',
    headers: { 'X-Trace-Id': 'tr-suite-range-04' },
    expectedStatus: 400,
    expectedCode: 'INVALID_FILTER',
  },
  {
    id: 'not-found',
    name: 'Missing Ledger Record',
    description: 'Looks up record id 999999 to trigger RecordNotFoundException.',
    method: 'GET',
    path: '/api/ledger/records/999999',
    headers: { 'X-Trace-Id': 'tr-suite-miss-05' },
    expectedStatus: 404,
    expectedCode: 'RECORD_NOT_FOUND',
  },
  {
    id: 'cap-exceeded',
    name: 'Dataset Limit Exceeded',
    description: 'Attempts to seed 250,000 records above the 100,000 configured cap.',
    method: 'POST',
    path: '/api/ledger/seed?size=250000',
    headers: { 'X-Trace-Id': 'tr-suite-cap-06' },
    expectedStatus: 413,
    expectedCode: 'DATASET_LIMIT_EXCEEDED',
  },
  {
    id: 'validation-failed',
    name: 'Bean Validation Failure',
    description: 'Submits blank category and negative amount to trigger VALIDATION_FAILED field map.',
    method: 'POST',
    path: '/api/ledger/records',
    body: JSON.stringify({
      date: '2026-04-01',
      type: 'EXPENSE',
      category: '',
      merchant: 'Corner Shop',
      amount: '-25.00',
    }),
    headers: { 'Content-Type': 'application/json', 'X-Trace-Id': 'tr-suite-valid-07' },
    expectedStatus: 400,
    expectedCode: 'VALIDATION_FAILED',
  },
  {
    id: 'malformed-json',
    name: 'Malformed JSON Body',
    description: 'Sends truncated invalid JSON to verify MALFORMED_REQUEST suppression.',
    method: 'POST',
    path: '/api/ledger/records',
    body: '{"date": invalid',
    headers: { 'Content-Type': 'application/json', 'X-Trace-Id': 'tr-suite-json-08' },
    expectedStatus: 400,
    expectedCode: 'MALFORMED_REQUEST',
  },
  {
    id: 'type-mismatch',
    name: 'Path Parameter Type Mismatch',
    description: 'Requests /records/not-a-number to verify TYPE_MISMATCH handling.',
    method: 'GET',
    path: '/api/ledger/records/not-a-number',
    headers: { 'X-Trace-Id': 'tr-suite-type-09' },
    expectedStatus: 400,
    expectedCode: 'TYPE_MISMATCH',
  },
  {
    id: 'method-not-allowed',
    name: 'Unsupported HTTP Method',
    description: 'Sends DELETE to /api/ledger/summary to verify 405 METHOD_NOT_ALLOWED.',
    method: 'DELETE',
    path: '/api/ledger/summary',
    headers: { 'X-Trace-Id': 'tr-suite-405-10' },
    expectedStatus: 405,
    expectedCode: 'METHOD_NOT_ALLOWED',
  },
  {
    id: 'unknown-endpoint',
    name: 'Unknown Endpoint Route',
    description: 'Hits a non-existent route to verify 404 ENDPOINT_NOT_FOUND instead of whitelabel HTML.',
    method: 'GET',
    path: '/api/ledger/does-not-exist',
    headers: { 'X-Trace-Id': 'tr-suite-404-11' },
    expectedStatus: 404,
    expectedCode: 'ENDPOINT_NOT_FOUND',
  },
  {
    id: 'internal-error',
    name: 'Unexpected 500 Suppression',
    description: 'Simulates an internal database failure and confirms stack trace and DB details never leak.',
    method: 'GET',
    path: '/api/ledger/simulate-error',
    headers: { 'X-Trace-Id': 'tr-suite-500-12' },
    expectedStatus: 500,
    expectedCode: 'INTERNAL_ERROR',
  },
];

export async function runVerificationSuite(): Promise<VerificationResult[]> {
  const results: VerificationResult[] = [];
  for (const scenario of ERROR_SCENARIOS) {
    const raw = await rawRequest(scenario.path, {
      method: scenario.method,
      headers: scenario.headers,
      body: scenario.body,
    });
    const parsed = raw.json as { code?: string; appliedQuery?: string; seedWithinBudget?: boolean; queryWithinBudget?: boolean } | null;
    const actualCode = raw.status >= 200 && raw.status < 300 ? 'OK' : String(parsed?.code ?? 'UNKNOWN');
    const noStackLeak = hasNoStackTraceLeak(raw.rawBody);

    let extraPass = true;
    if (scenario.id === 'budget-ok') {
      extraPass = Boolean(parsed?.seedWithinBudget && parsed?.queryWithinBudget);
    }
    if (scenario.id === 'hygiene-clamp') {
      const aq = parsed?.appliedQuery ?? '';
      extraPass = aq.startsWith('Salary') && aq.length <= 64 && !aq.includes('\r') && !aq.includes('\n');
    }

    results.push({
      id: scenario.id,
      name: scenario.name,
      expectedStatus: scenario.expectedStatus,
      actualStatus: raw.status,
      expectedCode: scenario.expectedCode,
      actualCode,
      traceId: raw.traceId,
      durationMs: raw.durationMs,
      noStackLeak,
      passed: raw.status === scenario.expectedStatus && actualCode === scenario.expectedCode && noStackLeak && extraPass,
      responseBody: raw.rawBody,
      requestSummary: `${scenario.method} ${scenario.path}`,
    });
  }
  return results;
}

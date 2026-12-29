import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Externalized defaults mirroring config/application.properties
const APP_NAME = 'personal-finance-tracker';
const PORT = Number(process.env.PORT ?? 3000);
const DEFAULT_DATASET_SIZE = 75_000;
const MAX_DATASET_SIZE = 100_000;
const SEED_VALUE = 20260401;
const MAX_QUERY_LENGTH = 64;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const SEED_BUDGET_MS = 1500;
const QUERY_BUDGET_MS = 150;

const SAFE_TRACE_ID = /^[a-zA-Z0-9._-]{8,64}$/;
const CONTROL_CHARS = /[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g;
const MULTI_SPACE = /\s{2,}/g;

type TransactionType = 'INCOME' | 'EXPENSE';

interface LedgerRecord {
  id: number;
  date: string;
  type: TransactionType;
  category: string;
  merchant: string;
  amountCents: number;
  amount: string;
  note: string;
}

interface LogEntry {
  id: number;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  traceId: string;
  logger: string;
  message: string;
  formatted: string;
}

type ErrorCode =
  | 'INVALID_FILTER'
  | 'VALIDATION_FAILED'
  | 'MALFORMED_REQUEST'
  | 'TYPE_MISMATCH'
  | 'RECORD_NOT_FOUND'
  | 'ENDPOINT_NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'DATASET_LIMIT_EXCEEDED'
  | 'INTERNAL_ERROR';

const ERROR_META: Record<ErrorCode, { status: number; error: string; defaultMessage: string }> = {
  INVALID_FILTER: {
    status: 400,
    error: 'Bad Request',
    defaultMessage: 'Invalid filter parameter supplied.',
  },
  VALIDATION_FAILED: {
    status: 400,
    error: 'Bad Request',
    defaultMessage: 'Request validation failed.',
  },
  MALFORMED_REQUEST: {
    status: 400,
    error: 'Bad Request',
    defaultMessage: 'Request body could not be parsed.',
  },
  TYPE_MISMATCH: {
    status: 400,
    error: 'Bad Request',
    defaultMessage: 'One or more parameters have an invalid type.',
  },
  RECORD_NOT_FOUND: {
    status: 404,
    error: 'Not Found',
    defaultMessage: 'The requested ledger record was not found.',
  },
  ENDPOINT_NOT_FOUND: {
    status: 404,
    error: 'Not Found',
    defaultMessage: 'The requested endpoint does not exist.',
  },
  METHOD_NOT_ALLOWED: {
    status: 405,
    error: 'Method Not Allowed',
    defaultMessage: 'HTTP method is not supported for this endpoint.',
  },
  DATASET_LIMIT_EXCEEDED: {
    status: 413,
    error: 'Payload Too Large',
    defaultMessage: 'Requested dataset size exceeds configured maximum cap.',
  },
  INTERNAL_ERROR: {
    status: 500,
    error: 'Internal Server Error',
    defaultMessage: 'An unexpected error occurred. Reference the traceId when contacting support.',
  },
};

class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details: Record<string, string> = {}
  ) {
    super(message);
  }
}

const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Dividends', 'Refund', 'Bonus'];
const EXPENSE_CATEGORIES = [
  'Housing',
  'Groceries',
  'Utilities',
  'Transit',
  'Healthcare',
  'Dining',
  'Software',
  'Insurance',
];
const INCOME_MERCHANTS = [
  'Northwind Payroll',
  'Acme Consulting',
  'Vanguard Distribution',
  'Direct Deposit',
  'Meridian Bonus',
];
const EXPENSE_MERCHANTS = [
  'Harbor Apartments',
  'FreshMart',
  'Metro Grid',
  'City Transit',
  'Wellness Clinic',
  'Bistro 42',
  'CloudStack',
  'Shield Mutual',
  'Corner Roasters',
  'Green Leaf Market',
];

// Deterministic PRNG (Mulberry32) so re-seeds always produce identical totals
function createPrng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cleanAndClamp(raw: unknown, maxLength: number): string {
  if (typeof raw !== 'string' || maxLength <= 0) {
    return '';
  }
  const stripped = raw.replace(CONTROL_CHARS, ' ');
  const collapsed = stripped.replace(MULTI_SPACE, ' ').trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return collapsed.slice(0, maxLength).trim();
}

function safeForLog(raw: unknown): string {
  return cleanAndClamp(String(raw ?? ''), 80);
}

function resolveTraceId(rawHeader: unknown): string {
  if (typeof rawHeader === 'string') {
    const trimmed = rawHeader.trim();
    if (SAFE_TRACE_ID.test(trimmed)) {
      return trimmed;
    }
  }
  return `tr-${crypto.randomBytes(8).toString('hex')}`;
}

function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatIsoDate(dayOffset: number): string {
  const base = Date.UTC(2025, 0, 1 + dayOffset);
  const d = new Date(base);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseNonNegativeCents(raw: unknown, fieldName: string): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const str = String(raw).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(str)) {
    throw new DomainError('TYPE_MISMATCH', `Parameter '${fieldName}' has an invalid value.`, {
      [fieldName]: 'Expected value of type BigDecimal (up to 2 decimal places)',
    });
  }
  const num = Number(str);
  if (!Number.isFinite(num)) {
    throw new DomainError('TYPE_MISMATCH', `Parameter '${fieldName}' has an invalid value.`, {
      [fieldName]: 'Expected finite numeric value',
    });
  }
  if (num < 0) {
    throw new DomainError('INVALID_FILTER', `${fieldName} must be non-negative.`, {
      [fieldName]: 'Received negative value; minimum allowed is 0.00',
    });
  }
  return Math.round(num * 100);
}

// Structured Logback-style ring buffer
const MAX_LOGS = 200;
let logSeq = 1;
const logBuffer: LogEntry[] = [];

function emitLog(
  level: LogEntry['level'],
  traceId: string,
  logger: string,
  message: string
): void {
  const sanitized = message.replace(/[\r\n\t]+/g, ' ');
  const timestamp = new Date().toISOString();
  const paddedLevel = level.padEnd(5, ' ');
  const shortLogger = logger.length > 36 ? logger.slice(-36) : logger;
  const formatted = `${timestamp} ${paddedLevel} [${APP_NAME}] [traceId=${traceId || 'none'}] [http-nio-8080] ${shortLogger} - ${sanitized}`;
  logBuffer.unshift({
    id: logSeq++,
    timestamp,
    level,
    traceId: traceId || 'none',
    logger: shortLogger,
    message: sanitized,
    formatted,
  });
  if (logBuffer.length > MAX_LOGS) {
    logBuffer.length = MAX_LOGS;
  }
}

// In-memory immutable ledger state
let records: LedgerRecord[] = [];
let seedMs = 0;
let nextId = 1;

function seedLedger(requestedSize: number, traceId: string): void {
  if (!Number.isInteger(requestedSize) || requestedSize <= 0) {
    throw new DomainError('INVALID_FILTER', 'Dataset size must be greater than zero.', {
      size: `Expected value between 1 and ${MAX_DATASET_SIZE}`,
    });
  }
  if (requestedSize > MAX_DATASET_SIZE) {
    throw new DomainError(
      'DATASET_LIMIT_EXCEEDED',
      `Requested dataset size ${requestedSize} exceeds the configured cap of ${MAX_DATASET_SIZE}.`,
      {
        requestedSize: String(requestedSize),
        maxAllowedSize: String(MAX_DATASET_SIZE),
      }
    );
  }

  const start = process.hrtime.bigint();
  const rand = createPrng(SEED_VALUE);
  const generated: LedgerRecord[] = new Array(requestedSize);

  for (let i = 0; i < requestedSize; i++) {
    const id = i + 1;
    const isIncome = Math.floor(rand() * 100) < 22;
    const type: TransactionType = isIncome ? 'INCOME' : 'EXPENSE';
    const category = isIncome
      ? INCOME_CATEGORIES[Math.floor(rand() * INCOME_CATEGORIES.length)]
      : EXPENSE_CATEGORIES[Math.floor(rand() * EXPENSE_CATEGORIES.length)];
    const merchant = isIncome
      ? INCOME_MERCHANTS[Math.floor(rand() * INCOME_MERCHANTS.length)]
      : EXPENSE_MERCHANTS[Math.floor(rand() * EXPENSE_MERCHANTS.length)];
    const cents = isIncome
      ? 15000 + Math.floor(rand() * 485000)
      : 450 + Math.floor(rand() * 64550);
    const date = formatIsoDate(Math.floor(rand() * 700));
    const note = isIncome ? `Scheduled credit #${id}` : `Card settlement #${id}`;
    generated[i] = {
      id,
      date,
      type,
      category,
      merchant,
      amountCents: cents,
      amount: formatCents(cents),
      note,
    };
  }

  seedMs = roundMs(Number(process.hrtime.bigint() - start) / 1_000_000);
  records = generated;
  nextId = requestedSize + 1;

  emitLog(
    'INFO',
    traceId,
    'c.p.tracker.service.LedgerService',
    `Seeded ledger datasetSize=${requestedSize} seedMs=${seedMs} budgetMs=${SEED_BUDGET_MS} withinBudget=${seedMs <= SEED_BUDGET_MS}`
  );
}

function summarizeLedger(params: {
  q?: unknown;
  type?: unknown;
  category?: unknown;
  minAmount?: unknown;
  maxAmount?: unknown;
  limit?: unknown;
  traceId: string;
}) {
  const query = cleanAndClamp(params.q, MAX_QUERY_LENGTH);
  const category = cleanAndClamp(params.category, 40);

  let typeFilter: TransactionType | null = null;
  if (params.type !== undefined && params.type !== null && params.type !== '') {
    const rawType = String(params.type).trim().toUpperCase();
    if (rawType !== 'INCOME' && rawType !== 'EXPENSE') {
      throw new DomainError('TYPE_MISMATCH', "Parameter 'type' has an invalid value.", {
        type: 'Expected value of type TransactionType (INCOME or EXPENSE)',
      });
    }
    typeFilter = rawType;
  }

  const minCents = parseNonNegativeCents(params.minAmount, 'minAmount');
  const maxCents = parseNonNegativeCents(params.maxAmount, 'maxAmount');
  if (minCents !== null && maxCents !== null && minCents > maxCents) {
    throw new DomainError('INVALID_FILTER', 'minAmount cannot be greater than maxAmount.', {
      minAmount: formatCents(minCents),
      maxAmount: formatCents(maxCents),
    });
  }

  let limit = DEFAULT_PAGE_SIZE;
  if (params.limit !== undefined && params.limit !== null && params.limit !== '') {
    const parsed = Number(params.limit);
    if (!Number.isInteger(parsed)) {
      throw new DomainError('TYPE_MISMATCH', "Parameter 'limit' has an invalid value.", {
        limit: 'Expected value of type Integer',
      });
    }
    if (parsed <= 0) {
      throw new DomainError('INVALID_FILTER', 'limit must be greater than zero.', {
        limit: String(parsed),
      });
    }
    limit = Math.min(parsed, MAX_PAGE_SIZE);
  }

  const queryLower = query.toLowerCase();
  const categoryLower = category.toLowerCase();

  const start = process.hrtime.bigint();
  let totalIncomeCents = 0;
  let totalExpenseCents = 0;
  let matchedCount = 0;
  const sampleRecords: Array<Omit<LedgerRecord, 'amountCents'>> = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (typeFilter !== null && rec.type !== typeFilter) continue;
    if (categoryLower && rec.category.toLowerCase() !== categoryLower) continue;
    if (minCents !== null && rec.amountCents < minCents) continue;
    if (maxCents !== null && rec.amountCents > maxCents) continue;
    if (queryLower) {
      const hit =
        rec.merchant.toLowerCase().includes(queryLower) ||
        rec.category.toLowerCase().includes(queryLower) ||
        rec.note.toLowerCase().includes(queryLower);
      if (!hit) continue;
    }

    matchedCount++;
    if (rec.type === 'INCOME') {
      totalIncomeCents += rec.amountCents;
    } else {
      totalExpenseCents += rec.amountCents;
    }

    if (sampleRecords.length < limit) {
      sampleRecords.push({
        id: rec.id,
        date: rec.date,
        type: rec.type,
        category: rec.category,
        merchant: rec.merchant,
        amount: rec.amount,
        note: rec.note,
      });
    }
  }

  const queryMs = roundMs(Number(process.hrtime.bigint() - start) / 1_000_000);
  const netCents = totalIncomeCents - totalExpenseCents;

  emitLog(
    'DEBUG',
    params.traceId,
    'c.p.tracker.service.LedgerService',
    `Aggregated ledger matchedCount=${matchedCount} datasetSize=${records.length} queryMs=${queryMs} query='${safeForLog(query)}'`
  );

  return {
    datasetSize: records.length,
    matchedCount,
    totalIncome: formatCents(totalIncomeCents),
    totalExpense: formatCents(totalExpenseCents),
    netBalance: formatCents(netCents),
    seedMs,
    queryMs,
    seedBudgetMs: SEED_BUDGET_MS,
    queryBudgetMs: QUERY_BUDGET_MS,
    seedWithinBudget: seedMs <= SEED_BUDGET_MS,
    queryWithinBudget: queryMs <= QUERY_BUDGET_MS,
    appliedQuery: query,
    sampleRecords,
    traceId: params.traceId,
  };
}

// Strict allowlist of Spring Boot project files exposed to the interactive Project Explorer
const PROJECT_FILES: Array<{ path: string; language: string; category: string; summary: string }> = [
  {
    path: 'pom.xml',
    language: 'xml',
    category: 'Build & Config',
    summary: 'Maven configuration for Java 21, Spring Boot 3.4.4, web, validation, and test starters.',
  },
  {
    path: 'config/application.properties',
    language: 'properties',
    category: 'Build & Config',
    summary: 'Externalized port, 75,000 dataset default, caps, query clamp, latency budgets, and log levels.',
  },
  {
    path: 'src/main/resources/logback-spring.xml',
    language: 'xml',
    category: 'Build & Config',
    summary: 'Structured MDC traceId formatting with rolling file appender and CR/LF log-forging protection.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/PersonalFinanceTrackerApplication.java',
    language: 'java',
    category: 'Config & Filter',
    summary: 'Spring Boot entry point enabling strongly typed AppProperties.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/config/AppProperties.java',
    language: 'java',
    category: 'Config & Filter',
    summary: 'Validated immutable @ConfigurationProperties record enforcing safe startup bounds.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/config/TraceIdFilter.java',
    language: 'java',
    category: 'Config & Filter',
    summary: 'OncePerRequestFilter validating X-Trace-Id, binding MDC, echoing response header, and cleaning up.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/exception/ErrorCode.java',
    language: 'java',
    category: 'Error Handling',
    summary: 'Canonical domain error enum mapping stable codes to HTTP statuses and safe messages.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/exception/InvalidFilterException.java',
    language: 'java',
    category: 'Error Handling',
    summary: '400 domain exception carrying structured field details.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/exception/RecordNotFoundException.java',
    language: 'java',
    category: 'Error Handling',
    summary: '404 domain exception carrying the missing record id.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/exception/DatasetLimitExceededException.java',
    language: 'java',
    category: 'Error Handling',
    summary: '413 domain exception enforcing the configured dataset cap.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/exception/GlobalExceptionHandler.java',
    language: 'java',
    category: 'Error Handling',
    summary: 'Centralized @RestControllerAdvice suppressing stack traces and mapping exceptions to ApiErrorResponse.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/model/TransactionType.java',
    language: 'java',
    category: 'Domain Models',
    summary: 'INCOME / EXPENSE transaction type enum.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/model/LedgerRecord.java',
    language: 'java',
    category: 'Domain Models',
    summary: 'Immutable ledger record using BigDecimal amounts.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/model/CreateRecordRequest.java',
    language: 'java',
    category: 'Domain Models',
    summary: 'Validated request DTO with Jakarta Bean Validation annotations.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/model/LedgerSummaryResponse.java',
    language: 'java',
    category: 'Domain Models',
    summary: 'Summary response with totals, seedMs/queryMs, budget flags, and sample rows.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/model/ApiErrorResponse.java',
    language: 'java',
    category: 'Domain Models',
    summary: 'Unified JSON error contract excluding stack traces and exception classes.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/service/InputHygiene.java',
    language: 'java',
    category: 'Service & Web',
    summary: 'Control-character stripping, whitespace normalization, length clamping, CWE-117 log sanitization.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/service/LedgerService.java',
    language: 'java',
    category: 'Service & Web',
    summary: 'Deterministic 75,000-record seeding, filtering, BigDecimal aggregation, and System.nanoTime() timings.',
  },
  {
    path: 'src/main/java/com/personalfinance/tracker/controller/LedgerController.java',
    language: 'java',
    category: 'Service & Web',
    summary: 'REST endpoints for summary, lookup, creation, seeding, and health.',
  },
  {
    path: 'src/test/java/com/personalfinance/tracker/LedgerErrorHandlerTest.java',
    language: 'java',
    category: 'Tests & CI',
    summary: 'JUnit 5 + MockMvc tests verifying error paths, budgets, hygiene, and zero stack-trace leaks.',
  },
  {
    path: '.github/workflows/ci.yml',
    language: 'yaml',
    category: 'Tests & CI',
    summary: 'GitHub Actions workflow running mvn -B verify on JDK 21 with Maven caching.',
  },
  {
    path: 'run.sh',
    language: 'bash',
    category: 'Tests & CI',
    summary: 'One-command test, build, and run helper script.',
  },
  {
    path: '.gitignore',
    language: 'text',
    category: 'Tests & CI',
    summary: 'Ignore rules for Maven target, logs, IDEs, and Node artifacts.',
  },
  {
    path: 'README.md',
    language: 'markdown',
    category: 'Tests & CI',
    summary: 'Measured timings, exception/logging design notes, security check, and trade-offs report.',
  },
];

const ALLOWLISTED_PATHS = new Set(PROJECT_FILES.map((f) => f.path));

function buildErrorBody(
  code: ErrorCode,
  message: string,
  reqPath: string,
  traceId: string,
  details: Record<string, string> = {}
) {
  const meta = ERROR_META[code];
  const body: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    status: meta.status,
    error: meta.error,
    code,
    message,
    path: cleanAndClamp(reqPath, 120),
    traceId,
  };
  if (Object.keys(details).length > 0) {
    body.details = details;
  }
  return { status: meta.status, body };
}

function sendError(
  res: Response,
  reqPath: string,
  traceId: string,
  code: ErrorCode,
  message: string,
  details: Record<string, string> = {}
) {
  const { status, body } = buildErrorBody(code, message, reqPath, traceId, details);
  res.setHeader('X-Trace-Id', traceId);
  return res.status(status).json(body);
}

// Seed 75,000 deterministic records at startup
seedLedger(DEFAULT_DATASET_SIZE, 'tr-bootstrap-00001');

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // TraceIdFilter equivalent for /api/* routes
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const traceId = resolveTraceId(req.header('X-Trace-Id'));
    res.locals.traceId = traceId;
    res.setHeader('X-Trace-Id', traceId);
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = roundMs(Number(process.hrtime.bigint() - start) / 1_000_000);
      emitLog(
        'INFO',
        traceId,
        'c.p.tracker.config.TraceIdFilter',
        `HTTP ${req.method} ${req.path} completed status=${res.statusCode} durationMs=${durationMs.toFixed(2)}`
      );
    });
    next();
  });

  // Strict JSON parser converting syntax errors into MALFORMED_REQUEST without stack traces
  app.use('/api', express.json({ limit: '64kb' }));
  app.use('/api', (err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      const traceId = String(res.locals.traceId ?? resolveTraceId(null));
      emitLog(
        'WARN',
        traceId,
        'c.p.t.e.GlobalExceptionHandler',
        `Malformed request payload on path=${safeForLog(req.originalUrl)}`
      );
      return sendError(
        res,
        req.originalUrl.split('?')[0],
        traceId,
        'MALFORMED_REQUEST',
        ERROR_META.MALFORMED_REQUEST.defaultMessage
      );
    }
    return next(err);
  });

  // GET /api/ledger/summary
  app.get('/api/ledger/summary', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    const result = summarizeLedger({
      q: req.query.q,
      type: req.query.type,
      category: req.query.category,
      minAmount: req.query.minAmount,
      maxAmount: req.query.maxAmount,
      limit: req.query.limit,
      traceId,
    });
    return res.json(result);
  });

  // Reject unsupported methods on /api/ledger/summary (mirrors 405 METHOD_NOT_ALLOWED)
  app.all('/api/ledger/summary', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    emitLog(
      'WARN',
      traceId,
      'c.p.t.e.GlobalExceptionHandler',
      `Method not allowed method=${safeForLog(req.method)} path=${safeForLog(req.path)}`
    );
    return sendError(
      res,
      req.originalUrl.split('?')[0],
      traceId,
      'METHOD_NOT_ALLOWED',
      ERROR_META.METHOD_NOT_ALLOWED.defaultMessage
    );
  });

  // GET /api/ledger/records/:id
  app.get('/api/ledger/records/:id', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    const rawId = String(req.params.id);
    if (!/^-?\d+$/.test(rawId)) {
      throw new DomainError('TYPE_MISMATCH', "Parameter 'id' has an invalid value.", {
        id: 'Expected value of type long',
      });
    }
    const id = Number(rawId);
    if (id <= 0) {
      throw new DomainError('INVALID_FILTER', 'Record id must be a positive integer.', {
        id: String(id),
      });
    }
    const idx = id - 1;
    let found: LedgerRecord | undefined;
    if (idx >= 0 && idx < records.length && records[idx].id === id) {
      found = records[idx];
    } else {
      found = records.find((r) => r.id === id);
    }
    if (!found) {
      emitLog(
        'INFO',
        traceId,
        'c.p.t.e.GlobalExceptionHandler',
        `Record lookup miss id=${id} path=${safeForLog(req.originalUrl)}`
      );
      return sendError(
        res,
        req.originalUrl.split('?')[0],
        traceId,
        'RECORD_NOT_FOUND',
        `Ledger record with id ${id} was not found.`,
        { recordId: String(id) }
      );
    }
    return res.json({
      id: found.id,
      date: found.date,
      type: found.type,
      category: found.category,
      merchant: found.merchant,
      amount: found.amount,
      note: found.note,
    });
  });

  // POST /api/ledger/records
  app.post('/api/ledger/records', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    const body = req.body ?? {};
    const details: Record<string, string> = {};

    const date = typeof body.date === 'string' ? body.date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      details.date = 'date is required (YYYY-MM-DD)';
    }

    const type = typeof body.type === 'string' ? body.type.trim().toUpperCase() : '';
    if (type !== 'INCOME' && type !== 'EXPENSE') {
      details.type = 'type is required (INCOME or EXPENSE)';
    }

    const category = cleanAndClamp(body.category, 40);
    if (!category) {
      details.category = 'category is required';
    }

    const merchant = cleanAndClamp(body.merchant, 64);
    if (!merchant) {
      details.merchant = 'merchant is required';
    }

    const note = cleanAndClamp(body.note ?? '', 120);

    let amountCents = -1;
    if (body.amount === undefined || body.amount === null || body.amount === '') {
      details.amount = 'amount is required';
    } else if (!/^-?\d+(\.\d{1,2})?$/.test(String(body.amount).trim())) {
      details.amount = 'amount supports up to 2 decimal places';
    } else {
      const num = Number(body.amount);
      if (num < 0) {
        details.amount = 'amount must be non-negative';
      } else if (num > 10_000_000) {
        details.amount = 'amount exceeds maximum allowed value';
      } else {
        amountCents = Math.round(num * 100);
      }
    }

    if (Object.keys(details).length > 0) {
      emitLog(
        'WARN',
        traceId,
        'c.p.t.e.GlobalExceptionHandler',
        `Request validation failed fieldCount=${Object.keys(details).length} path=${safeForLog(req.originalUrl)}`
      );
      return sendError(
        res,
        req.originalUrl.split('?')[0],
        traceId,
        'VALIDATION_FAILED',
        ERROR_META.VALIDATION_FAILED.defaultMessage,
        details
      );
    }

    if (records.length >= MAX_DATASET_SIZE) {
      throw new DomainError(
        'DATASET_LIMIT_EXCEEDED',
        `Requested dataset size ${records.length + 1} exceeds the configured cap of ${MAX_DATASET_SIZE}.`,
        {
          requestedSize: String(records.length + 1),
          maxAllowedSize: String(MAX_DATASET_SIZE),
        }
      );
    }

    const created: LedgerRecord = {
      id: nextId++,
      date,
      type: type as TransactionType,
      category,
      merchant,
      amountCents,
      amount: formatCents(amountCents),
      note,
    };
    records.push(created);

    emitLog(
      'INFO',
      traceId,
      'c.p.tracker.service.LedgerService',
      `Created ledger record id=${created.id} type=${created.type} category=${safeForLog(created.category)} amount=${created.amount}`
    );

    return res.status(201).json({
      id: created.id,
      date: created.date,
      type: created.type,
      category: created.category,
      merchant: created.merchant,
      amount: created.amount,
      note: created.note,
    });
  });

  // POST /api/ledger/seed
  app.post('/api/ledger/seed', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    const rawSize = req.query.size ?? req.body?.size;
    if (rawSize === undefined || rawSize === null || !/^-?\d+$/.test(String(rawSize).trim())) {
      throw new DomainError('TYPE_MISMATCH', "Parameter 'size' has an invalid value.", {
        size: 'Expected value of type int',
      });
    }
    const size = Number(rawSize);
    seedLedger(size, traceId);
    const summary = summarizeLedger({ limit: DEFAULT_PAGE_SIZE, traceId });
    return res.json(summary);
  });

  // GET /api/ledger/health
  app.get('/api/ledger/health', (_req: Request, res: Response) => {
    return res.json({
      status: 'UP',
      datasetSize: records.length,
      maxDatasetSize: MAX_DATASET_SIZE,
      maxQueryLength: MAX_QUERY_LENGTH,
      seedBudgetMs: SEED_BUDGET_MS,
      queryBudgetMs: QUERY_BUDGET_MS,
      traceId: String(res.locals.traceId),
    });
  });

  // Simulated unexpected error endpoint to demonstrate 500 stack-trace suppression
  app.get('/api/ledger/simulate-error', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    const simulated = new Error('Simulated JDBC pool exhaustion at internal-db:5432');
    emitLog(
      'ERROR',
      traceId,
      'c.p.t.e.GlobalExceptionHandler',
      `Unhandled server exception on path=${safeForLog(req.originalUrl)} cause=${safeForLog(simulated.message)} (stack trace retained server-side only)`
    );
    return sendError(
      res,
      req.originalUrl.split('?')[0],
      traceId,
      'INTERNAL_ERROR',
      ERROR_META.INTERNAL_ERROR.defaultMessage
    );
  });

  // GET /api/logs
  app.get('/api/logs', (req: Request, res: Response) => {
    const levelFilter = typeof req.query.level === 'string' ? req.query.level.toUpperCase() : '';
    const traceFilter = typeof req.query.traceId === 'string' ? req.query.traceId.trim().toLowerCase() : '';
    const filtered = logBuffer.filter((entry) => {
      if (levelFilter && levelFilter !== 'ALL' && entry.level !== levelFilter) return false;
      if (traceFilter && !entry.traceId.toLowerCase().includes(traceFilter)) return false;
      return true;
    });
    return res.json({ logs: filtered.slice(0, 120) });
  });

  app.delete('/api/logs', (_req: Request, res: Response) => {
    logBuffer.length = 0;
    return res.status(204).send();
  });

  // GET /api/project-files (metadata list)
  app.get('/api/project-files', (_req: Request, res: Response) => {
    const items = PROJECT_FILES.map((file) => {
      const fullPath = path.resolve(__dirname, file.path);
      const exists = fs.existsSync(fullPath);
      const sizeBytes = exists ? fs.statSync(fullPath).size : 0;
      return { ...file, exists, sizeBytes };
    });
    return res.json({ files: items });
  });

  // GET /api/project-file?path=... (strict allowlist read)
  app.get('/api/project-file', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    const requestedPath = typeof req.query.path === 'string' ? req.query.path.trim() : '';
    if (!ALLOWLISTED_PATHS.has(requestedPath)) {
      emitLog(
        'WARN',
        traceId,
        'c.p.t.e.GlobalExceptionHandler',
        `Rejected non-allowlisted file request path=${safeForLog(requestedPath)}`
      );
      return sendError(
        res,
        req.originalUrl.split('?')[0],
        traceId,
        'RECORD_NOT_FOUND',
        'Requested project file is not available.'
      );
    }
    const resolved = path.resolve(__dirname, requestedPath);
    const content = fs.readFileSync(resolved, 'utf8');
    const meta = PROJECT_FILES.find((f) => f.path === requestedPath)!;
    return res.json({
      ...meta,
      lineCount: content.split('\n').length,
      content,
    });
  });

  // Catch-all for unknown /api/* routes (mirrors NoHandlerFoundException)
  app.use('/api', (req: Request, res: Response) => {
    const traceId = String(res.locals.traceId);
    emitLog(
      'INFO',
      traceId,
      'c.p.t.e.GlobalExceptionHandler',
      `No handler found method=${safeForLog(req.method)} path=${safeForLog(req.originalUrl)}`
    );
    return sendError(
      res,
      req.originalUrl.split('?')[0],
      traceId,
      'ENDPOINT_NOT_FOUND',
      ERROR_META.ENDPOINT_NOT_FOUND.defaultMessage
    );
  });

  // Centralized error handler mirroring @RestControllerAdvice
  app.use('/api', (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const traceId = String(res.locals.traceId ?? resolveTraceId(null));
    if (err instanceof DomainError) {
      const level: LogEntry['level'] = err.code === 'RECORD_NOT_FOUND' ? 'INFO' : 'WARN';
      emitLog(
        level,
        traceId,
        'c.p.t.e.GlobalExceptionHandler',
        `Handled ${err.code} on path=${safeForLog(req.originalUrl)} message=${safeForLog(err.message)}`
      );
      return sendError(res, req.originalUrl.split('?')[0], traceId, err.code, err.message, err.details);
    }
    emitLog(
      'ERROR',
      traceId,
      'c.p.t.e.GlobalExceptionHandler',
      `Unhandled server exception on path=${safeForLog(req.originalUrl)} (details suppressed from response)`
    );
    return sendError(
      res,
      req.originalUrl.split('?')[0],
      traceId,
      'INTERNAL_ERROR',
      ERROR_META.INTERNAL_ERROR.defaultMessage
    );
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    emitLog(
      'INFO',
      'tr-server-start001',
      'c.p.t.PersonalFinanceTrackerApplication',
      `Server listening on http://0.0.0.0:${PORT} datasetSize=${records.length}`
    );
    console.log(`Personal Finance Tracker console listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

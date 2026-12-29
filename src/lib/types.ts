export type TransactionType = 'INCOME' | 'EXPENSE';

export interface LedgerRecord {
  id: number;
  date: string;
  type: TransactionType;
  category: string;
  merchant: string;
  amount: string;
  note: string;
}

export interface LedgerSummaryResponse {
  datasetSize: number;
  matchedCount: number;
  totalIncome: string;
  totalExpense: string;
  netBalance: string;
  seedMs: number;
  queryMs: number;
  seedBudgetMs: number;
  queryBudgetMs: number;
  seedWithinBudget: boolean;
  queryWithinBudget: boolean;
  appliedQuery: string;
  sampleRecords: LedgerRecord[];
  traceId: string;
}

export interface ApiErrorResponse {
  timestamp: string;
  status: number;
  error: string;
  code: string;
  message: string;
  path: string;
  traceId: string;
  details?: Record<string, string>;
}

export interface LogEntry {
  id: number;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  traceId: string;
  logger: string;
  message: string;
  formatted: string;
}

export interface ProjectFileMeta {
  path: string;
  language: string;
  category: string;
  summary: string;
  exists: boolean;
  sizeBytes: number;
}

export interface ProjectFileDetail extends ProjectFileMeta {
  lineCount: number;
  content: string;
}

export interface VerificationResult {
  id: string;
  name: string;
  expectedStatus: number;
  actualStatus: number;
  expectedCode: string;
  actualCode: string;
  traceId: string;
  durationMs: number;
  noStackLeak: boolean;
  passed: boolean;
  responseBody: string;
  requestSummary: string;
}

export type ViewId = 'overview' | 'ledger' | 'simulator' | 'logs' | 'files';

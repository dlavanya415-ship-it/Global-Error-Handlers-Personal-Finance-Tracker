import { FormEvent, useEffect, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { fetchSummary, formatCurrency, rawRequest } from '../lib/api';
import type { LedgerSummaryResponse, TransactionType } from '../lib/types';

interface LedgerViewProps {
  initialSummary: LedgerSummaryResponse | null;
  onSummaryUpdate: (summary: LedgerSummaryResponse) => void;
}

const ALL_CATEGORIES = [
  'Salary',
  'Freelance',
  'Dividends',
  'Refund',
  'Bonus',
  'Housing',
  'Groceries',
  'Utilities',
  'Transit',
  'Healthcare',
  'Dining',
  'Software',
  'Insurance',
];

export function LedgerView({ initialSummary, onSummaryUpdate }: LedgerViewProps) {
  const [summary, setSummary] = useState<LedgerSummaryResponse | null>(initialSummary);
  useEffect(() => {
    if (!summary && initialSummary) {
      setSummary(initialSummary);
    }
  }, [initialSummary, summary]);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [category, setCategory] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [limit, setLimit] = useState('25');
  const [loading, setLoading] = useState(false);
  const [errorJson, setErrorJson] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [seedMessage, setSeedMessage] = useState('');

  // Create Record state
  const [showCreate, setShowCreate] = useState(false);
  const [newDate, setNewDate] = useState('2026-04-01');
  const [newType, setNewType] = useState<TransactionType>('EXPENSE');
  const [newCategory, setNewCategory] = useState('Groceries');
  const [newMerchant, setNewMerchant] = useState('FreshMart');
  const [newAmount, setNewAmount] = useState('48.25');
  const [newNote, setNewNote] = useState('Manual entry');
  const [createStatus, setCreateStatus] = useState<{ ok: boolean; text: string; body?: string } | null>(null);

  async function runFilter(e?: FormEvent) {
    if (e) e.preventDefault();
    setLoading(true);
    setErrorMessage('');
    setErrorJson(null);
    const res = await fetchSummary({ q, type, category, minAmount, maxAmount, limit });
    setLoading(false);
    if (res.ok && res.data) {
      setSummary(res.data);
      onSummaryUpdate(res.data);
    } else {
      setErrorMessage(`HTTP ${res.status} — ${res.errorText}`);
      setErrorJson(res.raw.json ? JSON.stringify(res.raw.json, null, 2) : res.raw.rawBody);
    }
  }

  function resetFilters() {
    setQ('');
    setType('');
    setCategory('');
    setMinAmount('');
    setMaxAmount('');
    setLimit('25');
    setErrorMessage('');
    setErrorJson(null);
    void fetchSummary({ limit: '25' }).then((res) => {
      if (res.ok && res.data) {
        setSummary(res.data);
        onSummaryUpdate(res.data);
      }
    });
  }

  async function handleReseed(size: number) {
    setLoading(true);
    setSeedMessage('');
    setErrorMessage('');
    setErrorJson(null);
    const raw = await rawRequest(`/api/ledger/seed?size=${size}`, { method: 'POST' });
    setLoading(false);
    if (raw.status >= 200 && raw.status < 300 && raw.json) {
      const next = raw.json as LedgerSummaryResponse;
      setSummary(next);
      onSummaryUpdate(next);
      setSeedMessage(`Re-seeded ${next.datasetSize.toLocaleString('en-US')} records in ${next.seedMs.toFixed(2)} ms (traceId=${raw.traceId}).`);
    } else {
      const errObj = raw.json as { code?: string; message?: string } | null;
      setErrorMessage(`HTTP ${raw.status} — ${errObj?.code ?? 'ERROR'}: ${errObj?.message ?? raw.statusText}`);
      setErrorJson(raw.json ? JSON.stringify(raw.json, null, 2) : raw.rawBody);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setCreateStatus(null);
    const raw = await rawRequest('/api/ledger/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: newDate,
        type: newType,
        category: newCategory,
        merchant: newMerchant,
        amount: newAmount,
        note: newNote,
      }),
    });
    if (raw.status === 201) {
      setCreateStatus({
        ok: true,
        text: `201 Created — traceId=${raw.traceId}`,
        body: JSON.stringify(raw.json, null, 2),
      });
      await runFilter();
    } else {
      setCreateStatus({
        ok: false,
        text: `HTTP ${raw.status} — traceId=${raw.traceId}`,
        body: raw.json ? JSON.stringify(raw.json, null, 2) : raw.rawBody,
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Ledger Explorer</h1>
          <p className="mt-1 text-sm text-slate-600">
            Query all {summary ? summary.datasetSize.toLocaleString('en-US') : '75,000'} records with input hygiene, non-negative decimal validation, and live <span className="font-mono text-xs">queryMs</span> timings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleReseed(75000)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-seed 75,000
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            {showCreate ? 'Close Form' : 'Add Record'}
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-slate-900">POST /api/ledger/records</h2>
            <span className="text-xs text-slate-500">Try a negative amount or blank category to trigger 400 VALIDATION_FAILED</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-xs font-medium text-slate-700">
              Date
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-700">
              Type
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as TransactionType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="INCOME">INCOME</option>
                <option value="EXPENSE">EXPENSE</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-700">
              Category
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-700">
              Merchant
              <input
                type="text"
                value={newMerchant}
                onChange={(e) => setNewMerchant(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-700">
              Amount (USD)
              <input
                type="text"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-700">
              Note
              <input
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
            >
              Submit Record
            </button>
            {createStatus && (
              <span className={`font-mono text-xs font-medium ${createStatus.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                {createStatus.text}
              </span>
            )}
          </div>
          {createStatus?.body && (
            <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-100">
              {createStatus.body}
            </pre>
          )}
        </form>
      )}

      {/* Filter Bar */}
      <form onSubmit={runFilter} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="space-y-1 text-xs font-medium text-slate-700 lg:col-span-2">
            Search query (clamped to 64 chars)
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Merchant, category, or note"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </label>

          <label className="space-y-1 text-xs font-medium text-slate-700">
            Type
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">All types</option>
              <option value="INCOME">INCOME</option>
              <option value="EXPENSE">EXPENSE</option>
            </select>
          </label>

          <label className="space-y-1 text-xs font-medium text-slate-700">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">All categories</option>
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs font-medium text-slate-700">
            Min Amount
            <input
              type="text"
              placeholder="0.00"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs font-medium text-slate-700">
            Max Amount
            <input
              type="text"
              placeholder="5000.00"
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
            <label className="flex items-center gap-2">
              <span>Sample rows:</span>
              <select
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
              >
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </label>
            {summary && (
              <>
                <span aria-hidden="true">·</span>
                <span>Matched: {summary.matchedCount.toLocaleString('en-US')}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">queryMs: {summary.queryMs.toFixed(2)} ms</span>
                {summary.appliedQuery && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-700">appliedQuery=&quot;{summary.appliedQuery}&quot;</span>
                  </>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? 'Querying…' : 'Apply Filters'}
            </button>
          </div>
        </div>
      </form>

      {seedMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {seedMessage}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2">
          <p className="font-mono text-xs font-semibold text-red-800">{errorMessage}</p>
          {errorJson && (
            <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-100">
              {errorJson}
            </pre>
          )}
        </div>
      )}

      {/* Aggregation strip */}
      {summary && (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-500">Matched Income</p>
            <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
              {formatCurrency(summary.totalIncome)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Matched Expense</p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {formatCurrency(summary.totalExpense)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Matched Net</p>
            <p
              className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                Number(summary.netBalance) < 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatCurrency(summary.netBalance)}
            </p>
          </div>
        </div>
      )}

      {/* Data Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-5 py-3">ID</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Merchant</th>
                <th className="px-4 py-3">Note</th>
                <th className="px-5 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {!summary || summary.sampleRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                    No ledger records match the active filter criteria. Click Reset to view all records.
                  </td>
                </tr>
              ) : (
                summary.sampleRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-mono text-slate-500 tabular-nums">#{rec.id}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-700 tabular-nums whitespace-nowrap">{rec.date}</td>
                    <td
                      className={`px-4 py-2.5 font-mono font-medium whitespace-nowrap ${
                        rec.type === 'INCOME' ? 'text-emerald-700' : 'text-slate-700'
                      }`}
                    >
                      {rec.type}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{rec.category}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">{rec.merchant}</td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-slate-500">{rec.note}</td>
                    <td
                      className={`px-5 py-2.5 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                        rec.type === 'INCOME' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {rec.type === 'INCOME' ? '+' : '-'}
                      {formatCurrency(rec.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

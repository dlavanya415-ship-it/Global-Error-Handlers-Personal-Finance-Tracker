import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { fetchProjectFile, fetchProjectFiles } from '../lib/api';
import type { ProjectFileDetail, ProjectFileMeta } from '../lib/types';

export function ProjectFilesView() {
  const [files, setFiles] = useState<ProjectFileMeta[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [detail, setDetail] = useState<ProjectFileDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingFile, setLoadingFile] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void (async () => {
      setLoadingList(true);
      const list = await fetchProjectFiles();
      setFiles(list);
      setLoadingList(false);
      if (list.length > 0) {
        const defaultFile =
          list.find((f) => f.path.endsWith('GlobalExceptionHandler.java'))?.path ?? list[0].path;
        setSelectedPath(defaultFile);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    void (async () => {
      setLoadingFile(true);
      setCopied(false);
      const data = await fetchProjectFile(selectedPath);
      setDetail(data);
      setLoadingFile(false);
    })();
  }, [selectedPath]);

  const grouped = useMemo(() => {
    const map = new Map<string, ProjectFileMeta[]>();
    for (const file of files) {
      const list = map.get(file.category) ?? [];
      list.push(file);
      map.set(file.category, list);
    }
    return Array.from(map.entries());
  }, [files]);

  async function handleCopy() {
    if (!detail) return;
    await navigator.clipboard.writeText(detail.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleDownload() {
    if (!detail) return;
    const blob = new Blob([detail.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = detail.path.split('/').pop() ?? 'file.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Spring Boot Project Files</h1>
        <p className="mt-1 text-sm text-slate-600">
          Direct read-only view of all {files.length} Java 21 / Spring Boot 3.4.4 project files on disk — copy or download any source file.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* File Tree */}
        <aside className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4">
          {loadingList ? (
            <p className="text-xs text-slate-500">Loading project tree…</p>
          ) : (
            <div className="space-y-5 max-h-[42rem] overflow-y-auto pr-1">
              {grouped.map(([category, items]) => (
                <div key={category} className="space-y-1">
                  <p className="px-2 text-xs font-semibold text-slate-500">{category}</p>
                  {items.map((file) => {
                    const name = file.path.split('/').pop() ?? file.path;
                    const active = file.path === selectedPath;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        title={file.path}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-blue-50 font-semibold text-blue-800'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate font-mono">{name}</span>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                          {file.sizeBytes > 0 ? `${(file.sizeBytes / 1024).toFixed(1)}k` : '0k'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Source Viewer */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-8 flex flex-col overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate font-mono text-xs font-semibold text-slate-900">
                {detail?.path ?? selectedPath}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {detail?.summary ?? ''}
                {detail ? ` · ${detail.lineCount} lines` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!detail}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!detail}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          </div>

          <div className="flex-1 bg-slate-950">
            {loadingFile || !detail ? (
              <p className="p-6 font-mono text-xs text-slate-400">Loading source…</p>
            ) : (
              <pre className="max-h-[38rem] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-100">
                {detail.content}
              </pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

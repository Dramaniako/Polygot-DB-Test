import React, { useState } from 'react';
import { Terminal, ChevronDown, ChevronRight, Clock } from 'lucide-react';

function engineBadge(engine) {
  switch (engine) {
    case 'MySQL':
      return 'bg-sky-500/20 text-sky-300 border-sky-500/30';
    case 'MongoDB':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
    case 'Stitch':
      return 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30';
    case 'Skipped':
      return 'bg-slate-700/60 text-slate-300 border-slate-600';
    default:
      return 'bg-slate-700 text-slate-300 border-slate-600';
  }
}

export default function QueryTrace({ latestTrace, traceHistory = [] }) {
  const [showHistory, setShowHistory] = useState(false);

  const activeTrace = latestTrace || traceHistory[0] || null;
  const olderTraces = activeTrace
    ? traceHistory.filter((t) => t.id !== activeTrace.id)
    : [];

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/95">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/70 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Execution Log &amp; Query Trace
          </span>
        </div>

        {activeTrace && (
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-200">
              {activeTrace.title}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Clock className="h-3 w-3" />
              {activeTrace.totalDurationMs}ms
            </span>
          </div>
        )}
      </div>

      {!activeTrace ? (
        <div className="p-4 text-center font-mono text-xs text-slate-500">
          Menunggu aksi pengguna untuk menampilkan jejak eksekusi SQL &amp; NoSQL...
        </div>
      ) : (
        <div className="p-3">
          <div className="space-y-1.5">
            {activeTrace.steps.map((step) => (
              <div
                key={`${activeTrace.id}-${step.step}`}
                className={`flex flex-col gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] sm:flex-row sm:items-start sm:justify-between ${
                  step.status === 'error'
                    ? 'border-rose-500/40 bg-rose-950/30'
                    : step.status === 'skipped'
                    ? 'border-slate-700/70 bg-slate-900/60 opacity-80'
                    : 'border-slate-800 bg-slate-950/50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-400">[{step.step}]</span>
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[10px] font-bold ${engineBadge(
                        step.engine
                      )}`}
                    >
                      {step.engine}
                    </span>
                    <span className="break-all font-semibold text-slate-100">
                      {step.operation}
                    </span>
                  </div>
                  {step.detail && (
                    <div className="mt-0.5 pl-6 font-sans text-[11px] text-slate-400">
                      {step.detail}
                    </div>
                  )}
                </div>

                <span className="shrink-0 pl-6 font-mono text-[10px] text-slate-500 sm:pl-2">
                  {step.durationMs}ms
                </span>
              </div>
            ))}
          </div>

          {olderTraces.length > 0 && (
            <div className="mt-2.5 border-t border-slate-800 pt-2">
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 hover:text-slate-200"
              >
                {showHistory ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>Riwayat Operasi Sebelumnya ({olderTraces.length})</span>
              </button>

              {showHistory && (
                <div className="mt-2 space-y-1.5">
                  {olderTraces.slice(0, 6).map((old) => (
                    <div
                      key={old.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-2.5 py-1.5 font-mono text-[11px]"
                    >
                      <span className="truncate text-slate-300">
                        <span className="text-slate-500">{old.timestamp}</span> • {old.title}
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {old.steps.length} steps ({old.totalDurationMs}ms)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

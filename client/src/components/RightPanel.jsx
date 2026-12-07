import React, { useState } from 'react';
import { PanelRightClose } from 'lucide-react';
import ConnectionBar from './ConnectionBar';
import QueryTrace from './QueryTrace';
import SqlViewer from './SqlViewer';
import NoSqlViewer from './NoSqlViewer';

export default function RightPanel({ state, latestTrace, traceHistory, highlights, onClose }) {
  const [viewMode, setViewMode] = useState('all'); // 'all' | 'sql' | 'nosql' | 'trace'

  const filterButtons = [
    { id: 'all', label: 'Semua' },
    { id: 'trace', label: 'Trace' },
    { id: 'sql', label: 'SQL' },
    { id: 'nosql', label: 'NoSQL' },
  ];

  return (
    <section className="flex h-full flex-col bg-slate-950 text-slate-100">
      {/* Compact Inspector Header */}
      <div className="space-y-2.5 border-b border-slate-800 bg-slate-900/95 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Status Database
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex gap-0.5 rounded-lg bg-slate-950 p-0.5 ring-1 ring-slate-800">
              {filterButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setViewMode(btn.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    viewMode === btn.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 transition hover:bg-slate-700 hover:text-white"
                title="Tutup panel Status Database"
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <ConnectionBar connections={state?.connections} />
      </div>

      {/* Scrollable Inspector Canvas */}
      <div className="dark-scroll flex-1 space-y-4 overflow-y-auto p-4">
        {(viewMode === 'all' || viewMode === 'trace') && (
          <QueryTrace latestTrace={latestTrace} traceHistory={traceHistory} />
        )}

        {(viewMode === 'all' || viewMode === 'sql') && (
          <SqlViewer sql={state?.sql} highlights={highlights?.sql} />
        )}

        {(viewMode === 'all' || viewMode === 'nosql') && (
          <NoSqlViewer nosql={state?.nosql} highlights={highlights?.nosql} />
        )}
      </div>
    </section>
  );
}

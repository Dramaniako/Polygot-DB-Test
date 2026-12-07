import React from 'react';
import { Braces } from 'lucide-react';

function renderPrimitive(val) {
  if (val === null) return <span className="text-slate-500">null</span>;
  if (typeof val === 'boolean') {
    return <span className="font-semibold text-violet-300">{String(val)}</span>;
  }
  if (typeof val === 'number') {
    return <span className="text-sky-300">{val}</span>;
  }
  return <span className="text-amber-200">&quot;{String(val)}&quot;</span>;
}

function JsonObjectView({ obj, pathPrefix = '', highlightSet, indent = 2 }) {
  const entries = Object.entries(obj || {});
  const pad = ' '.repeat(indent);

  return (
    <>
      {entries.map(([key, val], idx) => {
        const fullPath = pathPrefix ? `${pathPrefix}.${key}` : key;
        const isHighlighted = highlightSet.has(fullPath);
        const comma = idx < entries.length - 1 ? ',' : '';

        if (Array.isArray(val)) {
          const isActivityLogs = fullPath === 'activity_logs';
          return (
            <div
              key={fullPath}
              className={`rounded px-1 ${isHighlighted ? 'animate-nosql-highlight' : ''}`}
            >
              <span>{pad}</span>
              <span className="text-cyan-300">&quot;{key}&quot;</span>
              <span className="text-slate-400">: [</span>
              {isHighlighted && (
                <span className="ml-2 rounded bg-emerald-400/20 px-1 py-0.2 text-[9px] font-bold text-emerald-300">
                  MODIFIED
                </span>
              )}
              {val.length === 0 ? (
                <span className="text-slate-400">]{comma}</span>
              ) : (
                <>
                  {val.map((item, itemIdx) => {
                    const itemComma = itemIdx < val.length - 1 ? ',' : '';
                    const isLatestLog =
                      isActivityLogs && isHighlighted && itemIdx === val.length - 1;
                    if (typeof item === 'object' && item !== null) {
                      return (
                        <div
                          key={`${fullPath}-${itemIdx}`}
                          className={`ml-4 rounded px-1 ${
                            isLatestLog ? 'animate-nosql-highlight' : ''
                          }`}
                        >
                          <span className="text-slate-400">{pad}</span>
                          <span className="text-slate-500">{JSON.stringify(item)}</span>
                          <span className="text-slate-400">{itemComma}</span>
                          {isLatestLog && (
                            <span className="ml-2 rounded bg-emerald-400/20 px-1 py-0.2 text-[9px] font-bold text-emerald-300">
                              NEW LOG
                            </span>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div key={`${fullPath}-${itemIdx}`} className="ml-4">
                        <span>{pad}</span>
                        {renderPrimitive(item)}
                        <span className="text-slate-400">{itemComma}</span>
                      </div>
                    );
                  })}
                  <div>
                    <span>{pad}</span>
                    <span className="text-slate-400">]{comma}</span>
                  </div>
                </>
              )}
            </div>
          );
        }

        if (typeof val === 'object' && val !== null) {
          return (
            <div
              key={fullPath}
              className={`rounded px-1 ${isHighlighted ? 'animate-nosql-highlight' : ''}`}
            >
              <span>{pad}</span>
              <span className="text-cyan-300">&quot;{key}&quot;</span>
              <span className="text-slate-400">: {'{'}</span>
              {isHighlighted && (
                <span className="ml-2 rounded bg-emerald-400/20 px-1 py-0.2 text-[9px] font-bold text-emerald-300">
                  UPDATED
                </span>
              )}
              <div>
                <JsonObjectView
                  obj={val}
                  pathPrefix={fullPath}
                  highlightSet={highlightSet}
                  indent={indent + 2}
                />
              </div>
              <div>
                <span>{pad}</span>
                <span className="text-slate-400">{'}'}{comma}</span>
              </div>
            </div>
          );
        }

        return (
          <div
            key={fullPath}
            className={`rounded px-1 ${isHighlighted ? 'animate-nosql-highlight' : ''}`}
          >
            <span>{pad}</span>
            <span className="text-cyan-300">&quot;{key}&quot;</span>
            <span className="text-slate-400">: </span>
            {renderPrimitive(val)}
            <span className="text-slate-400">{comma}</span>
            {isHighlighted && (
              <span className="ml-2 rounded bg-emerald-400/20 px-1 py-0.2 text-[9px] font-bold text-emerald-300">
                CHANGED
              </span>
            )}
          </div>
        );
      })}
    </>
  );
}

export default function NoSqlViewer({ nosql, highlights }) {
  const docs = nosql?.property_details || [];

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
            Live NoSQL Viewer (MongoDB — kosmo_nosql.property_details)
          </h3>
        </div>
        <span className="font-mono text-[10px] text-slate-400">{docs.length} documents</span>
      </div>

      <div className="space-y-2.5">
        {docs.map((doc) => {
          const propHighlights = highlights?.[doc.sql_property_id] || highlights?.[String(doc.sql_property_id)] || [];
          const highlightSet = new Set(propHighlights);
          const hasChanges = highlightSet.size > 0;

          return (
            <div
              key={doc._id || doc.sql_property_id}
              className={`overflow-hidden rounded-xl border bg-slate-900/95 transition ${
                hasChanges
                  ? 'border-emerald-500/60 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5">
                <div className="flex items-center gap-2 font-mono text-xs">
                  <Braces className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="font-bold text-emerald-300">
                    sql_property_id: {doc.sql_property_id}
                  </span>
                  <span className="hidden text-[10px] text-slate-500 sm:inline">
                    _id: {doc._id}
                  </span>
                </div>
                {hasChanges && (
                  <span className="animate-pulse rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    DOC UPDATED
                  </span>
                )}
              </div>

              <pre className="dark-scroll overflow-x-auto whitespace-pre p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                <span className="text-slate-400">{'{'}</span>
                <JsonObjectView obj={doc} highlightSet={highlightSet} />
                <span className="text-slate-400">{'}'}</span>
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}

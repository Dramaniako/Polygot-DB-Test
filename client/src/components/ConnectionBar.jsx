import React from 'react';
import { Database, Server } from 'lucide-react';

export default function ConnectionBar({ connections }) {
  const mysql = connections?.mysql || {};
  const mongo = connections?.mongodb || {};

  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {/* MySQL Strip */}
      <div
        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
          mysql.connected
            ? 'border-sky-500/25 bg-sky-950/30'
            : 'border-rose-500/35 bg-rose-950/35'
        }`}
        title={mysql.error || `${mysql.user || 'root'}@${mysql.host || 'localhost'}:${mysql.port || 3306}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              mysql.connected ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
          />
          <Database className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate font-mono text-[11px] font-semibold text-slate-200">
            MySQL • <span className="text-sky-300">{mysql.database || 'kosmo_sql'}</span>
          </span>
        </div>
        <span className="shrink-0 font-mono text-[10px] text-slate-400">
          {mysql.connected ? `${mysql.latencyMs ?? 0}ms` : 'ERR'}
        </span>
      </div>

      {/* MongoDB Strip */}
      <div
        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
          mongo.connected
            ? 'border-emerald-500/25 bg-emerald-950/25'
            : 'border-rose-500/35 bg-rose-950/35'
        }`}
        title={mongo.error || `${mongo.uri || 'mongodb://localhost:27017'}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              mongo.connected ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
          />
          <Server className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span className="truncate font-mono text-[11px] font-semibold text-slate-200">
            MongoDB • <span className="text-emerald-300">{mongo.database || 'kosmo_nosql'}</span>
          </span>
        </div>
        <span className="shrink-0 font-mono text-[10px] text-slate-400">
          {mongo.connected ? `${mongo.latencyMs ?? 0}ms` : 'ERR'}
        </span>
      </div>
    </div>
  );
}

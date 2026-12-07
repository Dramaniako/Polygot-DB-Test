import React, { useState } from 'react';
import { Table2, Users } from 'lucide-react';

function renderStatusCell(val) {
  const s = String(val);
  if (['active', 'confirmed', 'settlement'].includes(s)) {
    return (
      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
        {s}
      </span>
    );
  }
  if (['pending_payment', 'unpaid'].includes(s)) {
    return (
      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/30">
        {s}
      </span>
    );
  }
  if (['full', 'cancelled', 'refunded'].includes(s)) {
    return (
      <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300 ring-1 ring-rose-500/30">
        {s}
      </span>
    );
  }
  return <span className="font-mono text-slate-300">{s}</span>;
}

function SqlTable({ name, rows, columns, highlightIds = [] }) {
  const highlightSet = new Set(highlightIds);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/90">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <Table2 className="h-3.5 w-3.5 text-sky-400" />
          <span className="font-mono text-xs font-bold text-sky-300">
            kosmo_sql.{name}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {highlightSet.size > 0 && (
            <span className="animate-pulse rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
              {highlightSet.size} ROW CHANGED
            </span>
          )}
          <span className="font-mono text-[10px] text-slate-400">{rows.length} rows</span>
        </div>
      </div>

      <div className="dark-scroll overflow-x-auto">
        <table className="w-full border-collapse text-left font-mono text-[11px]">
          <thead>
            <tr className="border-b border-slate-800/80 bg-slate-950/60 text-slate-400">
              {columns.map((col) => (
                <th key={col.key} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-3 text-center text-slate-500">
                  (empty)
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const isHighlighted = highlightSet.has(row.id);
                return (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      isHighlighted ? 'animate-sql-highlight' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    {columns.map((col, colIdx) => {
                      const raw = row[col.key];
                      const display =
                        col.type === 'status' ? (
                          renderStatusCell(raw)
                        ) : col.type === 'money' ? (
                          <span className="text-slate-200">
                            Rp{Number(raw || 0).toLocaleString('id-ID')}
                          </span>
                        ) : raw === null || raw === undefined ? (
                          <span className="italic text-slate-500">NULL</span>
                        ) : (
                          <span className={col.key === 'id' ? 'font-bold text-sky-300' : 'text-slate-200'}>
                            {String(raw)}
                          </span>
                        );

                      return (
                        <td key={col.key} className="whitespace-nowrap px-2.5 py-1.5">
                          <div className="flex items-center gap-1.5">
                            {display}
                            {colIdx === 0 && isHighlighted && (
                              <span className="rounded bg-sky-400/20 px-1 py-0.2 text-[9px] font-bold text-sky-300">
                                UPDATED
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function SqlViewer({ sql, highlights }) {
  const [showUsers, setShowUsers] = useState(false);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-sky-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
            Live SQL Viewer (MySQL — Relasional &amp; ACID)
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setShowUsers((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition ${
            showUsers
              ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
              : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="h-3 w-3" />
          <span>{showUsers ? 'Sembunyikan users' : 'Tampilkan users'}</span>
        </button>
      </div>

      <SqlTable
        name="properties"
        rows={sql?.properties || []}
        highlightIds={highlights?.properties || []}
        columns={[
          { key: 'id', label: 'id' },
          { key: 'owner_id', label: 'owner_id' },
          { key: 'title', label: 'title' },
          { key: 'city', label: 'city' },
          { key: 'monthly_price', label: 'monthly_price', type: 'money' },
          { key: 'available_rooms', label: 'avail_rooms' },
          { key: 'status', label: 'status', type: 'status' },
        ]}
      />

      <SqlTable
        name="bookings"
        rows={sql?.bookings || []}
        highlightIds={highlights?.bookings || []}
        columns={[
          { key: 'id', label: 'id' },
          { key: 'property_id', label: 'prop_id' },
          { key: 'tenant_id', label: 'tenant_id' },
          { key: 'check_in', label: 'check_in' },
          { key: 'months', label: 'months' },
          { key: 'total_amount', label: 'total_amount', type: 'money' },
          { key: 'status', label: 'status', type: 'status' },
        ]}
      />

      <SqlTable
        name="payments"
        rows={sql?.payments || []}
        highlightIds={highlights?.payments || []}
        columns={[
          { key: 'id', label: 'id' },
          { key: 'booking_id', label: 'booking_id' },
          { key: 'amount', label: 'amount', type: 'money' },
          { key: 'status', label: 'status', type: 'status' },
          { key: 'paid_at', label: 'paid_at' },
        ]}
      />

      {showUsers && (
        <SqlTable
          name="users"
          rows={sql?.users || []}
          highlightIds={highlights?.users || []}
          columns={[
            { key: 'id', label: 'id' },
            { key: 'name', label: 'name' },
            { key: 'email', label: 'email' },
            { key: 'role', label: 'role' },
          ]}
        />
      )}
    </div>
  );
}

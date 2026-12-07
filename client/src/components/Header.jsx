import React from 'react';
import {
  Layers,
  Building2,
  ReceiptText,
  SlidersHorizontal,
  Terminal,
  Network,
  RefreshCw,
  RotateCcw,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { formatIsoTime } from '../lib/format';

export default function Header({
  activeTab,
  onTabChange,
  pendingCount = 0,
  connections,
  socketConnected,
  syncedAt,
  inspectorOpen,
  onToggleInspector,
  isBusy,
  onRefresh,
  onReset,
}) {
  const mysqlOk = Boolean(connections?.mysql?.connected);
  const mongoOk = Boolean(connections?.mongodb?.connected);

  const navItems = [
    { id: 'properties', label: 'Katalog Kos', icon: Building2 },
    { id: 'bookings', label: 'Booking', icon: ReceiptText, badge: pendingCount > 0 ? pendingCount : null },
    { id: 'nosql', label: 'Atribut NoSQL', icon: SlidersHorizontal },
    { id: 'query', label: 'Query Console', icon: Terminal },
    { id: 'diagrams', label: 'Diagram Skema', icon: Network },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:px-5">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
            <Layers className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight text-slate-900">KOSMO</span>
              <span className="hidden text-[11px] font-medium text-slate-400 sm:inline">
                Polyglot SQL + NoSQL
              </span>
            </div>
          </div>
        </div>

        {/* Center Primary Navigation */}
        <nav className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge !== null && item.badge !== undefined && (
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[10px] font-bold text-amber-800">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {/* Compact DB Connection Dots */}
          <div
            className="hidden items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 md:flex"
            title={`WS: ${socketConnected ? 'Aktif' : 'Connecting'}${syncedAt ? ` • Sync ${formatIsoTime(syncedAt)}` : ''}`}
          >
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${mysqlOk ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              <span>MySQL</span>
            </span>
            <span className="text-slate-300">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${mongoOk ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              <span>MongoDB</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleInspector}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              inspectorOpen
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title={inspectorOpen ? 'Sembunyikan panel Status DB' : 'Tampilkan panel Status DB'}
          >
            {inspectorOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Status DB</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isBusy}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            title="Stitch & Refresh Snapshot"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={isBusy}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
            title="Kembalikan MySQL & MongoDB ke data awal"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>
    </header>
  );
}

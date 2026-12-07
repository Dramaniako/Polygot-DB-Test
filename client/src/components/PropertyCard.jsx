import React from 'react';
import {
  MapPin,
  BedDouble,
  User,
  CalendarPlus,
  SlidersHorizontal,
  History,
  Pencil,
  Trash2,
} from 'lucide-react';
import { formatRupiah } from '../lib/format';

function formatRuleValue(val) {
  if (typeof val === 'boolean') return val ? 'Ya' : 'Tidak';
  return String(val);
}

export default function PropertyCard({
  property,
  onBook,
  onEditNoSql,
  onEditSql,
  onDelete,
}) {
  const isFull = property.available_rooms <= 0 || property.status === 'full';
  const ruleEntries = Object.entries(property.house_rules || {});
  const recentLog =
    property.activity_logs && property.activity_logs.length > 0
      ? property.activity_logs[property.activity_logs.length - 1]
      : null;

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow">
      <div className="space-y-3">
        {/* Top Source & Room Availability */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-medium text-slate-400">
            MySQL #{property.id} • MongoDB
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              isFull ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            <BedDouble className="h-3 w-3" />
            {isFull ? 'Penuh' : `${property.available_rooms} Kamar`}
          </span>
        </div>

        {/* Title, Meta & Price */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-slate-900">{property.title}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3 text-slate-400" />
                {property.city}
              </span>
              <span className="inline-flex items-center gap-1">
                <User className="h-3 w-3 text-slate-400" />
                {property.owner_name}
              </span>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div className="text-sm font-extrabold text-indigo-600">
              {formatRupiah(property.monthly_price)}
            </div>
            <div className="text-[10px] text-slate-400">/ bulan</div>
          </div>
        </div>

        {/* Facilities */}
        <div>
          <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Fasilitas</div>
          <div className="flex flex-wrap gap-1.5">
            {(property.facilities || []).length > 0 ? (
              property.facilities.map((fac, idx) => (
                <span
                  key={`${fac}-${idx}`}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                >
                  {fac}
                </span>
              ))
            ) : (
              <span className="text-xs italic text-slate-400">Belum ada fasilitas</span>
            )}
          </div>
        </div>

        {/* House Rules */}
        {ruleEntries.length > 0 && (
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="mb-1 text-[11px] font-semibold text-slate-400">Aturan Rumah</div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {ruleEntries.map(([key, val]) => (
                <div key={key} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-mono text-slate-500">{key}</span>
                  <span
                    className={`truncate font-medium ${
                      typeof val === 'boolean'
                        ? val
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                        : 'text-slate-700'
                    }`}
                  >
                    {formatRuleValue(val)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Latest Activity */}
        {recentLog && (
          <div className="flex items-center gap-1.5 truncate text-[11px] text-slate-400">
            <History className="h-3 w-3 shrink-0" />
            <span className="font-mono font-semibold text-slate-600">{recentLog.action}</span>
            <span>•</span>
            <span className="truncate">{recentLog.detail}</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => onBook(property)}
          disabled={isFull}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
        >
          <CalendarPlus className="h-3.5 w-3.5" />
          <span>{isFull ? 'Penuh' : 'Book Kamar'}</span>
        </button>

        <button
          type="button"
          onClick={() => onEditNoSql(property.id)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
          title="Edit fasilitas & house rules di MongoDB"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>NoSQL</span>
        </button>

        <button
          type="button"
          onClick={() => onEditSql(property)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
          title="Edit harga, kota, atau stok di MySQL"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>SQL</span>
        </button>

        <button
          type="button"
          onClick={() => onDelete(property)}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
          title="Hapus properti dari MySQL & MongoDB"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

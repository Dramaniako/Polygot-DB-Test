import React, { useEffect, useState } from 'react';
import { X, CalendarPlus, ShieldCheck, Database, ArrowRight } from 'lucide-react';
import { formatRupiah } from '../lib/format';

function defaultCheckInDate() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export default function BookingModal({
  property,
  tenants,
  isBusy,
  onClose,
  onSubmit,
}) {
  const [tenantId, setTenantId] = useState(tenants[0]?.id || '');
  const [checkIn, setCheckIn] = useState(defaultCheckInDate());
  const [months, setMonths] = useState(1);

  useEffect(() => {
    if (tenants.length > 0 && !tenantId) {
      setTenantId(tenants[0].id);
    }
  }, [tenants, tenantId]);

  if (!property) return null;

  const totalAmount = Number(property.monthly_price) * Number(months || 1);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({
      property_id: property.id,
      tenant_id: Number(tenantId),
      check_in: checkIn,
      months: Number(months),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <CalendarPlus className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Buat Booking Baru</h3>
              <p className="text-xs text-slate-500">
                {property.title} ({property.city})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pilih Penyewa (MySQL `users` role = tenant)
            </label>
            <select
              value={tenantId}
              onChange={(e) => setTenantId(Number(e.target.value))}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.id} — {t.name} ({t.email})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tanggal Check-In
              </label>
              <input
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Durasi Sewa (Bulan)
              </label>
              <input
                type="number"
                min={1}
                max={24}
                value={months}
                onChange={(e) => setMonths(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          {/* Summary Box */}
          <div className="flex items-center justify-between rounded-xl bg-indigo-50 px-4 py-3 ring-1 ring-indigo-100">
            <div>
              <div className="text-xs font-medium text-indigo-700">
                Total Tagihan ({months} bulan × {formatRupiah(property.monthly_price)})
              </div>
              <div className="text-[11px] text-indigo-600/80">
                Sisa kamar akan berkurang: {property.available_rooms} → {Math.max(0, property.available_rooms - 1)}
              </div>
            </div>
            <div className="text-lg font-extrabold text-indigo-700">
              {formatRupiah(totalAmount)}
            </div>
          </div>

          {/* Polyglot execution preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-800">
              <Database className="h-3.5 w-3.5 text-sky-600" />
              <span>Simulasi Eksekusi Polyglot yang Akan Berjalan:</span>
            </div>
            <ul className="space-y-1 font-mono text-[11px]">
              <li className="flex items-center gap-1.5 text-sky-700">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>MySQL: BEGIN → UPDATE properties → INSERT bookings &amp; payments → COMMIT</span>
              </li>
              <li className="flex items-center gap-1.5 text-emerald-700">
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                <span>MongoDB: updateOne ($push activity_logs ke property_details)</span>
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>{isBusy ? 'Memproses...' : 'Konfirmasi & Eksekusi Transaksi'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

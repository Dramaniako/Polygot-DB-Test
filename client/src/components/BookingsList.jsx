import React from 'react';
import { CheckCircle2, XCircle, Clock, CreditCard, Calendar, Trash2 } from 'lucide-react';
import { formatRupiah } from '../lib/format';

function bookingBadge(status) {
  switch (status) {
    case 'confirmed':
      return 'bg-emerald-50 text-emerald-700';
    case 'cancelled':
      return 'bg-rose-50 text-rose-700';
    default:
      return 'bg-amber-50 text-amber-700';
  }
}

function paymentBadge(status) {
  switch (status) {
    case 'settlement':
      return 'bg-emerald-100/80 text-emerald-800';
    case 'refunded':
      return 'bg-rose-100/80 text-rose-800';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

export default function BookingsList({ bookings, isBusy, onAction, onDelete }) {
  if (!bookings || bookings.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
        Belum ada transaksi booking. Buat booking baru melalui tab Katalog Kos.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {bookings.map((b) => {
        const isPending = b.status === 'pending_payment';
        const isCancelled = b.status === 'cancelled';

        return (
          <div
            key={b.id}
            className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-slate-300"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-slate-700">#{b.id}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${bookingBadge(b.status)}`}>
                    {b.status}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${paymentBadge(b.payment_status)}`}>
                    {b.payment_status}
                  </span>
                </div>

                <h4 className="text-sm font-bold text-slate-900">
                  {b.property_title}{' '}
                  <span className="font-normal text-slate-500">• {b.property_city}</span>
                </h4>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span>
                    Penyewa: <strong className="font-semibold text-slate-700">{b.tenant_name}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    {b.check_in} ({b.months} bln)
                  </span>
                  {b.paid_at && (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Clock className="h-3.5 w-3.5" />
                      {b.paid_at}
                    </span>
                  )}
                </div>
              </div>

              <div className="text-right">
                <div className="text-sm font-extrabold text-slate-900">
                  {formatRupiah(b.total_amount)}
                </div>
                <div className="font-mono text-[11px] text-slate-400">
                  pay #{b.payment_id ?? '-'}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
              {isPending && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onAction(b.id, 'settle')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>Bayar (Settlement)</span>
                </button>
              )}

              {!isCancelled ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onAction(b.id, 'cancel')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Batalkan</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Dibatalkan
                </span>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDelete(b)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                title="Hapus permanen dari MySQL"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

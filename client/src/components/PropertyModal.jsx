import React, { useEffect, useState } from 'react';
import { X, Building2, Database, ShieldCheck, ArrowRight } from 'lucide-react';

export default function PropertyModal({
  modalState,
  owners,
  isBusy,
  onClose,
  onSubmit,
}) {
  const isEdit = modalState?.mode === 'edit';
  const targetProp = modalState?.property || null;

  const [ownerId, setOwnerId] = useState(owners[0]?.id || '');
  const [title, setTitle] = useState('');
  const [city, setCity] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState(1500000);
  const [availableRooms, setAvailableRooms] = useState(3);
  const [facilitiesText, setFacilitiesText] = useState('AC, WiFi 100Mbps, Kamar Mandi Dalam');
  const [curfew, setCurfew] = useState('23:00');
  const [petAllowed, setPetAllowed] = useState(false);

  useEffect(() => {
    if (!modalState) return;
    if (isEdit && targetProp) {
      setOwnerId(targetProp.owner_id);
      setTitle(targetProp.title || '');
      setCity(targetProp.city || '');
      setMonthlyPrice(Number(targetProp.monthly_price || 0));
      setAvailableRooms(Number(targetProp.available_rooms || 0));
    } else {
      setOwnerId(owners[0]?.id || '');
      setTitle('');
      setCity('Yogyakarta');
      setMonthlyPrice(1750000);
      setAvailableRooms(3);
      setFacilitiesText('AC, WiFi 100Mbps, Kamar Mandi Dalam');
      setCurfew('23:00');
      setPetAllowed(false);
    }
  }, [modalState, isEdit, targetProp, owners]);

  if (!modalState) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isEdit && targetProp) {
      onSubmit({
        mode: 'edit',
        propertyId: targetProp.id,
        payload: {
          title: title.trim(),
          city: city.trim(),
          monthly_price: Number(monthlyPrice),
          available_rooms: Number(availableRooms),
        },
      });
      return;
    }

    const facilities = facilitiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    onSubmit({
      mode: 'create',
      payload: {
        owner_id: Number(ownerId),
        title: title.trim(),
        city: city.trim(),
        monthly_price: Number(monthlyPrice),
        available_rooms: Number(availableRooms),
        facilities,
        house_rules: {
          curfew: curfew.trim() || '23:00',
          pet_allowed: Boolean(petAllowed),
        },
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isEdit ? `Edit Data SQL Properti #${targetProp?.id}` : 'Tambah Properti Kos Baru (Polyglot)'}
              </h3>
              <p className="text-xs text-slate-500">
                {isEdit
                  ? 'Memperbarui tabel properties di MySQL dan mencatat log di MongoDB'
                  : 'Menyimpan master data ke MySQL dan atribut fleksibel ke MongoDB'}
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

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          {!isEdit && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Pemilik Kos (MySQL `users` role = owner)
              </label>
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(Number(e.target.value))}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              >
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.id} — {o.name} ({o.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Kos / Properti
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="mis. Kos Anggrek Residence"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Kota
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
                placeholder="mis. Yogyakarta"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Harga per Bulan (Rp)
              </label>
              <input
                type="number"
                min={100000}
                step={50000}
                value={monthlyPrice}
                onChange={(e) => setMonthlyPrice(Number(e.target.value))}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Kamar Tersedia
              </label>
              <input
                type="number"
                min={0}
                max={200}
                value={availableRooms}
                onChange={(e) => setAvailableRooms(Math.max(0, Number(e.target.value) || 0))}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          {!isEdit && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Fasilitas Awal (MongoDB Array — pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  value={facilitiesText}
                  onChange={(e) => setFacilitiesText(e.target.value)}
                  placeholder="AC, WiFi 100Mbps, Kamar Mandi Dalam"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jam Malam (house_rules.curfew)
                  </label>
                  <input
                    type="text"
                    value={curfew}
                    onChange={(e) => setCurfew(e.target.value)}
                    placeholder="23:00 atau Bebas 24 Jam"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="flex items-end pb-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={petAllowed}
                      onChange={(e) => setPetAllowed(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Boleh Hewan Peliharaan (pet_allowed)</span>
                  </label>
                </div>
              </div>
            </>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-800">
              <Database className="h-3.5 w-3.5 text-sky-600" />
              <span>Operasi Polyglot yang Akan Dijalankan:</span>
            </div>
            <ul className="space-y-1 font-mono text-[11px]">
              <li className="flex items-center gap-1.5 text-sky-700">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isEdit
                    ? `MySQL: UPDATE properties SET title, city, monthly_price, available_rooms WHERE id = ${targetProp?.id}`
                    : 'MySQL: INSERT INTO properties (...) VALUES (...)'}
                </span>
              </li>
              <li className="flex items-center gap-1.5 text-emerald-700">
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isEdit
                    ? 'MongoDB: property_details.updateOne ($push activity_logs)'
                    : 'MongoDB: property_details.insertOne({ sql_property_id, facilities, house_rules, activity_logs })'}
                </span>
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>
                {isBusy
                  ? 'Menyimpan...'
                  : isEdit
                  ? 'Simpan Perubahan SQL'
                  : 'Buat Properti (SQL + NoSQL)'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

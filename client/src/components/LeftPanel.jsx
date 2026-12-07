import React, { useMemo, useState } from 'react';
import { Plus, Filter } from 'lucide-react';
import PropertyCard from './PropertyCard';
import BookingsList from './BookingsList';
import NoSqlEditor from './NoSqlEditor';
import QueryConsole from './QueryConsole';
import SchemaDiagrams from './SchemaDiagrams';

export default function LeftPanel({
  activeTab,
  inspectorOpen,
  stitchedProperties,
  enrichedBookings,
  selectedNoSqlPropId,
  onSelectNoSqlProp,
  isBusy,
  onOpenBookingModal,
  onOpenCreateProperty,
  onEditPropertySql,
  onDeleteProperty,
  onEditNoSqlForProperty,
  onBookingAction,
  onDeleteBooking,
  onSaveNoSql,
  onQueryExecuted,
}) {
  const [cityFilter, setCityFilter] = useState('');
  const [facilityFilter, setFacilityFilter] = useState('');
  const [petOnlyFilter, setPetOnlyFilter] = useState(false);

  const cities = useMemo(() => {
    const set = new Set(stitchedProperties.map((p) => p.city).filter(Boolean));
    return Array.from(set).sort();
  }, [stitchedProperties]);

  const filteredProperties = useMemo(() => {
    const facQuery = facilityFilter.trim().toLowerCase();
    return stitchedProperties.filter((p) => {
      if (cityFilter && p.city !== cityFilter) return false;
      if (facQuery) {
        const hasFac = (p.facilities || []).some((f) => String(f).toLowerCase().includes(facQuery));
        if (!hasFac) return false;
      }
      if (petOnlyFilter && p.house_rules?.pet_allowed !== true) return false;
      return true;
    });
  }, [stitchedProperties, cityFilter, facilityFilter, petOnlyFilter]);

  return (
    <section className="flex h-full flex-col bg-slate-50/70">
      <div className="light-scroll flex-1 overflow-y-auto p-4 lg:p-6">
        <div className="mx-auto max-w-6xl space-y-5">
          {activeTab === 'properties' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-base font-bold text-slate-900">Katalog Properti Kos</h1>
                  <p className="text-xs text-slate-500">
                    Data relasional MySQL dan atribut fleksibel MongoDB digabung otomatis via{' '}
                    <code className="font-mono text-slate-700">sql_property_id</code>.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onOpenCreateProperty}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Kos</span>
                </button>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 text-xs shadow-sm">
                <Filter className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <select
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="">Semua Kota</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={facilityFilter}
                  onChange={(e) => setFacilityFilter(e.target.value)}
                  placeholder="Cari fasilitas (AC, WiFi, Parkir...)"
                  className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-emerald-500 focus:bg-white"
                />

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={petOnlyFilter}
                    onChange={(e) => setPetOnlyFilter(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>Pet Allowed</span>
                </label>

                <span className="ml-auto font-mono text-[11px] text-slate-400">
                  {filteredProperties.length}/{stitchedProperties.length}
                </span>
              </div>

              {filteredProperties.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
                  Tidak ada properti yang cocok dengan filter saat ini.
                </div>
              ) : (
                <div
                  className={`grid gap-4 ${
                    inspectorOpen
                      ? 'grid-cols-1 md:grid-cols-2'
                      : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
                  }`}
                >
                  {filteredProperties.map((prop) => (
                    <PropertyCard
                      key={prop.id}
                      property={prop}
                      onBook={onOpenBookingModal}
                      onEditNoSql={onEditNoSqlForProperty}
                      onEditSql={onEditPropertySql}
                      onDelete={onDeleteProperty}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'bookings' && (
            <>
              <div>
                <h1 className="text-base font-bold text-slate-900">Booking &amp; Pembayaran</h1>
                <p className="text-xs text-slate-500">
                  Kelola pelunasan, pembatalan stok otomatis (ACID MySQL), dan penghapusan transaksi.
                </p>
              </div>
              <BookingsList
                bookings={enrichedBookings}
                isBusy={isBusy}
                onAction={onBookingAction}
                onDelete={onDeleteBooking}
              />
            </>
          )}

          {activeTab === 'nosql' && (
            <>
              <div>
                <h1 className="text-base font-bold text-slate-900">Editor Atribut NoSQL</h1>
                <p className="text-xs text-slate-500">
                  Ubah fasilitas dan aturan rumah dinamis di MongoDB tanpa menyentuh tabel MySQL.
                </p>
              </div>
              <NoSqlEditor
                properties={stitchedProperties}
                selectedPropertyId={selectedNoSqlPropId}
                onSelectProperty={onSelectNoSqlProp}
                isBusy={isBusy}
                onSave={onSaveNoSql}
              />
            </>
          )}

          {activeTab === 'query' && <QueryConsole onQueryExecuted={onQueryExecuted} />}

          {activeTab === 'diagrams' && (
            <>
              <div>
                <h1 className="text-base font-bold text-slate-900">Diagram Skema Basis Data</h1>
                <p className="text-xs text-slate-500">
                  Visualisasi arsitektur Polyglot Persistence, pemetaan engine SQL vs NoSQL, ERD MySQL, dan struktur dokumen MongoDB (BAB 2).
                </p>
              </div>
              <SchemaDiagrams />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

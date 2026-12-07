import React, { useEffect, useState } from 'react';
import { Maximize2, Download, X, Database, Braces, Layers, GitCompareArrows } from 'lucide-react';

const DIAGRAMS = [
  {
    id: 'architecture',
    title: 'BAB 2.1 — Arsitektur Sistem Polyglot Persistence',
    badge: 'Full-Stack • REST + Socket.IO',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    icon: Layers,
    src: '/images/arsitektur-sistem-kosmo.png',
    filename: 'arsitektur-sistem-kosmo.png',
    caption:
      'Alur komunikasi antara Frontend React + Vite, Backend Node.js + Express (Data Stitching), Socket.IO (db:update), MySQL, dan MongoDB.',
  },
  {
    id: 'mapping',
    title: 'BAB 2.2 — Pemetaan & Justifikasi Engine (SQL vs NoSQL)',
    badge: 'MySQL vs MongoDB',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: GitCompareArrows,
    src: '/images/pemetaan-engine-kosmo.png',
    filename: 'pemetaan-engine-kosmo.png',
    caption:
      'Pembagian tanggung jawab 4 tabel MySQL (ACID & relasional) vs 1 collection MongoDB (schema-less) yang dijembatani lewat sql_property_id.',
  },
  {
    id: 'erd',
    title: 'BAB 2.3 — ERD 4 Tabel MySQL (kosmo_sql)',
    badge: 'MySQL • InnoDB',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    icon: Database,
    src: '/images/erd-mysql-kosmo.png',
    filename: 'erd-mysql-kosmo.png',
    caption:
      'Relasi 4 tabel transaksional (users, properties, bookings, payments) lengkap dengan PK, FK, UK, ENUM, kardinalitas crow’s foot, dan tautan ke MongoDB.',
  },
  {
    id: 'mongodb',
    title: 'BAB 2.4 — Struktur Dokumen MongoDB (property_details)',
    badge: 'MongoDB • Schema-less',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: Braces,
    src: '/images/struktur-mongodb-kosmo.png',
    filename: 'struktur-mongodb-kosmo.png',
    caption:
      'Skema dokumen kosmo_nosql.property_details ($jsonSchema, unique index sql_property_id, multikey index facilities) serta perbandingan 2 dokumen dinamis.',
  },
];

export default function SchemaDiagrams() {
  const [filter, setFilter] = useState('all'); // 'all' | 'architecture' | 'mapping' | 'erd' | 'mongodb'
  const [lightboxItem, setLightboxItem] = useState(null);

  useEffect(() => {
    if (!lightboxItem) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setLightboxItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxItem]);

  const visibleDiagrams = DIAGRAMS.filter((d) => filter === 'all' || d.id === filter);

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          {[
            { id: 'all', label: 'Semua (4)' },
            { id: 'architecture', label: 'Arsitektur' },
            { id: 'mapping', label: 'Pemetaan Engine' },
            { id: 'erd', label: 'ERD MySQL' },
            { id: 'mongodb', label: 'Struktur MongoDB' },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                filter === btn.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <span className="px-1 text-[11px] text-slate-400">
          Klik gambar untuk memperbesar ke layar penuh
        </span>
      </div>

      {/* Diagram Cards */}
      <div className="space-y-5">
        {visibleDiagrams.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Icon className="h-4 w-4 text-slate-600" />
                  <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${item.badgeClass}`}
                  >
                    {item.badge}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLightboxItem(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Perbesar</span>
                  </button>
                  <a
                    href={item.src}
                    download={item.filename}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh PNG</span>
                  </a>
                </div>
              </div>

              <div className="bg-slate-50/60 p-3 sm:p-4">
                <button
                  type="button"
                  onClick={() => setLightboxItem(item)}
                  className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-indigo-300"
                  title="Klik untuk memperbesar gambar"
                >
                  <img
                    src={item.src}
                    alt={item.title}
                    className="h-auto w-full object-contain transition duration-200 group-hover:scale-[1.005]"
                  />
                </button>
                <p className="mt-2.5 text-xs text-slate-500">{item.caption}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-bold text-white">{lightboxItem.title}</span>
                <span className="hidden rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 font-mono text-[11px] text-slate-300 sm:inline">
                  {lightboxItem.badge}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxItem.src}
                  download={lightboxItem.filename}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                  title="Tutup (Esc)"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="dark-scroll flex-1 overflow-auto bg-slate-950 p-3 sm:p-4">
              <img
                src={lightboxItem.src}
                alt={lightboxItem.title}
                className="mx-auto h-auto max-h-[82vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

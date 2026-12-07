# KOSMO — Platform Booking Kos & Live Polyglot Database Visualizer

Aplikasi web full-stack dan utilitas CLI berbasis **Polyglot Persistence** (gabungan **MySQL** untuk data transaksional ACID dan **MongoDB** untuk data semi-terstruktur/fleksibel) lengkap dengan **Live Database State & Query Inspector** secara real-time via Socket.IO.

## Arsitektur Polyglot Persistence

| Engine | Database & Tabel/Collection | Peran |
| --- | --- | --- |
| **MySQL (ACID)** | `kosmo_sql`: `users`, `properties`, `bookings`, `payments` | Relasional, transaksi stok kamar (`SELECT ... FOR UPDATE`), status booking & pembayaran |
| **MongoDB (NoSQL)** | `kosmo_nosql`: `property_details` | Data fleksibel (`facilities`, `house_rules` dinamis, `activity_logs`) tertaut lewat `sql_property_id` |

Saat server backend atau skrip CLI pertama kali dijalankan, `server/src/config/db.js` secara otomatis membuat database `kosmo_sql`, seluruh tabel relasional, koleksi `property_details` (beserta JSON schema validator & index), serta mengisi data awal apabila masih kosong.

## Struktur Proyek

```text
BDL/
├── database/
│   ├── mysql_queries.sql               # Query lengkap SQL (Create Table, Insert, Select, Update, Delete)
│   └── mongodb_queries.js              # Query lengkap NoSQL (Create Collection/Index, Insert, Find, Update, Delete)
├── docs/
│   └── LAPORAN_POLYGLOT_PERSISTENCE.md # Laporan perancangan, query, program gabungan, & hasil uji
├── server/
│   └── src/
│       ├── config/db.js                # Koneksi, inisialisasi skema, seed, dan reset MySQL + MongoDB
│       ├── services/stateService.js    # Backend Data Stitching (Application-Level Join)
│       ├── routes/api.js               # REST API CRUD lengkap lintas MySQL + MongoDB + Query Trace
│       └── scripts/
│           ├── mergePolyglotData.js    # Program CLI sederhana penggabungan data SQL + NoSQL
│           └── crudPolyglotDemo.js     # Skrip CLI demo siklus CRUD lengkap lintas database
└── client/
    └── src/                            # Aplikasi React + Vite + Tailwind (Split View & Live Inspector)
```

## Prasyarat

- **Node.js** v18+ (disarankan v20/v22)
- **MySQL Server** berjalan di `localhost:3306`
- **MongoDB Server** berjalan di `mongodb://localhost:27017`

## Konfigurasi Environment (`server/.env`)

```env
PORT=4000

MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=<password_mysql_anda>
MYSQL_DATABASE=kosmo_sql

MONGODB_URI=mongodb://localhost:27017
MONGODB_DATABASE=kosmo_nosql
```

## Cara Menjalankan

1. Install seluruh dependensi (root, server, dan client):

```bash
npm run install:all
```

2. Jalankan **Program Sederhana Penggabungan Data (CLI)**:

```bash
# Menggabungkan seluruh data properti dari MySQL + MongoDB
npm run demo:merge

# Contoh dengan filter lintas database (kota di MySQL + fasilitas di MongoDB) atau output JSON penuh
node server/src/scripts/mergePolyglotData.js --city=Yogyakarta --facility=AC
node server/src/scripts/mergePolyglotData.js --json

# Demo siklus CRUD otomatis (Create, Read/Stitch, Update, Delete) lintas MySQL + MongoDB
npm run demo:crud
```

3. Jalankan aplikasi web full-stack (Backend API `http://localhost:4000` + Frontend Vite `http://localhost:5173`):

```bash
npm run dev
```

4. Buka browser ke `http://localhost:5173`.

## Daftar Endpoint API

- `GET /api/health` — Cek status koneksi & latensi MySQL + MongoDB.
- `GET /api/state` — Snapshot seluruh tabel SQL, dokumen NoSQL, serta data hasil *stitching*.
- `GET /api/properties/stitched` — Query gabungan lintas database dengan filter `?city=...&maxPrice=...&facility=...&petAllowed=...`.
- `POST /api/properties` — Tambah properti baru di MySQL (`INSERT`) & MongoDB (`insertOne`) dengan *compensating rollback*.
- `PATCH /api/properties/:id` — Perbarui data master properti di MySQL (`UPDATE`) + catat log di MongoDB.
- `PATCH /api/properties/:id/nosql` — Perbarui atribut fleksibel (`facilities`, `house_rules`) di MongoDB tanpa menyentuh MySQL.
- `DELETE /api/properties/:id` — Hapus properti lintas MySQL (sesuai urutan FK) & MongoDB (`deleteOne`).
- `POST /api/bookings` — Buat booking baru via transaksi ACID MySQL + log MongoDB.
- `PATCH /api/bookings/:id/status` — Pelunasan (`settle`) atau pembatalan (`cancel`) booking.
- `DELETE /api/bookings/:id` — Hapus permanen booking & payment di MySQL (+ kembalikan stok kamar) + log MongoDB.
- `POST /api/query/sql` — Eksekusi langsung query SQL MySQL dari halaman Query Console.
- `POST /api/query/nosql` — Eksekusi langsung query NoSQL MongoDB dari halaman Query Console, baik secara **Manual (MQL / Shell)** (`db.property_details.find(...)`, `aggregate`, `insertOne`, `updateOne`, `deleteOne`, `show collections`, dll.) maupun **Form Terstruktur**.
- `POST /api/reset` — Kembalikan seluruh database MySQL & MongoDB ke data awal.

## Skenario Demo Interaktif di Web UI

1. **Katalog Kos (Data Stitching & Filter Gabungan):** Filter properti berdasarkan kota, fasilitas, atau `pet_allowed`, serta tambah/edit/hapus properti kos lintas database. Panel kanan **Status DB** dapat digeser (*drag*) ke kanan hingga hilang penuh atau dibuka kembali dari tepi kanan / tombol **Status DB** di header.
2. **Booking & Pembayaran (ACID Transaction + NoSQL Log):** Klik **Book Kamar** pada katalog lalu buka tab **Booking** untuk melakukan **Bayar (Settlement)**, **Batalkan**, atau **Hapus** serta melihat perubahan tabel SQL dan log MongoDB secara real-time.
3. **Atribut NoSQL:** Tambahkan fasilitas baru atau field aturan rumah dinamis di MongoDB dengan `0` query MySQL.
4. **Query Console (SQL & NoSQL):** Buka menu **Query Console** di bar atas untuk menuliskan dan mengeksekusi query MySQL dan MongoDB secara manual penuh (gaya *mongosh* / MQL atau SQL langsung) maupun via Form Terstruktur, lengkap dengan pratinjau hasil Tabel/JSON.

# Laporan Perancangan & Implementasi Basis Data Polyglot Persistence
## Studi Kasus: Sistem Informasi Booking Kos & Properti Sewa (**KOSMO**)

---

## BAB 1 — Pendahuluan & Studi Kasus Nyata

### 1.1 Latar Belakang Masalah
Dalam sistem informasi penyewaan kamar kos dan properti (*marketplace* kos seperti Mamikos, Kostkita, atau platform manajemen properti sewa), terdapat dua karakteristik data yang sangat kontras:

1. **Data Transaksional & Inventori yang Ketat (Strict & Relational):**
   - Data akun pengguna (pemilik kos dan penyewa), daftar properti, harga sewa bulanan, ketersediaan kamar (*available rooms*), transaksi pemesanan (*booking*), serta tagihan pembayaran (*payment*).
   - Data jenis ini menuntut **konsistensi tinggi (ACID — Atomicity, Consistency, Isolation, Durability)**. Sebagai contoh, ketika dua penyewa memesan kamar terakhir pada saat bersamaan, sistem wajib mencegah *overbooking* menggunakan mekanisme penguncian baris (*row-level locking*) dan transaksi atomik.

2. **Data Deskriptif & Log Aktivitas yang Dinamis (Semi-Structured & Schema-less):**
   - Setiap properti kos memiliki daftar fasilitas yang sangat bervariasi (misalnya AC, WiFi, Smart TV, Balkon Pribadi, Coworking Space) serta aturan rumah (*house rules*) yang unik dan terus bertambah seiring kebutuhan bisnis (misalnya `curfew`, `pet_allowed`, `guest_overnight`, `quiet_hours`, `parkir_motor`, `parkir_mobil`, `smoking_area`, `deposit_jaminan`).
   - Selain itu, setiap perubahan status booking, pelunasan pembayaran, atau pembaruan atribut properti dicatat sebagai riwayat kronologis (`activity_logs`).
   - Jika seluruh atribut dinamis ini dipaksakan ke dalam tabel SQL relasional, pengembang harus terus-menerus menjalankan `ALTER TABLE` atau membuat tabel EAV (*Entity-Attribute-Value*) yang kompleks dan mahal untuk di-join.

### 1.2 Solusi Polyglot Persistence
**Polyglot Persistence** adalah pendekatan arsitektur basis data yang menggabungkan lebih dari satu jenis mesin penyimpanan (*database engine*) dalam satu sistem informasi, di mana setiap engine dipilih berdasarkan karakteristik dan kebutuhan datanya:

- **MySQL 8.0 (SQL / Relasional)** dipakai untuk menyimpan entitas berelasi kuat dan transaksi keuangan/stok kamar (`kosmo_sql`).
- **MongoDB (NoSQL / Document-Oriented)** dipakai untuk menyimpan katalog fasilitas, aturan rumah fleksibel, dan log aktivitas properti dalam bentuk dokumen BSON/JSON (`kosmo_nosql`).

Kedua basis data tersebut diintegrasikan pada lapisan aplikasi Node.js/Express (**Backend Data Stitching**) melalui kunci penghubung logis `sql_property_id` yang merujuk pada `properties.id` di MySQL.

---

## BAB 2 — Perancangan Basis Data Polyglot Persistence

### 2.1 Arsitektur Sistem
```mermaid
flowchart LR
    UI["Frontend React + Vite\n(Panel Aksi & Live DB Visualizer)"]
    API["Backend Node.js + Express\n(API & Data Stitching)"]
    WS["Socket.IO\n(Real-Time Sync db:update)"]
    SQL[("MySQL (kosmo_sql)\nusers, properties,\nbookings, payments")]
    NOSQL[("MongoDB (kosmo_nosql)\nproperty_details")]

    UI -->|HTTP REST| API
    API -->|ACID SQL Queries| SQL
    API -->|Document Queries| NOSQL
    API -->|Stitched JSON| UI
    API --> WS
    WS -->|Live State + Query Trace| UI
```

### 2.2 Pemetaan & Justifikasi Pembagian Engine

| Aspek Data | Engine | Database & Tabel/Collection | Alasan Pemilihan Engine |
| --- | --- | --- | --- |
| Data pengguna (`owner` & `tenant`) | MySQL | `kosmo_sql.users` | Skema tetap, unik pada `email`, berelasi FK dengan `properties` dan `bookings`. |
| Master properti, harga & stok kamar | MySQL | `kosmo_sql.properties` | Membutuhkan `SELECT ... FOR UPDATE` dan tipe numerik konsisten untuk stok kamar. |
| Pemesanan sewa kamar | MySQL | `kosmo_sql.bookings` | Membutuhkan integritas referensial ke `properties` & `users`, serta transaksi atomik. |
| Tagihan & status pembayaran | MySQL | `kosmo_sql.payments` | Kritis secara finansial; perubahan status (`unpaid` → `settlement`/`refunded`) harus atomik dengan `bookings`. |
| Fasilitas, aturan dinamis & log aktivitas | MongoDB | `kosmo_nosql.property_details` | Struktur array & object bebas skema (*schema-less*), mudah menambah key baru tanpa `ALTER TABLE`, serta mendukung `$push` untuk log. |

### 2.3 Rancangan Basis Data SQL (MySQL — `kosmo_sql`)

#### Entity Relationship Diagram (ERD)
```mermaid
erDiagram
    users ||--o{ properties : "owns (owner_id)"
    users ||--o{ bookings : "books (tenant_id)"
    properties ||--o{ bookings : "has (property_id)"
    bookings ||--|| payments : "billed_by (booking_id)"

    users {
        int id PK
        varchar name
        varchar email UK
        enum role
    }
    properties {
        int id PK
        int owner_id FK
        varchar title
        varchar city
        int monthly_price
        int available_rooms
        enum status
    }
    bookings {
        int id PK
        int property_id FK
        int tenant_id FK
        date check_in
        int months
        int total_amount
        enum status
    }
    payments {
        int id PK
        int booking_id FK
        int amount
        enum status
        datetime paid_at
    }
```

#### Kamus Data Tabel Relasional
1. **`users`**:
   - `id` (`INT AUTO_INCREMENT PRIMARY KEY`): ID unik pengguna.
   - `name` (`VARCHAR(100) NOT NULL`): Nama lengkap pengguna.
   - `email` (`VARCHAR(120) NOT NULL UNIQUE`): Email unik pengguna.
   - `role` (`ENUM('tenant', 'owner') NOT NULL`): Peran pengguna sebagai penyewa (`tenant`) atau pemilik kos (`owner`).
2. **`properties`**:
   - `id` (`INT AUTO_INCREMENT PRIMARY KEY`): ID unik properti kos (sekaligus referensi logis bagi `sql_property_id` di MongoDB).
   - `owner_id` (`INT NOT NULL`, FK → `users.id`): Pemilik properti.
   - `title` (`VARCHAR(150) NOT NULL`): Nama properti kos.
   - `city` (`VARCHAR(80) NOT NULL`): Kota lokasi kos.
   - `monthly_price` (`INT NOT NULL`): Harga sewa per bulan (Rupiah).
   - `available_rooms` (`INT NOT NULL DEFAULT 0`): Jumlah kamar tersedia saat ini.
   - `status` (`ENUM('active', 'full') NOT NULL DEFAULT 'active'`): Status ketersediaan kamar.
3. **`bookings`**:
   - `id` (`INT AUTO_INCREMENT PRIMARY KEY`): ID transaksi booking.
   - `property_id` (`INT NOT NULL`, FK → `properties.id`): Properti yang dipesan.
   - `tenant_id` (`INT NOT NULL`, FK → `users.id`): Penyewa yang memesan.
   - `check_in` (`DATE NOT NULL`): Tanggal mulai sewa.
   - `months` (`INT NOT NULL`): Durasi sewa dalam bulan.
   - `total_amount` (`INT NOT NULL`): Total tagihan (`monthly_price × months`).
   - `status` (`ENUM('pending_payment', 'confirmed', 'cancelled') NOT NULL DEFAULT 'pending_payment'`): Status transaksi booking.
4. **`payments`**:
   - `id` (`INT AUTO_INCREMENT PRIMARY KEY`): ID catatan pembayaran.
   - `booking_id` (`INT NOT NULL`, FK → `bookings.id`): Referensi ke booking terkait.
   - `amount` (`INT NOT NULL`): Nominal pembayaran.
   - `status` (`ENUM('unpaid', 'settlement', 'refunded') NOT NULL DEFAULT 'unpaid'`): Status pembayaran.
   - `paid_at` (`DATETIME NULL`): Waktu pelunasan (bernilai `NULL` jika belum dibayar).

### 2.4 Rancangan Basis Data NoSQL (MongoDB — `kosmo_nosql`)

Collection **`property_details`** menyimpan satu dokumen JSON per properti dengan struktur fleksibel dan divalidasi secara moderat menggunakan `$jsonSchema` (field wajib: `sql_property_id`, `facilities`, `house_rules`, `activity_logs`), serta diindeks dengan:
- Unique index pada `{ sql_property_id: 1 }` untuk menjamin relasi 1-ke-1 dengan `properties.id` di MySQL.
- Multikey index pada `{ facilities: 1 }` untuk mempercepat pencarian berdasarkan fasilitas.

Contoh variasi antar-dokumen (menunjukkan keunggulan *schema-less* NoSQL):
```json
{
  "sql_property_id": 2,
  "facilities": ["AC Inverter", "WiFi 150Mbps", "Smart TV", "Kamar Mandi Dalam", "Laundry Mingguan"],
  "house_rules": {
    "curfew": "Bebas 24 Jam (Akses Kartu)",
    "pet_allowed": false,
    "guest_overnight": "Maksimal 2 malam dengan lapor satpam",
    "parkir_motor": true
  },
  "activity_logs": [
    {
      "timestamp": "2026-11-25 09:30:00",
      "action": "PROPERTY_SYNCED",
      "actor": "System Seed",
      "detail": "Dokumen atribut NoSQL ditautkan ke properties.id = 2"
    }
  ]
}
```
Dokumen untuk properti #4 memiliki key tambahan `quiet_hours: "22:00 - 06:00"` di dalam `house_rules`, sedangkan properti lain dapat menambah `parkir_mobil`, `smoking_area`, atau `deposit_jaminan` secara langsung tanpa memengaruhi dokumen lain atau tabel SQL.

---

## BAB 3 — Kumpulan Query SQL (MySQL)

Seluruh query di bawah ini tersedia dalam berkas siap eksekusi [mysql_queries.sql](file:///d:/Project/BDL/database/mysql_queries.sql) dan digunakan langsung oleh server di [db.js](file:///d:/Project/BDL/server/src/config/db.js) serta [api.js](file:///d:/Project/BDL/server/src/routes/api.js).

### 3.1 Membentuk Database & Tabel (`CREATE DATABASE`, `CREATE TABLE`)
```sql
CREATE DATABASE IF NOT EXISTS `kosmo_sql`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `kosmo_sql`;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  role ENUM('tenant', 'owner') NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS properties (
  id INT AUTO_INCREMENT PRIMARY KEY,
  owner_id INT NOT NULL,
  title VARCHAR(150) NOT NULL,
  city VARCHAR(80) NOT NULL,
  monthly_price INT NOT NULL,
  available_rooms INT NOT NULL DEFAULT 0,
  status ENUM('active', 'full') NOT NULL DEFAULT 'active',
  FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  property_id INT NOT NULL,
  tenant_id INT NOT NULL,
  check_in DATE NOT NULL,
  months INT NOT NULL,
  total_amount INT NOT NULL,
  status ENUM('pending_payment', 'confirmed', 'cancelled') NOT NULL DEFAULT 'pending_payment',
  FOREIGN KEY (property_id) REFERENCES properties(id),
  FOREIGN KEY (tenant_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  booking_id INT NOT NULL,
  amount INT NOT NULL,
  status ENUM('unpaid', 'settlement', 'refunded') NOT NULL DEFAULT 'unpaid',
  paid_at DATETIME NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB;
```

### 3.2 Mengisi Data (`INSERT`)
```sql
INSERT INTO users (id, name, email, role) VALUES
  (1, 'Budi Santoso', 'budi.owner@kosmo.id', 'owner'),
  (2, 'Siti Rahmawati', 'siti.owner@kosmo.id', 'owner'),
  (3, 'Andi Pratama', 'andi.tenant@kosmo.id', 'tenant'),
  (4, 'Nadia Kusuma', 'nadia.tenant@kosmo.id', 'tenant'),
  (5, 'Rizky Fauzan', 'rizky.tenant@kosmo.id', 'tenant');

INSERT INTO properties (id, owner_id, title, city, monthly_price, available_rooms, status) VALUES
  (1, 1, 'Kos Melati Eksklusif', 'Yogyakarta', 1850000, 3, 'active'),
  (2, 1, 'Paviliun Menteng Residence', 'Jakarta Selatan', 3200000, 2, 'active'),
  (3, 2, 'Griya Dago Asri', 'Bandung', 1500000, 1, 'active'),
  (4, 2, 'Kos Kencana Putra & Putri', 'Surabaya', 1250000, 4, 'active');

INSERT INTO bookings (id, property_id, tenant_id, check_in, months, total_amount, status) VALUES
  (1, 1, 3, '2026-12-01', 3, 5550000, 'confirmed'),
  (2, 2, 4, '2026-12-10', 2, 6400000, 'pending_payment');

INSERT INTO payments (id, booking_id, amount, status, paid_at) VALUES
  (1, 1, 5550000, 'settlement', '2026-11-26 14:22:00'),
  (2, 2, 6400000, 'unpaid', NULL);

-- Menambah properti baru (auto-increment ID dipakai sebagai sql_property_id di MongoDB)
INSERT INTO properties (owner_id, title, city, monthly_price, available_rooms, status)
VALUES (1, 'Kos Anggrek Seturan', 'Yogyakarta', 1700000, 5, 'active');
```

### 3.3 Mengambil Data (`SELECT`, `JOIN`, Agregasi, & Row Locking)
```sql
-- 1. Mengambil data dasar seluruh tabel
SELECT id, name, email, role FROM users ORDER BY id ASC;
SELECT id, owner_id, title, city, monthly_price, available_rooms, status FROM properties ORDER BY id ASC;

-- 2. Filter berdasarkan kota dan harga maksimal
SELECT p.id, p.title, p.city, p.monthly_price, p.available_rooms, p.status, u.name AS owner_name
FROM properties p
INNER JOIN users u ON u.id = p.owner_id
WHERE p.city = 'Yogyakarta' AND p.monthly_price <= 2000000
ORDER BY p.id ASC;

-- 3. JOIN multi-tabel & agregasi transaksi untuk proses penggabungan data
SELECT
  p.id,
  p.title,
  p.city,
  p.monthly_price,
  p.available_rooms,
  p.status,
  u.name AS owner_name,
  u.email AS owner_email,
  COUNT(DISTINCT b.id) AS total_bookings,
  COALESCE(SUM(CASE WHEN pay.status = 'settlement' THEN pay.amount ELSE 0 END), 0) AS settled_revenue
FROM properties p
INNER JOIN users u ON u.id = p.owner_id
LEFT JOIN bookings b ON b.property_id = p.id
LEFT JOIN payments pay ON pay.booking_id = b.id
GROUP BY p.id, p.title, p.city, p.monthly_price, p.available_rooms, p.status, u.name, u.email
ORDER BY p.id ASC;

-- 4. Pessimistic lock sebelum mengurangi stok kamar
SELECT id, title, monthly_price, available_rooms, status
FROM properties
WHERE id = 1
FOR UPDATE;
```

### 3.4 Merubah Data (`UPDATE` & Transaksi ACID)
```sql
-- 1. Update data master properti
UPDATE properties
SET title = 'Kos Melati Eksklusif Plus',
    city = 'Yogyakarta',
    monthly_price = 1950000,
    available_rooms = 3,
    status = 'active'
WHERE id = 1;

-- 2. Transaksi ACID: Membuat booking baru, mengurangi stok kamar, dan membuat tagihan
START TRANSACTION;
  SELECT id, monthly_price, available_rooms FROM properties WHERE id = 1 FOR UPDATE;
  UPDATE properties SET available_rooms = 2, status = 'active' WHERE id = 1;
  INSERT INTO bookings (property_id, tenant_id, check_in, months, total_amount, status)
  VALUES (1, 5, '2026-12-15', 2, 3700000, 'pending_payment');
  INSERT INTO payments (booking_id, amount, status, paid_at)
  VALUES (LAST_INSERT_ID(), 3700000, 'unpaid', NULL);
COMMIT;

-- 3. Transaksi ACID: Pelunasan pembayaran (settlement)
START TRANSACTION;
  UPDATE payments SET status = 'settlement', paid_at = NOW() WHERE booking_id = 2;
  UPDATE bookings SET status = 'confirmed' WHERE id = 2;
COMMIT;

-- 4. Transaksi ACID: Pembatalan booking, refund, dan pengembalian stok kamar
START TRANSACTION;
  UPDATE bookings SET status = 'cancelled' WHERE id = 2;
  UPDATE payments SET status = 'refunded' WHERE booking_id = 2;
  UPDATE properties SET available_rooms = available_rooms + 1, status = 'active' WHERE id = 2;
COMMIT;
```

### 3.5 Menghapus Data (`DELETE`)
```sql
-- 1. Menghapus satu booking beserta payment terkait
START TRANSACTION;
  DELETE FROM payments WHERE booking_id = 2;
  DELETE FROM bookings WHERE id = 2;
COMMIT;

-- 2. Menghapus properti beserta dependensi (mengikuti urutan Foreign Key: payments -> bookings -> properties)
START TRANSACTION;
  DELETE FROM payments WHERE booking_id IN (SELECT id FROM bookings WHERE property_id = 5);
  DELETE FROM bookings WHERE property_id = 5;
  DELETE FROM properties WHERE id = 5;
COMMIT;

-- 3. Reset seluruh tabel dan AUTO_INCREMENT
DELETE FROM payments;
DELETE FROM bookings;
DELETE FROM properties;
DELETE FROM users;
ALTER TABLE payments AUTO_INCREMENT = 1;
ALTER TABLE bookings AUTO_INCREMENT = 1;
ALTER TABLE properties AUTO_INCREMENT = 1;
ALTER TABLE users AUTO_INCREMENT = 1;
```

---

## BAB 4 — Kumpulan Query NoSQL (MongoDB)

Seluruh query di bawah ini tersedia dalam berkas [mongodb_queries.js](file:///d:/Project/BDL/database/mongodb_queries.js) dan dijalankan melalui driver resmi `mongodb` pada Node.js.

### 4.1 Membentuk Database, Collection & Index (`createCollection`, `createIndex`)
```javascript
use("kosmo_nosql");

db.createCollection("property_details", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["sql_property_id", "facilities", "house_rules", "activity_logs"],
      properties: {
        sql_property_id: { bsonType: ["int", "long", "double"] },
        facilities: { bsonType: "array", items: { bsonType: "string" } },
        house_rules: { bsonType: "object" },
        activity_logs: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["timestamp", "action", "actor", "detail"]
          }
        }
      }
    }
  },
  validationLevel: "moderate"
});

db.property_details.createIndex({ sql_property_id: 1 }, { unique: true });
db.property_details.createIndex({ facilities: 1 });
```

### 4.2 Mengisi Data (`insertMany`, `insertOne`)
```javascript
db.property_details.insertMany([
  {
    sql_property_id: 1,
    facilities: ["AC", "WiFi 100Mbps", "Kamar Mandi Dalam", "Token Listrik", "Dapur Bersama"],
    house_rules: { curfew: "23:00", pet_allowed: false, guest_overnight: "Izin pengelola" },
    activity_logs: [
      {
        timestamp: "2026-11-25 09:30:00",
        action: "PROPERTY_SYNCED",
        actor: "System Seed",
        detail: "Dokumen atribut NoSQL ditautkan ke properties.id = 1"
      }
    ]
  }
  // ... dokumen untuk sql_property_id 2, 3, dan 4
]);

db.property_details.insertOne({
  sql_property_id: 5,
  facilities: ["AC", "WiFi 100Mbps", "Parkir Luas", "Coworking Space"],
  house_rules: {
    curfew: "Bebas 24 Jam",
    pet_allowed: false,
    deposit_jaminan: 500000,
    smoking_area: true
  },
  activity_logs: [
    {
      timestamp: "2026-12-01 08:00:00",
      action: "PROPERTY_CREATED",
      actor: "Budi Santoso",
      detail: "Dokumen NoSQL dibuat bersamaan dengan INSERT SQL properties.id = 5"
    }
  ]
});
```

### 4.3 Mengambil Data (`find`, `findOne`, `aggregate`)
```javascript
// 1. Mengambil seluruh dokumen urut berdasarkan sql_property_id
db.property_details.find({}).sort({ sql_property_id: 1 });

// 2. Mengambil satu dokumen berdasarkan tautan relasi
db.property_details.findOne({ sql_property_id: 1 });

// 3. Filter array facilities (case-insensitive)
db.property_details.find({ facilities: { $regex: "AC", $options: "i" } });

// 4. Filter nested field pada house_rules
db.property_details.find(
  { "house_rules.pet_allowed": true },
  { sql_property_id: 1, facilities: 1, house_rules: 1, _id: 0 }
);

// 5. Aggregation pipeline ringkasan jumlah fasilitas, log, dan log terakhir
db.property_details.aggregate([
  {
    $project: {
      _id: 0,
      sql_property_id: 1,
      facilities_count: { $size: "$facilities" },
      logs_count: { $size: "$activity_logs" },
      latest_log: { $arrayElemAt: ["$activity_logs", -1] }
    }
  },
  { $sort: { sql_property_id: 1 } }
]);
```

### 4.4 Merubah Data (`updateOne` dengan `$set`, `$addToSet`, `$push`, `$pull`, `$unset`, `updateMany`)
```javascript
// 1. Menambah field dinamis baru tanpa migrasi skema + push activity_logs
db.property_details.updateOne(
  { sql_property_id: 1 },
  {
    $set: { "house_rules.parkir_mobil": true, "house_rules.deposit_jaminan": 500000 },
    $addToSet: { facilities: "Parkir Mobil" },
    $push: {
      activity_logs: {
        timestamp: "2026-12-02 11:00:00",
        action: "NOSQL_ATTR_UPDATED",
        actor: "Admin / Pemilik Kos",
        detail: "Menambahkan parkir_mobil, deposit_jaminan, dan fasilitas Parkir Mobil"
      }
    }
  }
);

// 2. Menghapus item dari array facilities
db.property_details.updateOne(
  { sql_property_id: 1 },
  { $pull: { facilities: "Token Listrik" } }
);

// 3. Menghapus key dinamis dari object house_rules
db.property_details.updateOne(
  { sql_property_id: 1 },
  { $unset: { "house_rules.deposit_jaminan": "" } }
);

// 4. Update massal untuk dokumen yang belum memiliki field smoking_area
db.property_details.updateMany(
  { "house_rules.smoking_area": { $exists: false } },
  { $set: { "house_rules.smoking_area": false } }
);
```

### 4.5 Menghapus Data (`deleteOne`, `$pull`, `deleteMany`)
```javascript
// 1. Menghapus satu dokumen ketika master properti SQL dihapus
db.property_details.deleteOne({ sql_property_id: 5 });

// 2. Menghapus item log tertentu dari array activity_logs
db.property_details.updateOne(
  { sql_property_id: 1 },
  { $pull: { activity_logs: { action: "NOSQL_ATTR_UPDATED" } } }
);

// 3. Menghapus seluruh dokumen (Reset Demo)
db.property_details.deleteMany({});
```

---

## BAB 5 — Program Penggabungan Data (Polyglot Data Stitching)

Karena MySQL dan MongoDB berjalan pada *engine* yang berbeda, keduanya tidak dapat digabungkan dengan perintah `JOIN` langsung di tingkat database. Oleh karena itu, penggabungan dilakukan menggunakan pola **Application-Level Join (Data Stitching)** di Node.js.

### 5.1 Alur Kerja Data Stitching
```mermaid
sequenceDiagram
    participant App as Program Node.js (CLI / Express)
    participant MySQL as MySQL (kosmo_sql)
    participant Mongo as MongoDB (kosmo_nosql)

    App->>MySQL: SELECT properties JOIN users LEFT JOIN bookings, payments
    MySQL-->>App: Array baris SQL (id, title, city, owner_name, total_bookings, ...)
    App->>Mongo: property_details.find(filter).sort({ sql_property_id: 1 })
    Mongo-->>App: Array dokumen BSON (sql_property_id, facilities, house_rules, activity_logs)
    Note over App: Bangun Map<sql_property_id, doc><br/>Gabungkan berdasarkan row.id === doc.sql_property_id
    App-->>App: Hasil JSON terpadu (stitched data)
```

### 5.2 Program Sederhana Mandiri (CLI): `mergePolyglotData.js`
Program sederhana untuk mendemonstrasikan penggabungan data SQL + NoSQL secara langsung berada di [mergePolyglotData.js](file:///d:/Project/BDL/server/src/scripts/mergePolyglotData.js) dan dijalankan dengan perintah:

```bash
npm run demo:merge
```

Program ini juga menerima filter lintas database (filter kota di MySQL dan fasilitas di MongoDB) serta opsi `--json`:
```bash
# Pada PowerShell Windows, panggil langsung via node agar argumen tidak tertahan parser '--'
node server/src/scripts/mergePolyglotData.js --city=Yogyakarta --facility=AC
node server/src/scripts/mergePolyglotData.js --json
```

Inti logika penggabungan di `mergePolyglotData.js`:
```javascript
const [sqlRows] = await pool.query(sqlQuery, sqlParams);
const mongoDocs = await col.find(mongoFilter).sort({ sql_property_id: 1 }).toArray();

const mongoMap = new Map(mongoDocs.map((doc) => [doc.sql_property_id, doc]));
const mergedData = [];

for (const row of sqlRows) {
  const doc = mongoMap.get(row.id);
  if (!doc) continue;
  mergedData.push({
    property_id: row.id,
    mongo_object_id: String(doc._id),
    title: row.title,
    city: row.city,
    owner: { name: row.owner_name, email: row.owner_email },
    pricing_and_stock: {
      monthly_price: Number(row.monthly_price),
      available_rooms: Number(row.available_rooms),
      status: row.status,
    },
    transaction_summary: {
      total_bookings: Number(row.total_bookings),
      settled_revenue: Number(row.settled_revenue),
    },
    facilities: doc.facilities || [],
    house_rules: doc.house_rules || {},
    activity_logs_count: Array.isArray(doc.activity_logs) ? doc.activity_logs.length : 0,
    latest_activity: doc.activity_logs?.[doc.activity_logs.length - 1] ?? null,
  });
}
```

### 5.3 Hasil Eksekusi Aktual Program Penggabungan (`npm run demo:merge`)
```text
[MySQL] Terhubung ke root@localhost:3306/kosmo_sql
[MongoDB] Terhubung ke mongodb://localhost:27017/kosmo_nosql (property_details)

[1] Sumber MySQL  : kosmo_sql -> 4 baris (3.7 ms)
[2] Sumber MongoDB: kosmo_nosql.property_details -> 4 dokumen (89.6 ms)
[3] Data Stitching: 4 entitas tergabung via properties.id === sql_property_id (0.3 ms)
```

Contoh 1 entitas JSON hasil penggabungan SQL + NoSQL:
```json
{
  "property_id": 1,
  "mongo_object_id": "6b096c466d7d6042d7913265",
  "title": "Kos Melati Eksklusif",
  "city": "Yogyakarta",
  "owner": {
    "name": "Budi Santoso",
    "email": "budi.owner@kosmo.id"
  },
  "pricing_and_stock": {
    "monthly_price": 1850000,
    "available_rooms": 3,
    "status": "active"
  },
  "transaction_summary": {
    "total_bookings": 1,
    "settled_revenue": 5550000
  },
  "facilities": [
    "AC",
    "WiFi 100Mbps",
    "Kamar Mandi Dalam",
    "Token Listrik",
    "Dapur Bersama"
  ],
  "house_rules": {
    "curfew": "23:00",
    "pet_allowed": true,
    "guest_overnight": "Izin pengelola"
  },
  "activity_logs_count": 4,
  "latest_activity": {
    "timestamp": "2026-11-27 19:50:36",
    "action": "NOSQL_ATTR_UPDATED",
    "actor": "Admin / Pemilik Kos",
    "detail": "Update NoSQL properti #1: house_rules"
  }
}
```

### 5.4 Implementasi pada Aplikasi Web Full-Stack KOSMO
Selain skrip CLI, fungsi penggabungan (`stitchProperties`) juga digunakan oleh server API di [stateService.js](file:///d:/Project/BDL/server/src/services/stateService.js) dan [api.js](file:///d:/Project/BDL/server/src/routes/api.js) untuk melayani UI React real-time:
- `GET /api/state` & `GET /api/properties/stitched`: menggabungkan tabel MySQL dan dokumen MongoDB (beserta dukungan filter lintas database `city`, `maxPrice`, `facility`, `petAllowed`).
- `POST /api/properties` & `DELETE /api/properties/:id`: melakukan operasi CREATE & DELETE sinkron di kedua database (dilengkapi *compensating rollback* pada `POST` jika `insertOne` MongoDB gagal).
- `PATCH /api/properties/:id` & `PATCH /api/properties/:id/nosql`: memisahkan pembaruan data master SQL dengan pembaruan atribut fleksibel NoSQL (0 query MySQL).
- `POST /api/bookings`, `PATCH /api/bookings/:id/status`, & `DELETE /api/bookings/:id`: menjalankan transaksi ACID MySQL (`BEGIN -> FOR UPDATE -> UPDATE/INSERT/DELETE -> COMMIT`) sekaligus mencatat jejaknya di array `activity_logs` MongoDB.

---

## BAB 6 — Dokumentasi Tahapan Pelaksanaan & Pengujian

### 6.1 Tahapan Pelaksanaan
1. **Perancangan Kasus & Pemodelan Data**: Mengidentifikasi kebutuhan sistem informasi booking kos, memisahkan entitas transaksional (MySQL) dari atribut semi-terstruktur & log (MongoDB), serta menetapkan `sql_property_id` sebagai kunci relasi logis.
2. **Pembuatan Skema & Query SQL/NoSQL**: Menyusun skema otomatis di `server/src/config/db.js` dan mendokumentasikan seluruh query DDL/DML/DQL di `database/mysql_queries.sql` serta `database/mongodb_queries.js`.
3. **Implementasi Program Penggabungan & API**: Membangun fungsi `stitchProperties` di `stateService.js`, skrip CLI `mergePolyglotData.js`, skrip demo CRUD `crudPolyglotDemo.js`, serta endpoint REST CRUD lengkap di `api.js`.
4. **Pengembangan Antarmuka Web Interaktif**: Menyediakan UI React (`client/src/`) dengan panel aksi CRUD + filter lintas database di sebelah kiri serta *Live SQL Viewer*, *Live NoSQL Viewer*, dan *Execution Query Trace* di sebelah kanan.

### 6.2 Hasil Pengujian Aktual
Seluruh pengujian dilakukan pada lingkungan lokal Windows dengan Node.js v22.14.0, MySQL 8.0 (`MySQL80`), dan MongoDB:

1. **Validasi Sintaks & Build Frontend:**
   - `node --check` pada seluruh file server (`db.js`, `stateService.js`, `api.js`, `mergePolyglotData.js`, `crudPolyglotDemo.js`) selesai tanpa error (`exit code 0`).
   - `npm run build` (`vite build`) berhasil memproduksi bundel produksi di `client/dist/` (`exit code 0`).

2. **Pengujian Program Penggabungan (`mergePolyglotData.js`):**
   - `npm run demo:merge`: berhasil mengambil 4 baris dari `kosmo_sql`, 4 dokumen dari `kosmo_nosql.property_details`, dan menggabungkannya dalam `0.3 ms`.
   - `node server/src/scripts/mergePolyglotData.js --city=Yogyakarta --facility=AC`: berhasil menyaring 1 baris dari MySQL (`city = 'Yogyakarta'`) dan 3 dokumen dari MongoDB (`facilities` mengandung `AC`), lalu menghasilkan 1 entitas hasil *inner join* (`Kos Melati Eksklusif`).

3. **Pengujian Siklus CRUD Lengkap (`npm run demo:crud`):**
   - Tahap 1: Memverifikasi tabel MySQL (`bookings`, `payments`, `properties`, `users`) serta index MongoDB (`_id_`, `sql_property_id_1`, `facilities_1`).
   - Tahap 2: `INSERT` properti baru (`id = 5`) + `insertOne` MongoDB + transaksi ACID booking (`booking #3`, stok berkurang menjadi `2`).
   - Tahap 3: `SELECT` + `findOne` dan penggabungan hasil.
   - Tahap 4: `UPDATE` harga di MySQL + `$set` `house_rules.parkir_mobil: true` dan `$addToSet` `Parkir Mobil` di MongoDB.
   - Tahap 5: Menghapus data uji sesuai urutan FK (`payments` → `bookings` → `properties`) di MySQL serta `deleteOne` di MongoDB (`deletedCount = 1`).

4. **Smoke Test API Express End-to-End:**
   - `GET /api/state?withTrace=1` → `200` (4 properti)
   - `GET /api/properties/stitched?city=Yogyakarta&facility=AC` → `200` (1 properti)
   - `POST /api/properties` → `201` (properti baru dibuat di MySQL + MongoDB)
   - `PATCH /api/properties/:id` → `200` (harga & stok terbarui)
   - `POST /api/bookings` → `201` (booking + payment dibuat, stok berkurang)
   - `DELETE /api/bookings/:id` → `200` (booking dihapus & stok kamar dikembalikan)
   - `DELETE /api/properties/:id` → `200` (properti terhapus di MySQL & MongoDB)

---

## BAB 7 — Kesimpulan & Evaluasi

1. **Kesimpulan:** Pendekatan *Polyglot Persistence* pada studi kasus KOSMO terbukti mampu memaksimalkan keunggulan masing-masing mesin database: MySQL menjaga konsistensi stok kamar dan transaksi pembayaran secara ACID, sementara MongoDB memberi kebebasan penuh dalam menambah atau mengubah atribut fasilitas dan aturan rumah tanpa mengubah skema tabel relasional.
2. **Tantangan & Mitigasi:** Karena tidak ada *distributed transaction* bawaan lintas MySQL dan MongoDB, aplikasi menerapkan pola *compensating rollback* (menghapus baris SQL bila `insertOne` MongoDB gagal pada `POST /api/properties`) serta penghapusan berurutan sesuai *Foreign Key* sebelum `deleteOne` dijalankan di MongoDB.
3. **Pengembangan Lanjutan:** Pada skala produksi yang lebih besar, integrasi lintas database dapat ditingkatkan dengan *Change Data Capture* (CDC) atau *Outbox Pattern* agar sinkronisasi log antara transaksi SQL dan dokumen NoSQL tetap tangguh meskipun terjadi gangguan jaringan sesaat.

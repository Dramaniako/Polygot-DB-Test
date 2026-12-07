-- ============================================================================
-- KOSMO — Platform Booking Kos & Properti Sewa (Polyglot Persistence)
-- Kumpulan Lengkap Query MySQL (Engine Relasional & Transaksional ACID)
-- ============================================================================

-- ============================================================================
-- BAGIAN 1: MEMBENTUK DATABASE & TABEL (DDL)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `kosmo_sql`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `kosmo_sql`;

-- 1.1 Tabel users (pemilik kos dan penyewa)
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  role ENUM('tenant', 'owner') NOT NULL
) ENGINE=InnoDB;

-- 1.2 Tabel properties (data master & inventori kamar kos)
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

-- 1.3 Tabel bookings (transaksi pemesanan sewa kamar)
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

-- 1.4 Tabel payments (riwayat tagihan & status pelunasan)
CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  booking_id INT NOT NULL,
  amount INT NOT NULL,
  status ENUM('unpaid', 'settlement', 'refunded') NOT NULL DEFAULT 'unpaid',
  paid_at DATETIME NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB;


-- ============================================================================
-- BAGIAN 2: MENGISI DATA (DML - INSERT)
-- ============================================================================

-- 2.1 Mengisi data awal pengguna (owner & tenant)
INSERT INTO users (id, name, email, role) VALUES
  (1, 'Budi Santoso', 'budi.owner@kosmo.id', 'owner'),
  (2, 'Siti Rahmawati', 'siti.owner@kosmo.id', 'owner'),
  (3, 'Andi Pratama', 'andi.tenant@kosmo.id', 'tenant'),
  (4, 'Nadia Kusuma', 'nadia.tenant@kosmo.id', 'tenant'),
  (5, 'Rizky Fauzan', 'rizky.tenant@kosmo.id', 'tenant');

-- 2.2 Mengisi data awal properti kos
INSERT INTO properties (id, owner_id, title, city, monthly_price, available_rooms, status) VALUES
  (1, 1, 'Kos Melati Eksklusif', 'Yogyakarta', 1850000, 3, 'active'),
  (2, 1, 'Paviliun Menteng Residence', 'Jakarta Selatan', 3200000, 2, 'active'),
  (3, 2, 'Griya Dago Asri', 'Bandung', 1500000, 1, 'active'),
  (4, 2, 'Kos Kencana Putra & Putri', 'Surabaya', 1250000, 4, 'active');

-- 2.3 Mengisi data awal transaksi booking
INSERT INTO bookings (id, property_id, tenant_id, check_in, months, total_amount, status) VALUES
  (1, 1, 3, '2026-12-01', 3, 5550000, 'confirmed'),
  (2, 2, 4, '2026-12-10', 2, 6400000, 'pending_payment');

-- 2.4 Mengisi data awal pembayaran
INSERT INTO payments (id, booking_id, amount, status, paid_at) VALUES
  (1, 1, 5550000, 'settlement', '2026-11-26 14:22:00'),
  (2, 2, 6400000, 'unpaid', NULL);

-- 2.5 Contoh INSERT properti baru (mengembalikan LAST_INSERT_ID untuk ditautkan ke MongoDB)
INSERT INTO properties (owner_id, title, city, monthly_price, available_rooms, status)
VALUES (1, 'Kos Anggrek Seturan', 'Yogyakarta', 1700000, 5, 'active');


-- ============================================================================
-- BAGIAN 3: MENGAMBIL DATA (DQL - SELECT, JOIN, AGREGASI, LOCKING)
-- ============================================================================

-- 3.1 Mengambil seluruh data dari masing-masing tabel (untuk Live SQL Viewer)
SELECT id, name, email, role FROM users ORDER BY id ASC;
SELECT id, owner_id, title, city, monthly_price, available_rooms, status FROM properties ORDER BY id ASC;
SELECT id, property_id, tenant_id, check_in, months, total_amount, status FROM bookings ORDER BY id ASC;
SELECT id, booking_id, amount, status, paid_at FROM payments ORDER BY id ASC;

-- 3.2 Filter properti berdasarkan kota & batas harga maksimal
SELECT p.id, p.title, p.city, p.monthly_price, p.available_rooms, p.status, u.name AS owner_name
FROM properties p
INNER JOIN users u ON u.id = p.owner_id
WHERE p.city = 'Yogyakarta'
  AND p.monthly_price <= 2000000
ORDER BY p.id ASC;

-- 3.3 INNER JOIN multi-tabel untuk daftar booking lengkap dengan pemilik, penyewa, dan status bayar
SELECT
  b.id AS booking_id,
  p.title AS property_title,
  p.city AS property_city,
  u.name AS tenant_name,
  b.check_in,
  b.months,
  b.total_amount,
  b.status AS booking_status,
  pay.status AS payment_status,
  pay.paid_at
FROM bookings b
INNER JOIN properties p ON p.id = b.property_id
INNER JOIN users u ON u.id = b.tenant_id
LEFT JOIN payments pay ON pay.booking_id = b.id
ORDER BY b.id DESC;

-- 3.4 LEFT JOIN & Agregasi pendapatan lunas per properti (dipakai skrip mergePolyglotData.js)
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

-- 3.5 Pessimistic Row-Level Lock sebelum transaksi booking (mencegah race condition / overbooking)
SELECT id, title, monthly_price, available_rooms, status
FROM properties
WHERE id = 1
FOR UPDATE;


-- ============================================================================
-- BAGIAN 4: MERUBAH DATA (DML - UPDATE & ACID TRANSACTION)
-- ============================================================================

-- 4.1 Update data master properti (nama, kota, harga, jumlah kamar, dan status)
UPDATE properties
SET title = 'Kos Melati Eksklusif Plus',
    city = 'Yogyakarta',
    monthly_price = 1950000,
    available_rooms = 3,
    status = 'active'
WHERE id = 1;

-- 4.2 Transaksi ACID: Membuat Booking Baru + Kurangi Stok Kamar + Buat Tagihan Payment
START TRANSACTION;

  -- Kunci baris properti yang akan dipesan
  SELECT id, monthly_price, available_rooms
  FROM properties
  WHERE id = 1
  FOR UPDATE;

  -- Misal available_rooms = 3 -> dikurangi 1 menjadi 2
  UPDATE properties
  SET available_rooms = 2,
      status = 'active'
  WHERE id = 1;

  INSERT INTO bookings (property_id, tenant_id, check_in, months, total_amount, status)
  VALUES (1, 5, '2026-12-15', 2, 3700000, 'pending_payment');

  INSERT INTO payments (booking_id, amount, status, paid_at)
  VALUES (LAST_INSERT_ID(), 3700000, 'unpaid', NULL);

COMMIT;

-- 4.3 Transaksi ACID: Pelunasan Pembayaran (Settlement)
START TRANSACTION;

  SELECT id, status FROM bookings WHERE id = 2 FOR UPDATE;
  SELECT id, status FROM payments WHERE booking_id = 2 FOR UPDATE;

  UPDATE payments
  SET status = 'settlement',
      paid_at = NOW()
  WHERE booking_id = 2;

  UPDATE bookings
  SET status = 'confirmed'
  WHERE id = 2;

COMMIT;

-- 4.4 Transaksi ACID: Pembatalan Booking, Refund Pembayaran, & Pengembalian Stok Kamar
START TRANSACTION;

  SELECT b.id, b.property_id, p.available_rooms
  FROM bookings b
  JOIN properties p ON p.id = b.property_id
  WHERE b.id = 2
  FOR UPDATE;

  UPDATE bookings
  SET status = 'cancelled'
  WHERE id = 2;

  UPDATE payments
  SET status = 'refunded'
  WHERE booking_id = 2;

  UPDATE properties
  SET available_rooms = available_rooms + 1,
      status = 'active'
  WHERE id = 2;

COMMIT;


-- ============================================================================
-- BAGIAN 5: MENGHAPUS DATA (DML - DELETE SESUAI URUTAN FOREIGN KEY)
-- ============================================================================

-- 5.1 Menghapus satu transaksi booking beserta tagihan payment-nya secara atomik
START TRANSACTION;

  DELETE FROM payments WHERE booking_id = 2;
  DELETE FROM bookings WHERE id = 2;

COMMIT;

-- 5.2 Menghapus satu properti beserta seluruh data transaksi terkait (urutan: payments -> bookings -> properties)
START TRANSACTION;

  DELETE FROM payments
  WHERE booking_id IN (SELECT id FROM bookings WHERE property_id = 5);

  DELETE FROM bookings
  WHERE property_id = 5;

  DELETE FROM properties
  WHERE id = 5;

COMMIT;

-- 5.3 Menghapus seluruh data untuk keperluan Reset Demo & mengatur ulang AUTO_INCREMENT
DELETE FROM payments;
DELETE FROM bookings;
DELETE FROM properties;
DELETE FROM users;

ALTER TABLE payments AUTO_INCREMENT = 1;
ALTER TABLE bookings AUTO_INCREMENT = 1;
ALTER TABLE properties AUTO_INCREMENT = 1;
ALTER TABLE users AUTO_INCREMENT = 1;

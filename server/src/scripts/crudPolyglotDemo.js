/**
 * Skrip Demo Siklus CRUD Lengkap Polyglot Persistence (MySQL + MongoDB)
 * --------------------------------------------------------------------
 * Mendemonstrasikan seluruh tahapan query sesuai tugas:
 *  1. Verifikasi Skema Tabel (SQL) & Collection/Index (NoSQL)
 *  2. INSERT / CREATE data baru lintas MySQL + MongoDB + transaksi booking
 *  3. SELECT / FIND + Application-Level Join (Data Stitching)
 *  4. UPDATE data relasional (SQL) & atribut dinamis schema-less (NoSQL)
 *  5. DELETE data uji sesuai urutan Foreign Key (SQL) & deleteOne (NoSQL)
 */

import {
  closeDatabases,
  getMongoCollection,
  getMysqlPool,
  initDatabases,
} from '../config/db.js';

function nowSqlTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function runCrudDemo() {
  console.log('======================================================================');
  console.log(' KOSMO — Demo Siklus CRUD Lengkap Polyglot Persistence');
  console.log('======================================================================');

  const initResult = await initDatabases();
  if (!initResult.mysql.ok || !initResult.mongodb.ok) {
    console.error('[ERROR] Gagal menghubungkan ke kedua database.');
    if (!initResult.mysql.ok) console.error(' - MySQL:', initResult.mysql.error);
    if (!initResult.mongodb.ok) console.error(' - MongoDB:', initResult.mongodb.error);
    process.exitCode = 1;
    return;
  }

  const pool = getMysqlPool();
  const col = getMongoCollection();

  let tempPropertyId = null;
  let tempBookingId = null;

  try {
    // ------------------------------------------------------------------
    // TAHAP 1: Verifikasi Skema SQL & Collection NoSQL
    // ------------------------------------------------------------------
    console.log('\n[TAHAP 1] Verifikasi Struktur Tabel MySQL & Index MongoDB');
    const [tables] = await pool.query('SHOW TABLES');
    const mongoIndexes = await col.indexes();
    console.log(' - Tabel MySQL :', tables.map((r) => Object.values(r)[0]).join(', '));
    console.log(' - Index Mongo :', mongoIndexes.map((idx) => idx.name).join(', '));

    // ------------------------------------------------------------------
    // TAHAP 2: CREATE / INSERT (MySQL + MongoDB)
    // ------------------------------------------------------------------
    console.log('\n[TAHAP 2] CREATE — Insert Properti Baru & Transaksi Booking');
    const [propRes] = await pool.query(
      'INSERT INTO properties (owner_id, title, city, monthly_price, available_rooms, status) VALUES (?, ?, ?, ?, ?, ?)',
      [1, 'Kos Demo Polyglot', 'Semarang', 1650000, 3, 'active']
    );
    tempPropertyId = Number(propRes.insertId);
    console.log(` - MySQL INSERT properties -> id = ${tempPropertyId}`);

    await col.insertOne({
      sql_property_id: tempPropertyId,
      facilities: ['AC', 'WiFi 100Mbps', 'Kamar Mandi Dalam'],
      house_rules: {
        curfew: '23:00',
        pet_allowed: false,
      },
      activity_logs: [
        {
          timestamp: nowSqlTimestamp(),
          action: 'PROPERTY_CREATED',
          actor: 'CRUD Demo Script',
          detail: `Dokumen NoSQL dibuat untuk sql_property_id = ${tempPropertyId}`,
        },
      ],
    });
    console.log(` - MongoDB insertOne property_details -> sql_property_id = ${tempPropertyId}`);

    // Simulasi transaksi ACID booking pada properti baru
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[lockedProp]] = await conn.query(
        'SELECT id, monthly_price, available_rooms FROM properties WHERE id = ? FOR UPDATE',
        [tempPropertyId]
      );
      const nextRooms = lockedProp.available_rooms - 1;
      await conn.query('UPDATE properties SET available_rooms = ? WHERE id = ?', [
        nextRooms,
        tempPropertyId,
      ]);
      const total = lockedProp.monthly_price * 2;
      const [bookRes] = await conn.query(
        'INSERT INTO bookings (property_id, tenant_id, check_in, months, total_amount, status) VALUES (?, ?, ?, ?, ?, ?)',
        [tempPropertyId, 3, '2026-12-20', 2, total, 'pending_payment']
      );
      tempBookingId = Number(bookRes.insertId);
      await conn.query(
        'INSERT INTO payments (booking_id, amount, status, paid_at) VALUES (?, ?, ?, NULL)',
        [tempBookingId, total, 'unpaid']
      );
      await conn.commit();
      console.log(` - MySQL ACID Transaction -> booking #${tempBookingId} & payment dibuat; sisa kamar = ${nextRooms}`);
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    // ------------------------------------------------------------------
    // TAHAP 3: READ & STITCHING (SELECT + findOne)
    // ------------------------------------------------------------------
    console.log('\n[TAHAP 3] READ & STITCHING — Menggabungkan Record MySQL + MongoDB');
    const [[sqlProp]] = await pool.query(
      `SELECT p.*, u.name AS owner_name
       FROM properties p
       JOIN users u ON u.id = p.owner_id
       WHERE p.id = ?`,
      [tempPropertyId]
    );
    const mongoDoc = await col.findOne({ sql_property_id: tempPropertyId });
    const stitched = {
      ...sqlProp,
      facilities: mongoDoc?.facilities || [],
      house_rules: mongoDoc?.house_rules || {},
    };
    console.log(' - Hasil Stitching:', JSON.stringify({
      id: stitched.id,
      title: stitched.title,
      city: stitched.city,
      owner_name: stitched.owner_name,
      available_rooms: stitched.available_rooms,
      facilities: stitched.facilities,
      house_rules: stitched.house_rules,
    }));

    // ------------------------------------------------------------------
    // TAHAP 4: UPDATE (SQL UPDATE + NoSQL Schema-less Update)
    // ------------------------------------------------------------------
    console.log('\n[TAHAP 4] UPDATE — Ubah Harga di MySQL & Tambah Atribut Dinamis di MongoDB');
    await pool.query('UPDATE properties SET monthly_price = ? WHERE id = ?', [
      1750000,
      tempPropertyId,
    ]);
    await col.updateOne(
      { sql_property_id: tempPropertyId },
      {
        $set: { 'house_rules.parkir_mobil': true },
        $addToSet: { facilities: 'Parkir Mobil' },
        $push: {
          activity_logs: {
            timestamp: nowSqlTimestamp(),
            action: 'DEMO_UPDATED',
            actor: 'CRUD Demo Script',
            detail: 'Harga SQL dinaikkan ke Rp1.750.000 & atribut NoSQL parkir_mobil ditambahkan',
          },
        },
      }
    );
    const updatedDoc = await col.findOne({ sql_property_id: tempPropertyId });
    console.log(' - house_rules setelah update NoSQL:', JSON.stringify(updatedDoc.house_rules));
    console.log(' - facilities setelah $addToSet  :', JSON.stringify(updatedDoc.facilities));

    // ------------------------------------------------------------------
    // TAHAP 5: DELETE (Hapus Data Uji Lintas MySQL & MongoDB)
    // ------------------------------------------------------------------
    console.log('\n[TAHAP 5] DELETE — Menghapus Data Uji Sesuai Urutan Foreign Key');
    const delConn = await pool.getConnection();
    try {
      await delConn.beginTransaction();
      await delConn.query('DELETE FROM payments WHERE booking_id = ?', [tempBookingId]);
      await delConn.query('DELETE FROM bookings WHERE id = ?', [tempBookingId]);
      await delConn.query('DELETE FROM properties WHERE id = ?', [tempPropertyId]);
      await delConn.commit();
      console.log(` - MySQL DELETE selesai (payments -> bookings #${tempBookingId} -> properties #${tempPropertyId})`);
    } catch (delErr) {
      await delConn.rollback();
      throw delErr;
    } finally {
      delConn.release();
    }

    const delMongo = await col.deleteOne({ sql_property_id: tempPropertyId });
    console.log(` - MongoDB deleteOne selesai (deletedCount = ${delMongo.deletedCount})`);

    console.log('\n[SUKSES] Seluruh siklus CREATE, READ/STITCH, UPDATE, dan DELETE selesai & database tetap bersih.');
  } finally {
    await closeDatabases();
  }
}

runCrudDemo().catch((err) => {
  console.error('[FATAL]', err.message);
  process.exitCode = 1;
});

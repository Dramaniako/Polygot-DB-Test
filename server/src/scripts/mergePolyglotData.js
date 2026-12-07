/**
 * Program Sederhana Penggabungan Data Polyglot Persistence (MySQL + MongoDB)
 * -------------------------------------------------------------------------
 * Menjalankan query ke MySQL (data relasional & agregasi booking/pembayaran)
 * dan MongoDB (data semi-terstruktur: facilities, house_rules, activity_logs),
 * lalu menggabungkan keduanya di level aplikasi melalui sql_property_id === id.
 *
 * Penggunaan:
 *   npm run demo:merge
 *   npm run demo:merge -- --city=Yogyakarta --facility=AC
 *   npm run demo:merge -- --json
 */

import {
  closeDatabases,
  getDbConfigMeta,
  getMongoCollection,
  getMysqlPool,
  initDatabases,
} from '../config/db.js';

function parseArgs(argv) {
  const opts = { city: '', facility: '', json: false };
  for (const arg of argv) {
    if (arg === '--json') opts.json = true;
    else if (arg.startsWith('--city=')) opts.city = arg.slice('--city='.length).trim();
    else if (arg.startsWith('--facility=')) opts.facility = arg.slice('--facility='.length).trim();
  }
  return opts;
}

async function runMergeProgram() {
  const args = parseArgs(process.argv.slice(2));
  const meta = getDbConfigMeta();

  console.log('======================================================================');
  console.log(' KOSMO — Program Penggabungan Data Polyglot (MySQL + MongoDB)');
  console.log('======================================================================');

  const initResult = await initDatabases();
  if (!initResult.mysql.ok || !initResult.mongodb.ok) {
    console.error('\n[ERROR] Kedua database (MySQL & MongoDB) harus aktif untuk menjalankan penggabungan.');
    if (!initResult.mysql.ok) console.error(` - MySQL (${meta.mysql.host}:${meta.mysql.port}): ${initResult.mysql.error}`);
    if (!initResult.mongodb.ok) console.error(` - MongoDB (${meta.mongodb.uri}): ${initResult.mongodb.error}`);
    process.exitCode = 1;
    return;
  }

  const pool = getMysqlPool();
  const col = getMongoCollection();

  // 1. Ambil data relasional dari MySQL (JOIN users, properties, bookings, payments)
  const sqlWhere = args.city ? 'WHERE p.city = ?' : '';
  const sqlParams = args.city ? [args.city] : [];
  const sqlQuery = `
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
    ${sqlWhere}
    GROUP BY p.id, p.title, p.city, p.monthly_price, p.available_rooms, p.status, u.name, u.email
    ORDER BY p.id ASC
  `;

  const t0 = performance.now();
  const [sqlRows] = await pool.query(sqlQuery, sqlParams);
  const sqlMs = Math.round((performance.now() - t0) * 10) / 10;

  // 2. Ambil data dokumen semi-terstruktur dari MongoDB
  const mongoFilter = {};
  if (args.facility) {
    const escaped = args.facility.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    mongoFilter.facilities = { $regex: escaped, $options: 'i' };
  }

  const t1 = performance.now();
  const mongoDocs = await col.find(mongoFilter).sort({ sql_property_id: 1 }).toArray();
  const mongoMs = Math.round((performance.now() - t1) * 10) / 10;

  // 3. Application-Level Join (Data Stitching) menggunakan Map berdasarkan sql_property_id
  const t2 = performance.now();
  const mongoMap = new Map(mongoDocs.map((doc) => [doc.sql_property_id, doc]));
  const mergedData = [];

  for (const row of sqlRows) {
    const doc = mongoMap.get(row.id);
    if (!doc) continue; // inner join jika ada filter MongoDB
    mergedData.push({
      property_id: row.id,
      mongo_object_id: String(doc._id),
      title: row.title,
      city: row.city,
      owner: {
        name: row.owner_name,
        email: row.owner_email,
      },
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
      latest_activity: Array.isArray(doc.activity_logs) && doc.activity_logs.length > 0
        ? doc.activity_logs[doc.activity_logs.length - 1]
        : null,
    });
  }
  const stitchMs = Math.round((performance.now() - t2) * 10) / 10;

  console.log(`\n[1] Sumber MySQL  : ${meta.mysql.database} -> ${sqlRows.length} baris (${sqlMs} ms)`);
  console.log(`[2] Sumber MongoDB: ${meta.mongodb.database}.${meta.mongodb.collection} -> ${mongoDocs.length} dokumen (${mongoMs} ms)`);
  console.log(`[3] Data Stitching: ${mergedData.length} entitas tergabung via properties.id === sql_property_id (${stitchMs} ms)`);
  if (args.city || args.facility) {
    console.log(`[Filter Aktif]    : city=${args.city || '*'}, facility=${args.facility || '*'}`);
  }

  console.log('\n--- Ringkasan Tabel Hasil Penggabungan SQL + NoSQL ---');
  if (mergedData.length === 0) {
    console.log('(Tidak ada data yang cocok dengan filter)');
  } else {
    console.table(
      mergedData.map((item) => ({
        ID: item.property_id,
        Properti: item.title,
        Kota: item.city,
        Pemilik: item.owner.name,
        HargaBulan: `Rp${item.pricing_and_stock.monthly_price.toLocaleString('id-ID')}`,
        Kamar: item.pricing_and_stock.available_rooms,
        Booking: item.transaction_summary.total_bookings,
        Fasilitas_NoSQL: item.facilities.slice(0, 3).join(', ') + (item.facilities.length > 3 ? '...' : ''),
        Logs_NoSQL: item.activity_logs_count,
      }))
    );
  }

  if (args.json) {
    console.log('\n--- Output JSON Lengkap Hasil Penggabungan ---');
    console.log(JSON.stringify(mergedData, null, 2));
  } else if (mergedData.length > 0) {
    console.log('\n--- Contoh 1 Dokumen JSON Tergabung (Properti Pertama) ---');
    console.log(JSON.stringify(mergedData[0], null, 2));
    console.log('\nTips: jalankan dengan flag `--json` untuk mencetak seluruh JSON, atau `--city=Yogyakarta --facility=AC` untuk filter lintas database.');
  }
}

runMergeProgram()
  .catch((err) => {
    console.error('[FATAL]', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabases();
  });

import { Router } from 'express';
import {
  getConnectionStatus,
  getMongoCollection,
  getMongoDb,
  getMysqlPool,
  resetAndSeedData,
} from '../config/db.js';
import { emitDbUpdate, getFullState, getTraceHistory, pushTrace } from '../services/stateService.js';
import { executeRawMongoQuery } from '../services/nosqlConsoleService.js';

function isPlainObject(val) {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function serializeMongoDoc(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  if (Array.isArray(doc)) return doc.map(serializeMongoDoc);
  const copy = { ...doc };
  if (copy._id !== undefined && copy._id !== null) {
    copy._id = String(copy._id);
  }
  return copy;
}

function nowSqlTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function makeTrace(actionName, title, steps) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actionName,
    title,
    timestamp: nowSqlTimestamp(),
    totalDurationMs: Math.round(steps.reduce((acc, s) => acc + (s.durationMs || 0), 0) * 10) / 10,
    steps,
  };
}

export function createApiRouter(io) {
  const router = Router();

  router.get('/health', async (_req, res) => {
    try {
      const status = await getConnectionStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/state', async (req, res) => {
    try {
      const t0 = performance.now();
      const state = await getFullState();
      const stitchMs = Math.round((performance.now() - t0) * 10) / 10;

      if (req.query.withTrace === '1') {
        const trace = makeTrace('DATA_STITCHING', 'Refresh & Backend Data Stitching', [
          {
            step: 1,
            engine: 'MySQL',
            operation: 'SELECT properties, bookings, payments, users',
            detail: `Mengambil ${state.sql.properties.length} properti & ${state.sql.bookings.length} booking relasional`,
            durationMs: state.connections.mysql.latencyMs ?? 1,
            status: 'ok',
          },
          {
            step: 2,
            engine: 'MongoDB',
            operation: 'property_details.find({}).sort({ sql_property_id: 1 })',
            detail: `Mengambil ${state.nosql.property_details.length} dokumen semi-terstruktur`,
            durationMs: state.connections.mongodb.latencyMs ?? 1,
            status: 'ok',
          },
          {
            step: 3,
            engine: 'Stitch',
            operation: 'Backend Data Stitching (property.id === doc.sql_property_id)',
            detail: `Menggabungkan ${state.stitchedProperties.length} kartu kos siap tampil di UI`,
            durationMs: stitchMs,
            status: 'ok',
          },
        ]);
        pushTrace(trace);
        return res.json({
          ...state,
          latestTrace: trace,
          highlights: { sql: {}, nosql: {} },
          traceHistory: getTraceHistory(),
        });
      }

      res.json({
        ...state,
        latestTrace: getTraceHistory()[0] || null,
        highlights: { sql: {}, nosql: {} },
        traceHistory: getTraceHistory(),
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * Endpoint khusus Data Stitching dengan filter lintas database:
   * - city & maxPrice difilter di MySQL
   * - facility & petAllowed difilter di MongoDB
   * - Penggabungan dilakukan di Node.js lewat sql_property_id === property.id
   */
  router.get('/properties/stitched', async (req, res) => {
    const pool = getMysqlPool();
    const col = getMongoCollection();
    if (!pool || !col) {
      return res.status(503).json({ error: 'Database MySQL atau MongoDB belum terhubung.' });
    }

    const city = String(req.query.city || '').trim();
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;
    const facility = String(req.query.facility || '').trim();
    const petAllowedRaw = req.query.petAllowed;
    const petAllowed =
      petAllowedRaw === 'true' ? true : petAllowedRaw === 'false' ? false : null;

    try {
      const sqlClauses = [];
      const sqlParams = [];
      if (city) {
        sqlClauses.push('p.city = ?');
        sqlParams.push(city);
      }
      if (maxPrice && !Number.isNaN(maxPrice) && maxPrice > 0) {
        sqlClauses.push('p.monthly_price <= ?');
        sqlParams.push(maxPrice);
      }
      const whereSql = sqlClauses.length > 0 ? `WHERE ${sqlClauses.join(' AND ')}` : '';

      const tSql = performance.now();
      const [sqlProps] = await pool.query(
        `SELECT p.id, p.owner_id, u.name AS owner_name, p.title, p.city, p.monthly_price, p.available_rooms, p.status
         FROM properties p
         JOIN users u ON u.id = p.owner_id
         ${whereSql}
         ORDER BY p.id ASC`,
        sqlParams
      );
      const sqlMs = Math.round((performance.now() - tSql) * 10) / 10;

      const mongoFilter = {};
      if (facility) {
        const escaped = facility.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        mongoFilter.facilities = { $regex: escaped, $options: 'i' };
      }
      if (petAllowed !== null) {
        mongoFilter['house_rules.pet_allowed'] = petAllowed;
      }

      const tMongo = performance.now();
      const mongoDocs = await col.find(mongoFilter).sort({ sql_property_id: 1 }).toArray();
      const mongoMs = Math.round((performance.now() - tMongo) * 10) / 10;

      const tStitch = performance.now();
      const docMap = new Map(mongoDocs.map((d) => [d.sql_property_id, d]));
      const stitched = [];
      for (const prop of sqlProps) {
        const doc = docMap.get(prop.id);
        if (!doc) continue;
        stitched.push({
          ...prop,
          mongo_id: String(doc._id),
          facilities: doc.facilities || [],
          house_rules: doc.house_rules || {},
          activity_logs: doc.activity_logs || [],
        });
      }
      const stitchMs = Math.round((performance.now() - tStitch) * 10) / 10;

      const trace = makeTrace('FILTERED_STITCHING', 'Query Gabungan MySQL + MongoDB', [
        {
          step: 1,
          engine: 'MySQL',
          operation: `SELECT p.*, u.name FROM properties p JOIN users u ${whereSql || '(all)'}`,
          detail: `${sqlProps.length} baris kandidat dari MySQL`,
          durationMs: sqlMs,
          status: 'ok',
        },
        {
          step: 2,
          engine: 'MongoDB',
          operation: `property_details.find(${JSON.stringify(mongoFilter)})`,
          detail: `${mongoDocs.length} dokumen kandidat dari MongoDB`,
          durationMs: mongoMs,
          status: 'ok',
        },
        {
          step: 3,
          engine: 'Stitch',
          operation: 'Inner Join Node.js (sql_property_id === properties.id)',
          detail: `${stitched.length} properti lolos filter gabungan`,
          durationMs: stitchMs,
          status: 'ok',
        },
      ]);

      res.json({
        count: stitched.length,
        filters: { city: city || null, maxPrice, facility: facility || null, petAllowed },
        data: stitched,
        trace,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * CREATE Properti lintas database (MySQL INSERT + MongoDB insertOne)
   */
  router.post('/properties', async (req, res) => {
    const pool = getMysqlPool();
    const col = getMongoCollection();
    if (!pool || !col) {
      return res.status(503).json({ error: 'Database MySQL atau MongoDB belum terhubung.' });
    }

    const ownerId = Number(req.body.owner_id);
    const title = String(req.body.title || '').trim();
    const city = String(req.body.city || '').trim();
    const monthlyPrice = Number(req.body.monthly_price);
    const availableRooms = Number(req.body.available_rooms ?? 1);
    const rawFacilities = Array.isArray(req.body.facilities) ? req.body.facilities : [];
    const rawHouseRules =
      req.body.house_rules && typeof req.body.house_rules === 'object' && !Array.isArray(req.body.house_rules)
        ? req.body.house_rules
        : {};

    if (!ownerId || !title || !city || Number.isNaN(monthlyPrice) || monthlyPrice <= 0 || Number.isNaN(availableRooms) || availableRooms < 0) {
      return res.status(400).json({
        error: 'Input properti tidak valid (periksa owner_id, title, city, monthly_price > 0, available_rooms >= 0).',
      });
    }

    const cleanFacilities = rawFacilities.map((f) => String(f).trim()).filter(Boolean);
    const propStatus = availableRooms > 0 ? 'active' : 'full';
    const steps = [];
    let insertedPropertyId = null;

    try {
      const [[owner]] = await pool.query('SELECT id, name, role FROM users WHERE id = ?', [ownerId]);
      if (!owner) {
        return res.status(404).json({ error: `Pemilik (user id=${ownerId}) tidak ditemukan di MySQL.` });
      }

      let t = performance.now();
      const [sqlResult] = await pool.query(
        'INSERT INTO properties (owner_id, title, city, monthly_price, available_rooms, status) VALUES (?, ?, ?, ?, ?, ?)',
        [ownerId, title, city, monthlyPrice, availableRooms, propStatus]
      );
      insertedPropertyId = Number(sqlResult.insertId);
      steps.push({
        step: 1,
        engine: 'MySQL',
        operation: `INSERT INTO properties (id=${insertedPropertyId}, title='${title}', city='${city}')`,
        detail: `Menyimpan data master terstruktur properti baru oleh ${owner.name}`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      const mongoDoc = {
        sql_property_id: insertedPropertyId,
        facilities: cleanFacilities,
        house_rules: rawHouseRules,
        activity_logs: [
          {
            timestamp: nowSqlTimestamp(),
            action: 'PROPERTY_CREATED',
            actor: owner.name,
            detail: `Properti #${insertedPropertyId} "${title}" dibuat lintas MySQL + MongoDB`,
          },
        ],
      };

      try {
        await col.insertOne(mongoDoc);
      } catch (mongoErr) {
        // Compensating rollback: hapus baris SQL jika insert MongoDB gagal
        await pool.query('DELETE FROM properties WHERE id = ?', [insertedPropertyId]);
        throw new Error(`MongoDB insertOne gagal sehingga SQL di-rollback: ${mongoErr.message}`);
      }

      steps.push({
        step: 2,
        engine: 'MongoDB',
        operation: `property_details.insertOne({ sql_property_id: ${insertedPropertyId}, facilities: [${cleanFacilities.length}], house_rules: {...} })`,
        detail: `Menyimpan dokumen atribut fleksibel & menautkan sql_property_id = ${insertedPropertyId}`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      steps.push({
        step: 3,
        engine: 'Stitch',
        operation: 'Backend Data Stitching + Socket.IO Broadcast (db:update)',
        detail: `Properti #${insertedPropertyId} siap ditampilkan pada daftar kos`,
        durationMs: 0.4,
        status: 'ok',
      });

      const trace = makeTrace('CREATE_PROPERTY', `Tambah Properti #${insertedPropertyId} (${title})`, steps);
      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: {
          sql: { properties: [insertedPropertyId] },
          nosql: { [insertedPropertyId]: ['facilities', 'house_rules', 'activity_logs'] },
        },
      });

      res.status(201).json(payload);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * UPDATE data relasional properti di MySQL + catat log di MongoDB
   */
  router.patch('/properties/:id', async (req, res) => {
    const pool = getMysqlPool();
    const col = getMongoCollection();
    if (!pool || !col) {
      return res.status(503).json({ error: 'Database MySQL atau MongoDB belum terhubung.' });
    }

    const propertyId = Number(req.params.id);
    if (!propertyId) {
      return res.status(400).json({ error: 'ID properti tidak valid.' });
    }

    try {
      const [[existing]] = await pool.query('SELECT * FROM properties WHERE id = ?', [propertyId]);
      if (!existing) {
        return res.status(404).json({ error: `Properti #${propertyId} tidak ditemukan di MySQL.` });
      }

      const nextTitle = req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
      const nextCity = req.body.city !== undefined ? String(req.body.city).trim() : existing.city;
      const nextPrice =
        req.body.monthly_price !== undefined ? Number(req.body.monthly_price) : existing.monthly_price;
      const nextRooms =
        req.body.available_rooms !== undefined ? Number(req.body.available_rooms) : existing.available_rooms;

      if (!nextTitle || !nextCity || Number.isNaN(nextPrice) || nextPrice <= 0 || Number.isNaN(nextRooms) || nextRooms < 0) {
        return res.status(400).json({ error: 'Input pembaruan properti tidak valid.' });
      }

      const nextStatus = nextRooms > 0 ? 'active' : 'full';
      const steps = [];

      let t = performance.now();
      await pool.query(
        'UPDATE properties SET title = ?, city = ?, monthly_price = ?, available_rooms = ?, status = ? WHERE id = ?',
        [nextTitle, nextCity, nextPrice, nextRooms, nextStatus, propertyId]
      );
      steps.push({
        step: 1,
        engine: 'MySQL',
        operation: `UPDATE properties SET title='${nextTitle}', city='${nextCity}', monthly_price=${nextPrice}, available_rooms=${nextRooms}, status='${nextStatus}' WHERE id = ${propertyId}`,
        detail: `Memperbarui kolom relasional properti #${propertyId}`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      await col.updateOne(
        { sql_property_id: propertyId },
        {
          $push: {
            activity_logs: {
              timestamp: nowSqlTimestamp(),
              action: 'PROPERTY_UPDATED',
              actor: 'Admin / Pemilik Kos',
              detail: `Data SQL diperbarui: "${nextTitle}" (${nextCity}), Rp${nextPrice.toLocaleString('id-ID')}/bln, ${nextRooms} kamar`,
            },
          },
        }
      );
      steps.push({
        step: 2,
        engine: 'MongoDB',
        operation: `property_details.updateOne({ sql_property_id: ${propertyId} }, { $push: { activity_logs: ... } })`,
        detail: `Mencatat jejak PROPERTY_UPDATED ke dokumen NoSQL`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      steps.push({
        step: 3,
        engine: 'Stitch',
        operation: 'Backend Data Stitching + Socket.IO Broadcast (db:update)',
        detail: `Menyinkronkan pembaruan properti #${propertyId}`,
        durationMs: 0.3,
        status: 'ok',
      });

      const trace = makeTrace('UPDATE_PROPERTY_SQL', `Update Properti #${propertyId} (${nextTitle})`, steps);
      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: {
          sql: { properties: [propertyId] },
          nosql: { [propertyId]: ['activity_logs'] },
        },
      });

      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * DELETE Properti lintas database (MySQL FK-ordered DELETE + MongoDB deleteOne)
   */
  router.delete('/properties/:id', async (req, res) => {
    const pool = getMysqlPool();
    const col = getMongoCollection();
    if (!pool || !col) {
      return res.status(503).json({ error: 'Database MySQL atau MongoDB belum terhubung.' });
    }

    const propertyId = Number(req.params.id);
    if (!propertyId) {
      return res.status(400).json({ error: 'ID properti tidak valid.' });
    }

    const steps = [];
    const conn = await pool.getConnection();

    try {
      let t = performance.now();
      await conn.beginTransaction();
      steps.push({
        step: 1,
        engine: 'MySQL',
        operation: 'BEGIN TRANSACTION',
        detail: `Memulai transaksi penghapusan properti #${propertyId} sesuai urutan Foreign Key`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      const [[prop]] = await conn.query('SELECT id, title FROM properties WHERE id = ? FOR UPDATE', [propertyId]);
      if (!prop) {
        await conn.rollback();
        return res.status(404).json({ error: `Properti #${propertyId} tidak ditemukan.` });
      }

      const [relatedBookings] = await conn.query('SELECT id FROM bookings WHERE property_id = ?', [propertyId]);
      const bookingIds = relatedBookings.map((b) => b.id);

      if (bookingIds.length > 0) {
        t = performance.now();
        await conn.query('DELETE FROM payments WHERE booking_id IN (?)', [bookingIds]);
        steps.push({
          step: steps.length + 1,
          engine: 'MySQL',
          operation: `DELETE FROM payments WHERE booking_id IN (${bookingIds.join(', ')})`,
          detail: `Menghapus ${bookingIds.length} record payments terkait sebelum menghapus bookings`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });

        t = performance.now();
        await conn.query('DELETE FROM bookings WHERE property_id = ?', [propertyId]);
        steps.push({
          step: steps.length + 1,
          engine: 'MySQL',
          operation: `DELETE FROM bookings WHERE property_id = ${propertyId}`,
          detail: `Menghapus ${bookingIds.length} record bookings terkait`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });
      }

      t = performance.now();
      await conn.query('DELETE FROM properties WHERE id = ?', [propertyId]);
      steps.push({
        step: steps.length + 1,
        engine: 'MySQL',
        operation: `DELETE FROM properties WHERE id = ${propertyId}`,
        detail: `Menghapus baris master properti "${prop.title}"`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      await conn.commit();
      steps.push({
        step: steps.length + 1,
        engine: 'MySQL',
        operation: 'COMMIT',
        detail: 'Penghapusan relasional di MySQL berhasil dikomit',
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      const mongoRes = await col.deleteOne({ sql_property_id: propertyId });
      steps.push({
        step: steps.length + 1,
        engine: 'MongoDB',
        operation: `property_details.deleteOne({ sql_property_id: ${propertyId} })`,
        detail: `Menghapus ${mongoRes.deletedCount} dokumen NoSQL terkait`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      steps.push({
        step: steps.length + 1,
        engine: 'Stitch',
        operation: 'Socket.IO Broadcast (db:update)',
        detail: 'Memperbarui seluruh panel visualizer setelah penghapusan lintas DB',
        durationMs: 0.3,
        status: 'ok',
      });

      const trace = makeTrace('DELETE_PROPERTY', `Hapus Properti #${propertyId} (${prop.title})`, steps);
      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: { sql: {}, nosql: {} },
      });

      res.json(payload);
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // ignore rollback error
      }
      res.status(500).json({ error: err.message });
    } finally {
      conn.release();
    }
  });

  router.post('/bookings', async (req, res) => {
    const pool = getMysqlPool();
    const col = getMongoCollection();
    if (!pool || !col) {
      return res.status(503).json({ error: 'Database MySQL atau MongoDB belum terhubung.' });
    }

    const propertyId = Number(req.body.property_id);
    const tenantId = Number(req.body.tenant_id);
    const checkIn = String(req.body.check_in || '').trim();
    const months = Number(req.body.months || 1);

    if (!propertyId || !tenantId || !checkIn || months < 1 || months > 24) {
      return res.status(400).json({ error: 'Input booking tidak valid (periksa properti, penyewa, tanggal check-in, dan durasi).' });
    }

    const steps = [];
    const conn = await pool.getConnection();

    try {
      let t = performance.now();
      await conn.beginTransaction();
      steps.push({
        step: 1,
        engine: 'MySQL',
        operation: 'BEGIN TRANSACTION',
        detail: 'Memulai transaksi ACID untuk menjaga konsistensi stok kamar & tagihan',
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      const [[prop]] = await conn.query(
        'SELECT id, title, monthly_price, available_rooms, status FROM properties WHERE id = ? FOR UPDATE',
        [propertyId]
      );
      const [[tenant]] = await conn.query('SELECT id, name, role FROM users WHERE id = ?', [tenantId]);

      if (!prop || !tenant) {
        await conn.rollback();
        steps.push({
          step: 2,
          engine: 'MySQL',
          operation: 'ROLLBACK',
          detail: 'Properti atau penyewa tidak ditemukan di MySQL',
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'error',
        });
        const trace = makeTrace('BOOKING_FAILED', 'Booking Dibatalkan (Entity Tidak Ditemukan)', steps);
        await emitDbUpdate(io, { latestTrace: trace });
        return res.status(404).json({ error: 'Properti atau penyewa tidak ditemukan.' });
      }

      if (prop.available_rooms <= 0) {
        await conn.rollback();
        steps.push({
          step: 2,
          engine: 'MySQL',
          operation: `SELECT ... FOR UPDATE -> ROLLBACK`,
          detail: `Stok kamar ${prop.title} habis (available_rooms = 0). ACID mencegah overbooking.`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'error',
        });
        const trace = makeTrace('BOOKING_ROLLBACK', `ACID Rollback: ${prop.title} Penuh`, steps);
        const payload = await emitDbUpdate(io, { latestTrace: trace });
        return res.status(400).json({ error: `Kamar di ${prop.title} sudah penuh (0 tersedia).`, state: payload });
      }

      const nextRooms = prop.available_rooms - 1;
      const nextPropStatus = nextRooms <= 0 ? 'full' : 'active';
      const totalAmount = prop.monthly_price * months;

      t = performance.now();
      await conn.query(
        'UPDATE properties SET available_rooms = ?, status = ? WHERE id = ?',
        [nextRooms, nextPropStatus, propertyId]
      );
      steps.push({
        step: 2,
        engine: 'MySQL',
        operation: `UPDATE properties SET available_rooms = ${nextRooms}, status = '${nextPropStatus}' WHERE id = ${propertyId}`,
        detail: `Stok kamar "${prop.title}" berkurang (${prop.available_rooms} -> ${nextRooms})`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      const [bookingRes] = await conn.query(
        'INSERT INTO bookings (property_id, tenant_id, check_in, months, total_amount, status) VALUES (?, ?, ?, ?, ?, ?)',
        [propertyId, tenantId, checkIn, months, totalAmount, 'pending_payment']
      );
      const bookingId = bookingRes.insertId;
      steps.push({
        step: 3,
        engine: 'MySQL',
        operation: `INSERT INTO bookings (id=${bookingId}, status='pending_payment')`,
        detail: `${tenant.name} menyewa ${months} bulan mulai ${checkIn} (Rp${totalAmount.toLocaleString('id-ID')})`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      const [paymentRes] = await conn.query(
        'INSERT INTO payments (booking_id, amount, status, paid_at) VALUES (?, ?, ?, NULL)',
        [bookingId, totalAmount, 'unpaid']
      );
      const paymentId = paymentRes.insertId;
      steps.push({
        step: 4,
        engine: 'MySQL',
        operation: `INSERT INTO payments (id=${paymentId}, booking_id=${bookingId}, status='unpaid')`,
        detail: `Tagihan pembayaran dibuat menunggu pelunasan`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      await conn.commit();
      steps.push({
        step: 5,
        engine: 'MySQL',
        operation: 'COMMIT',
        detail: 'Seluruh perubahan relasional MySQL dikomit permanen (ACID)',
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      // Sinkronisasi Activity Log ke MongoDB
      t = performance.now();
      const logEntry = {
        timestamp: nowSqlTimestamp(),
        action: 'BOOKING_CREATED',
        actor: tenant.name,
        detail: `Booking #${bookingId} (${months} bln, Rp${totalAmount.toLocaleString('id-ID')}) dibuat; sisa kamar: ${nextRooms}`,
      };
      await col.updateOne(
        { sql_property_id: propertyId },
        { $push: { activity_logs: logEntry } }
      );
      steps.push({
        step: 6,
        engine: 'MongoDB',
        operation: `property_details.updateOne({ sql_property_id: ${propertyId} }, { $push: { activity_logs: ... } })`,
        detail: `Menambahkan log aktivitas BOOKING_CREATED ke dokumen NoSQL properti #${propertyId}`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      const trace = makeTrace(
        'CREATE_BOOKING',
        `Booking Baru #${bookingId} (${prop.title})`,
        steps
      );
      steps.push({
        step: 7,
        engine: 'Stitch',
        operation: 'Backend Data Stitching + Socket.IO Broadcast (db:update)',
        detail: 'Menggabungkan tabel MySQL + dokumen MongoDB lalu mengirim ke visualizer',
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });
      trace.totalDurationMs = Math.round(steps.reduce((acc, s) => acc + (s.durationMs || 0), 0) * 10) / 10;

      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: {
          sql: {
            properties: [propertyId],
            bookings: [bookingId],
            payments: [paymentId],
          },
          nosql: {
            [propertyId]: ['activity_logs'],
          },
        },
      });

      res.status(201).json(payload);
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // ignore rollback error
      }
      res.status(500).json({ error: err.message });
    } finally {
      conn.release();
    }
  });

  router.patch('/bookings/:id/status', async (req, res) => {
    const pool = getMysqlPool();
    const col = getMongoCollection();
    if (!pool || !col) {
      return res.status(503).json({ error: 'Database MySQL atau MongoDB belum terhubung.' });
    }

    const bookingId = Number(req.params.id);
    const action = req.body.action; // 'settle' | 'cancel'

    if (!bookingId || !['settle', 'cancel'].includes(action)) {
      return res.status(400).json({ error: 'Aksi tidak valid. Gunakan "settle" atau "cancel".' });
    }

    const steps = [];
    const conn = await pool.getConnection();

    try {
      let t = performance.now();
      await conn.beginTransaction();
      steps.push({
        step: 1,
        engine: 'MySQL',
        operation: 'BEGIN TRANSACTION',
        detail: `Mengunci baris booking #${bookingId} dan payment terkait`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      const [[booking]] = await conn.query(
        `SELECT b.*, u.name AS tenant_name, p.title AS property_title, p.available_rooms
         FROM bookings b
         JOIN users u ON u.id = b.tenant_id
         JOIN properties p ON p.id = b.property_id
         WHERE b.id = ? FOR UPDATE`,
        [bookingId]
      );

      if (!booking) {
        await conn.rollback();
        return res.status(404).json({ error: `Booking #${bookingId} tidak ditemukan.` });
      }

      const [[payment]] = await conn.query(
        'SELECT * FROM payments WHERE booking_id = ? FOR UPDATE',
        [bookingId]
      );

      const highlightedTables = {
        bookings: [bookingId],
        payments: payment ? [payment.id] : [],
      };

      let logAction = '';
      let logDetail = '';

      if (action === 'settle') {
        if (booking.status !== 'pending_payment') {
          await conn.rollback();
          return res.status(400).json({
            error: `Booking #${bookingId} berstatus "${booking.status}", hanya booking "pending_payment" yang dapat dilunasi.`,
          });
        }

        const paidAt = nowSqlTimestamp();
        t = performance.now();
        await conn.query(
          'UPDATE payments SET status = ?, paid_at = ? WHERE booking_id = ?',
          ['settlement', paidAt, bookingId]
        );
        steps.push({
          step: 2,
          engine: 'MySQL',
          operation: `UPDATE payments SET status = 'settlement', paid_at = '${paidAt}' WHERE booking_id = ${bookingId}`,
          detail: `Pembayaran #${payment?.id} ditandai lunas (settlement)`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });

        t = performance.now();
        await conn.query('UPDATE bookings SET status = ? WHERE id = ?', ['confirmed', bookingId]);
        steps.push({
          step: 3,
          engine: 'MySQL',
          operation: `UPDATE bookings SET status = 'confirmed' WHERE id = ${bookingId}`,
          detail: `Status booking #${bookingId} dikonfirmasi`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });

        logAction = 'PAYMENT_SETTLED';
        logDetail = `Pembayaran #${payment?.id} lunas (settlement) oleh ${booking.tenant_name}; booking #${bookingId} confirmed`;
      } else {
        if (booking.status === 'cancelled') {
          await conn.rollback();
          return res.status(400).json({ error: `Booking #${bookingId} sudah dibatalkan sebelumnya.` });
        }

        const nextPaymentStatus = booking.status === 'confirmed' ? 'refunded' : 'refunded';
        t = performance.now();
        await conn.query('UPDATE bookings SET status = ? WHERE id = ?', ['cancelled', bookingId]);
        steps.push({
          step: 2,
          engine: 'MySQL',
          operation: `UPDATE bookings SET status = 'cancelled' WHERE id = ${bookingId}`,
          detail: `Booking #${bookingId} dibatalkan`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });

        t = performance.now();
        await conn.query('UPDATE payments SET status = ? WHERE booking_id = ?', [nextPaymentStatus, bookingId]);
        steps.push({
          step: 3,
          engine: 'MySQL',
          operation: `UPDATE payments SET status = '${nextPaymentStatus}' WHERE booking_id = ${bookingId}`,
          detail: `Status pembayaran diubah menjadi ${nextPaymentStatus}`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });

        const restoredRooms = booking.available_rooms + 1;
        t = performance.now();
        await conn.query(
          'UPDATE properties SET available_rooms = ?, status = ? WHERE id = ?',
          [restoredRooms, 'active', booking.property_id]
        );
        highlightedTables.properties = [booking.property_id];
        steps.push({
          step: 4,
          engine: 'MySQL',
          operation: `UPDATE properties SET available_rooms = ${restoredRooms}, status = 'active' WHERE id = ${booking.property_id}`,
          detail: `Stok kamar "${booking.property_title}" dikembalikan (${booking.available_rooms} -> ${restoredRooms})`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });

        logAction = 'BOOKING_CANCELLED';
        logDetail = `Booking #${bookingId} dibatalkan; stok kamar dikembalikan menjadi ${restoredRooms}`;
      }

      t = performance.now();
      await conn.commit();
      steps.push({
        step: steps.length + 1,
        engine: 'MySQL',
        operation: 'COMMIT',
        detail: 'Transaksi perubahan status booking & pembayaran berhasil dikomit',
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      await col.updateOne(
        { sql_property_id: booking.property_id },
        {
          $push: {
            activity_logs: {
              timestamp: nowSqlTimestamp(),
              action: logAction,
              actor: booking.tenant_name,
              detail: logDetail,
            },
          },
        }
      );
      steps.push({
        step: steps.length + 1,
        engine: 'MongoDB',
        operation: `property_details.updateOne({ sql_property_id: ${booking.property_id} }, { $push: { activity_logs: ... } })`,
        detail: `Mencatat ${logAction} di log aktivitas dokumen MongoDB`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      steps.push({
        step: steps.length + 1,
        engine: 'Stitch',
        operation: 'Backend Data Stitching + Socket.IO Broadcast',
        detail: 'Mengirim snapshot MySQL & MongoDB terbaru ke seluruh client',
        durationMs: 0.4,
        status: 'ok',
      });

      const trace = makeTrace(
        action === 'settle' ? 'SETTLE_PAYMENT' : 'CANCEL_BOOKING',
        action === 'settle'
          ? `Pelunasan Pembayaran Booking #${bookingId}`
          : `Pembatalan Booking #${bookingId} & Pengembalian Stok`,
        steps
      );

      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: {
          sql: highlightedTables,
          nosql: {
            [booking.property_id]: ['activity_logs'],
          },
        },
      });

      res.json(payload);
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // ignore
      }
      res.status(500).json({ error: err.message });
    } finally {
      conn.release();
    }
  });

  /**
   * DELETE Booking & Payment terkait di MySQL (+ kembalikan stok jika belum cancelled) + Log MongoDB
   */
  router.delete('/bookings/:id', async (req, res) => {
    const pool = getMysqlPool();
    const col = getMongoCollection();
    if (!pool || !col) {
      return res.status(503).json({ error: 'Database MySQL atau MongoDB belum terhubung.' });
    }

    const bookingId = Number(req.params.id);
    if (!bookingId) {
      return res.status(400).json({ error: 'ID booking tidak valid.' });
    }

    const steps = [];
    const conn = await pool.getConnection();

    try {
      let t = performance.now();
      await conn.beginTransaction();
      steps.push({
        step: 1,
        engine: 'MySQL',
        operation: 'BEGIN TRANSACTION',
        detail: `Mengunci booking #${bookingId} dan data terkait sebelum penghapusan`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      const [[booking]] = await conn.query(
        `SELECT b.*, u.name AS tenant_name, p.title AS property_title, p.available_rooms
         FROM bookings b
         JOIN users u ON u.id = b.tenant_id
         JOIN properties p ON p.id = b.property_id
         WHERE b.id = ? FOR UPDATE`,
        [bookingId]
      );

      if (!booking) {
        await conn.rollback();
        return res.status(404).json({ error: `Booking #${bookingId} tidak ditemukan.` });
      }

      const highlightedTables = {};
      if (booking.status !== 'cancelled') {
        const restoredRooms = booking.available_rooms + 1;
        t = performance.now();
        await conn.query(
          'UPDATE properties SET available_rooms = ?, status = ? WHERE id = ?',
          [restoredRooms, 'active', booking.property_id]
        );
        highlightedTables.properties = [booking.property_id];
        steps.push({
          step: steps.length + 1,
          engine: 'MySQL',
          operation: `UPDATE properties SET available_rooms = ${restoredRooms}, status = 'active' WHERE id = ${booking.property_id}`,
          detail: `Mengembalikan stok kamar "${booking.property_title}" sebelum menghapus booking aktif`,
          durationMs: Math.round((performance.now() - t) * 10) / 10,
          status: 'ok',
        });
      }

      t = performance.now();
      await conn.query('DELETE FROM payments WHERE booking_id = ?', [bookingId]);
      steps.push({
        step: steps.length + 1,
        engine: 'MySQL',
        operation: `DELETE FROM payments WHERE booking_id = ${bookingId}`,
        detail: `Menghapus tagihan pembayaran untuk booking #${bookingId}`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      await conn.query('DELETE FROM bookings WHERE id = ?', [bookingId]);
      steps.push({
        step: steps.length + 1,
        engine: 'MySQL',
        operation: `DELETE FROM bookings WHERE id = ${bookingId}`,
        detail: `Menghapus baris booking #${bookingId} (${booking.tenant_name})`,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      await conn.commit();
      steps.push({
        step: steps.length + 1,
        engine: 'MySQL',
        operation: 'COMMIT',
        detail: 'Transaksi penghapusan booking & payment dikomit',
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      t = performance.now();
      await col.updateOne(
        { sql_property_id: booking.property_id },
        {
          $push: {
            activity_logs: {
              timestamp: nowSqlTimestamp(),
              action: 'BOOKING_DELETED',
              actor: 'Admin',
              detail: `Booking #${bookingId} (${booking.tenant_name}) dihapus permanen dari MySQL`,
            },
          },
        }
      );
      steps.push({
        step: steps.length + 1,
        engine: 'MongoDB',
        operation: `property_details.updateOne({ sql_property_id: ${booking.property_id} }, { $push: { activity_logs: ... } })`,
        detail: 'Mencatat penghapusan booking pada log aktivitas MongoDB',
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      steps.push({
        step: steps.length + 1,
        engine: 'Stitch',
        operation: 'Backend Data Stitching + Socket.IO Broadcast',
        detail: 'Memperbarui snapshot tabel MySQL & dokumen MongoDB di UI',
        durationMs: 0.3,
        status: 'ok',
      });

      const trace = makeTrace('DELETE_BOOKING', `Hapus Permanen Booking #${bookingId}`, steps);
      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: {
          sql: highlightedTables,
          nosql: { [booking.property_id]: ['activity_logs'] },
        },
      });

      res.json(payload);
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // ignore rollback error
      }
      res.status(500).json({ error: err.message });
    } finally {
      conn.release();
    }
  });

  router.patch('/properties/:id/nosql', async (req, res) => {
    const col = getMongoCollection();
    if (!col) {
      return res.status(503).json({ error: 'Database MongoDB belum terhubung.' });
    }

    const propertyId = Number(req.params.id);
    const { facilities, house_rules, changedFields = [], summary } = req.body;

    if (!propertyId || !Array.isArray(facilities) || typeof house_rules !== 'object' || house_rules === null || Array.isArray(house_rules)) {
      return res.status(400).json({ error: 'Payload NoSQL tidak valid (facilities harus array dan house_rules harus object).' });
    }

    try {
      const existing = await col.findOne({ sql_property_id: propertyId });
      if (!existing) {
        return res.status(404).json({ error: `Dokumen property_details untuk sql_property_id=${propertyId} tidak ditemukan.` });
      }

      const steps = [
        {
          step: 1,
          engine: 'Skipped',
          operation: 'MySQL: 0 Queries Executed (No ALTER TABLE / No SQL Write)',
          detail: 'Perubahan atribut dinamis ditangani sepenuhnya oleh MongoDB tanpa menyentuh skema MySQL',
          durationMs: 0,
          status: 'skipped',
        },
      ];

      const cleanFacilities = facilities
        .map((f) => String(f).trim())
        .filter(Boolean);

      const logDetail = summary || `Pembaruan atribut fleksibel NoSQL (${changedFields.join(', ') || 'facilities / house_rules'})`;

      const t = performance.now();
      await col.updateOne(
        { sql_property_id: propertyId },
        {
          $set: {
            facilities: cleanFacilities,
            house_rules,
          },
          $push: {
            activity_logs: {
              timestamp: nowSqlTimestamp(),
              action: 'NOSQL_ATTR_UPDATED',
              actor: 'Admin / Pemilik Kos',
              detail: logDetail,
            },
          },
        }
      );

      steps.push({
        step: 2,
        engine: 'MongoDB',
        operation: `property_details.updateOne({ sql_property_id: ${propertyId} }, { $set: { facilities, house_rules }, $push: { activity_logs } })`,
        detail: logDetail,
        durationMs: Math.round((performance.now() - t) * 10) / 10,
        status: 'ok',
      });

      steps.push({
        step: 3,
        engine: 'Stitch',
        operation: 'Backend Data Stitching + Socket.IO Broadcast',
        detail: `Menyinkronkan dokumen properti #${propertyId} ke panel SQL/NoSQL Inspector`,
        durationMs: 0.4,
        status: 'ok',
      });

      const nosqlHighlightKeys = Array.from(new Set([...changedFields, 'activity_logs']));
      const trace = makeTrace(
        'NOSQL_FLEX_UPDATE',
        `Update Atribut Fleksibel NoSQL (Properti #${propertyId})`,
        steps
      );

      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: {
          sql: {},
          nosql: {
            [propertyId]: nosqlHighlightKeys,
          },
        },
      });

      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/reset', async (_req, res) => {
    try {
      const t = performance.now();
      await resetAndSeedData();
      const durationMs = Math.round((performance.now() - t) * 10) / 10;

      const trace = makeTrace('RESET_DEMO', 'Reset & Re-Seed MySQL + MongoDB', [
        {
          step: 1,
          engine: 'MySQL',
          operation: 'DELETE payments, bookings, properties, users + RESET AUTO_INCREMENT + SEED',
          detail: 'Mengembalikan 5 users, 4 properties, 2 bookings, 2 payments awal',
          durationMs: Math.round(durationMs * 0.6 * 10) / 10,
          status: 'ok',
        },
        {
          step: 2,
          engine: 'MongoDB',
          operation: 'property_details.deleteMany({}) + insertMany(4 docs)',
          detail: 'Mengembalikan 4 dokumen awal yang terhubung ke sql_property_id 1..4',
          durationMs: Math.round(durationMs * 0.4 * 10) / 10,
          status: 'ok',
        },
        {
          step: 3,
          engine: 'Stitch',
          operation: 'Socket.IO Broadcast (db:update)',
          detail: 'Seluruh visualizer diperbarui dengan dataset awal',
          durationMs: 0.3,
          status: 'ok',
        },
      ]);

      const payload = await emitDbUpdate(io, {
        latestTrace: trace,
        highlights: {
          sql: { properties: [1, 2, 3, 4], bookings: [1, 2], payments: [1, 2] },
          nosql: { 1: ['facilities', 'house_rules'], 2: ['facilities', 'house_rules'] },
        },
      });

      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * Query Console: Eksekusi langsung query SQL (MySQL)
   */
  router.post('/query/sql', async (req, res) => {
    const pool = getMysqlPool();
    if (!pool) {
      return res.status(503).json({ error: 'Database MySQL belum terhubung.' });
    }

    const rawSql = String(req.body?.sql || '').trim();
    const cleanSql = rawSql.replace(/;+\s*$/, '');
    if (!cleanSql) {
      return res.status(400).json({ error: 'Query SQL tidak boleh kosong.' });
    }

    const forbiddenPattern =
      /\b(DROP\s+DATABASE|CREATE\s+DATABASE|SHUTDOWN|GRANT|REVOKE|CREATE\s+USER|DROP\s+USER|ALTER\s+USER|FLUSH|INTO\s+OUTFILE|LOAD_FILE|LOAD\s+DATA)\b/i;
    if (forbiddenPattern.test(cleanSql)) {
      return res.status(400).json({
        error: 'Perintah administratif tersebut diblokir pada Query Console demi keamanan database.',
      });
    }

    try {
      const t0 = performance.now();
      const [rowsOrHeader, fields] = await pool.query(cleanSql);
      const durationMs = Math.round((performance.now() - t0) * 10) / 10;

      const isRows = Array.isArray(rowsOrHeader);
      const resultData = isRows
        ? {
            kind: 'rows',
            columns: Array.isArray(fields)
              ? fields.map((f) => f.name)
              : rowsOrHeader[0]
              ? Object.keys(rowsOrHeader[0])
              : [],
            rows: rowsOrHeader,
            rowCount: rowsOrHeader.length,
          }
        : {
            kind: 'result',
            affectedRows: rowsOrHeader?.affectedRows ?? 0,
            insertId: rowsOrHeader?.insertId ?? 0,
            changedRows: rowsOrHeader?.changedRows ?? 0,
            info: rowsOrHeader?.info || 'Query berhasil dieksekusi.',
          };

      const trace = makeTrace('CONSOLE_SQL', 'Query Console: Eksekusi MySQL', [
        {
          step: 1,
          engine: 'MySQL',
          operation: cleanSql.length > 140 ? `${cleanSql.slice(0, 140)}...` : cleanSql,
          detail: isRows
            ? `Mengembalikan ${resultData.rowCount} baris`
            : `affectedRows=${resultData.affectedRows}, insertId=${resultData.insertId}`,
          durationMs,
          status: 'ok',
        },
      ]);

      const payload = await emitDbUpdate(io, { latestTrace: trace });

      res.json({
        ok: true,
        engine: 'MySQL',
        sql: cleanSql,
        durationMs,
        ...resultData,
        state: payload,
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Gagal mengeksekusi query SQL.' });
    }
  });

  /**
   * Query Console: Eksekusi langsung operasi NoSQL (MongoDB)
   */
  router.post('/query/nosql', async (req, res) => {
    const mongoDb = getMongoDb();
    if (!mongoDb) {
      return res.status(503).json({ error: 'Database MongoDB belum terhubung.' });
    }

    // Mode Manual (MQL / Shell bebas seperti db.property_details.find(...))
    if (req.body?.mode === 'raw' || (typeof req.body?.query === 'string' && req.body.query.trim())) {
      const rawQuery = String(req.body?.query || '');
      try {
        const t0 = performance.now();
        const rawRes = await executeRawMongoQuery(mongoDb, rawQuery);
        const durationMs = Math.round((performance.now() - t0) * 10) / 10;

        const trace = makeTrace('CONSOLE_NOSQL_RAW', `Query Console: ${rawRes.opLabel}`, [
          {
            step: 1,
            engine: 'MongoDB',
            operation: rawQuery.trim().length > 140 ? `${rawQuery.trim().slice(0, 140)}...` : rawQuery.trim(),
            detail: rawRes.summary,
            durationMs,
            status: 'ok',
          },
        ]);

        const payload = await emitDbUpdate(io, { latestTrace: trace });

        return res.json({
          ok: true,
          engine: 'MongoDB',
          mode: 'raw',
          query: rawQuery,
          collection: rawRes.collection,
          operation: rawRes.operation,
          durationMs,
          summary: rawRes.summary,
          data: rawRes.data,
          state: payload,
        });
      } catch (err) {
        return res.status(400).json({ error: err.message || 'Gagal mengeksekusi query MQL manual.' });
      }
    }

    const collectionName = String(req.body?.collection || 'property_details').trim();
    const operation = String(req.body?.operation || 'find').trim();
    const filter = req.body?.filter ?? {};
    const update = req.body?.update ?? {};
    const document = req.body?.document ?? null;
    const documents = req.body?.documents ?? null;
    const pipeline = req.body?.pipeline ?? [];
    const options = isPlainObject(req.body?.options) ? req.body.options : {};

    const allowedOps = [
      'find',
      'findOne',
      'countDocuments',
      'aggregate',
      'insertOne',
      'insertMany',
      'updateOne',
      'updateMany',
      'deleteOne',
      'deleteMany',
      'listCollections',
    ];

    if (!allowedOps.includes(operation)) {
      return res.status(400).json({ error: `Operasi "${operation}" tidak didukung.` });
    }

    if (
      operation !== 'listCollections' &&
      (!/^[a-zA-Z0-9_.-]{1,64}$/.test(collectionName) || collectionName.startsWith('system.'))
    ) {
      return res.status(400).json({ error: 'Nama collection tidak valid.' });
    }

    try {
      const col = mongoDb.collection(collectionName);
      const t0 = performance.now();
      let data = null;
      let summary = '';

      if (operation === 'listCollections') {
        const cols = await mongoDb.listCollections().toArray();
        data = cols.map((c) => ({ name: c.name, type: c.type }));
        summary = `${data.length} collection ditemukan`;
      } else if (operation === 'find') {
        if (!isPlainObject(filter)) {
          return res.status(400).json({ error: 'Filter untuk find harus berupa JSON object.' });
        }
        const findOpts = {};
        if (isPlainObject(options.projection)) {
          findOpts.projection = options.projection;
        }
        const rawLimit = Number(options.limit);
        const safeLimit =
          Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(200, Math.floor(rawLimit)) : 100;

        let cursor = col.find(filter, findOpts);
        if (isPlainObject(options.sort)) {
          cursor = cursor.sort(options.sort);
        }
        cursor = cursor.limit(safeLimit);
        const docs = await cursor.toArray();
        data = docs.map(serializeMongoDoc);
        summary = `${data.length} dokumen ditemukan`;
      } else if (operation === 'findOne') {
        if (!isPlainObject(filter)) {
          return res.status(400).json({ error: 'Filter untuk findOne harus berupa JSON object.' });
        }
        const findOpts = isPlainObject(options.projection) ? { projection: options.projection } : {};
        const doc = await col.findOne(filter, findOpts);
        data = doc ? serializeMongoDoc(doc) : null;
        summary = data ? '1 dokumen ditemukan' : 'Dokumen tidak ditemukan (null)';
      } else if (operation === 'countDocuments') {
        if (!isPlainObject(filter)) {
          return res.status(400).json({ error: 'Filter untuk countDocuments harus berupa JSON object.' });
        }
        const count = await col.countDocuments(filter);
        data = { count };
        summary = `Total dokumen cocok: ${count}`;
      } else if (operation === 'aggregate') {
        if (!Array.isArray(pipeline)) {
          return res.status(400).json({ error: 'Pipeline untuk aggregate harus berupa JSON array.' });
        }
        const docs = await col.aggregate(pipeline).toArray();
        data = docs.map(serializeMongoDoc);
        summary = `Pipeline mengembalikan ${data.length} dokumen`;
      } else if (operation === 'insertOne') {
        if (!isPlainObject(document)) {
          return res.status(400).json({ error: 'Document untuk insertOne harus berupa JSON object.' });
        }
        const r = await col.insertOne(document);
        data = { acknowledged: r.acknowledged, insertedId: String(r.insertedId) };
        summary = `1 dokumen ditambahkan (_id=${data.insertedId})`;
      } else if (operation === 'insertMany') {
        if (!Array.isArray(documents) || documents.length === 0 || !documents.every(isPlainObject)) {
          return res.status(400).json({ error: 'Documents untuk insertMany harus berupa array JSON object tidak kosong.' });
        }
        const r = await col.insertMany(documents);
        data = {
          acknowledged: r.acknowledged,
          insertedCount: r.insertedCount,
          insertedIds: Object.fromEntries(
            Object.entries(r.insertedIds || {}).map(([k, v]) => [k, String(v)])
          ),
        };
        summary = `${r.insertedCount} dokumen ditambahkan`;
      } else if (operation === 'updateOne' || operation === 'updateMany') {
        if (!isPlainObject(filter) || !isPlainObject(update)) {
          return res.status(400).json({ error: `Filter dan Update untuk ${operation} harus berupa JSON object.` });
        }
        const r =
          operation === 'updateOne'
            ? await col.updateOne(filter, update)
            : await col.updateMany(filter, update);
        data = {
          acknowledged: r.acknowledged,
          matchedCount: r.matchedCount,
          modifiedCount: r.modifiedCount,
          upsertedId: r.upsertedId ? String(r.upsertedId) : null,
        };
        summary = `matched=${r.matchedCount}, modified=${r.modifiedCount}`;
      } else if (operation === 'deleteOne' || operation === 'deleteMany') {
        if (!isPlainObject(filter)) {
          return res.status(400).json({ error: `Filter untuk ${operation} harus berupa JSON object.` });
        }
        const r =
          operation === 'deleteOne'
            ? await col.deleteOne(filter)
            : await col.deleteMany(filter);
        data = { acknowledged: r.acknowledged, deletedCount: r.deletedCount };
        summary = `${r.deletedCount} dokumen dihapus`;
      }

      const durationMs = Math.round((performance.now() - t0) * 10) / 10;

      const opLabel =
        operation === 'listCollections'
          ? 'db.listCollections()'
          : `${collectionName}.${operation}(...)`;

      const trace = makeTrace('CONSOLE_NOSQL', `Query Console: MongoDB ${operation}`, [
        {
          step: 1,
          engine: 'MongoDB',
          operation: opLabel,
          detail: summary,
          durationMs,
          status: 'ok',
        },
      ]);

      const payload = await emitDbUpdate(io, { latestTrace: trace });

      res.json({
        ok: true,
        engine: 'MongoDB',
        collection: collectionName,
        operation,
        durationMs,
        summary,
        data,
        state: payload,
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Gagal mengeksekusi query MongoDB.' });
    }
  });

  return router;
}

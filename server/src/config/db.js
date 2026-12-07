import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { MongoClient } from 'mongodb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function formatDbError(err) {
  if (!err) return 'Unknown error';
  if (err.message) return err.message;
  if (Array.isArray(err.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message || e.code || String(e)).join('; ');
  }
  return err.code || String(err);
}

const MYSQL_CONFIG = {
  host: process.env.MYSQL_HOST || 'localhost',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD ?? '',
  database: process.env.MYSQL_DATABASE || 'kosmo_sql',
};

const MONGO_CONFIG = {
  uri: process.env.MONGODB_URI || 'mongodb://localhost:27017',
  database: process.env.MONGODB_DATABASE || 'kosmo_nosql',
  collection: 'property_details',
};

let mysqlPool = null;
let mongoClient = null;
let mongoDb = null;

export function getMysqlPool() {
  return mysqlPool;
}

export function getMongoDb() {
  return mongoDb;
}

export function getMongoCollection() {
  if (!mongoDb) return null;
  return mongoDb.collection(MONGO_CONFIG.collection);
}

export function getDbConfigMeta() {
  return {
    mysql: {
      host: MYSQL_CONFIG.host,
      port: MYSQL_CONFIG.port,
      user: MYSQL_CONFIG.user,
      database: MYSQL_CONFIG.database,
    },
    mongodb: {
      uri: MONGO_CONFIG.uri,
      database: MONGO_CONFIG.database,
      collection: MONGO_CONFIG.collection,
    },
  };
}

async function ensureMysqlSchema() {
  const bootstrapConn = await mysql.createConnection({
    host: MYSQL_CONFIG.host,
    port: MYSQL_CONFIG.port,
    user: MYSQL_CONFIG.user,
    password: MYSQL_CONFIG.password,
  });

  await bootstrapConn.query(
    `CREATE DATABASE IF NOT EXISTS \`${MYSQL_CONFIG.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await bootstrapConn.end();

  mysqlPool = mysql.createPool({
    host: MYSQL_CONFIG.host,
    port: MYSQL_CONFIG.port,
    user: MYSQL_CONFIG.user,
    password: MYSQL_CONFIG.password,
    database: MYSQL_CONFIG.database,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
  });

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(120) NOT NULL UNIQUE,
      role ENUM('tenant', 'owner') NOT NULL
    ) ENGINE=InnoDB
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS properties (
      id INT AUTO_INCREMENT PRIMARY KEY,
      owner_id INT NOT NULL,
      title VARCHAR(150) NOT NULL,
      city VARCHAR(80) NOT NULL,
      monthly_price INT NOT NULL,
      available_rooms INT NOT NULL DEFAULT 0,
      status ENUM('active', 'full') NOT NULL DEFAULT 'active',
      FOREIGN KEY (owner_id) REFERENCES users(id)
    ) ENGINE=InnoDB
  `);

  await mysqlPool.query(`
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
    ) ENGINE=InnoDB
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      booking_id INT NOT NULL,
      amount INT NOT NULL,
      status ENUM('unpaid', 'settlement', 'refunded') NOT NULL DEFAULT 'unpaid',
      paid_at DATETIME NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    ) ENGINE=InnoDB
  `);
}

async function ensureMongoConnection() {
  mongoClient = new MongoClient(MONGO_CONFIG.uri, {
    family: 4,
    serverSelectionTimeoutMS: 5000,
  });
  await mongoClient.connect();
  mongoDb = mongoClient.db(MONGO_CONFIG.database);

  const existingCollections = await mongoDb
    .listCollections({ name: MONGO_CONFIG.collection })
    .toArray();

  if (existingCollections.length === 0) {
    await mongoDb.createCollection(MONGO_CONFIG.collection, {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['sql_property_id', 'facilities', 'house_rules', 'activity_logs'],
          properties: {
            sql_property_id: { bsonType: ['int', 'long', 'double'] },
            facilities: {
              bsonType: 'array',
              items: { bsonType: 'string' },
            },
            house_rules: { bsonType: 'object' },
            activity_logs: {
              bsonType: 'array',
              items: {
                bsonType: 'object',
                required: ['timestamp', 'action', 'actor', 'detail'],
              },
            },
          },
        },
      },
      validationLevel: 'moderate',
    });
  }

  const collection = mongoDb.collection(MONGO_CONFIG.collection);
  await collection.createIndex({ sql_property_id: 1 }, { unique: true });
  await collection.createIndex({ facilities: 1 });
}

function getInitialMongoSeedDocs() {
  return [
    {
      sql_property_id: 1,
      facilities: ['AC', 'WiFi 100Mbps', 'Kamar Mandi Dalam', 'Token Listrik', 'Dapur Bersama'],
      house_rules: {
        curfew: '23:00',
        pet_allowed: false,
        guest_overnight: 'Izin pengelola',
      },
      activity_logs: [
        {
          timestamp: '2026-11-25 09:30:00',
          action: 'PROPERTY_SYNCED',
          actor: 'System Seed',
          detail: 'Dokumen atribut NoSQL ditautkan ke properties.id = 1',
        },
        {
          timestamp: '2026-11-26 14:15:00',
          action: 'BOOKING_CREATED',
          actor: 'Andi Pratama',
          detail: 'Booking #1 (3 bulan) dibuat via ACID MySQL Transaction',
        },
        {
          timestamp: '2026-11-26 14:22:00',
          action: 'PAYMENT_SETTLED',
          actor: 'Andi Pratama',
          detail: 'Pembayaran #1 lunas (settlement) dan booking #1 confirmed',
        },
      ],
    },
    {
      sql_property_id: 2,
      facilities: ['AC Inverter', 'WiFi 150Mbps', 'Smart TV', 'Kamar Mandi Dalam', 'Laundry Mingguan'],
      house_rules: {
        curfew: 'Bebas 24 Jam (Akses Kartu)',
        pet_allowed: false,
        guest_overnight: 'Maksimal 2 malam dengan lapor satpam',
        parkir_motor: true,
      },
      activity_logs: [
        {
          timestamp: '2026-11-25 09:30:00',
          action: 'PROPERTY_SYNCED',
          actor: 'System Seed',
          detail: 'Dokumen atribut NoSQL ditautkan ke properties.id = 2',
        },
        {
          timestamp: '2026-11-27 10:05:00',
          action: 'BOOKING_CREATED',
          actor: 'Nadia Kusuma',
          detail: 'Booking #2 (2 bulan) menunggu pembayaran (pending_payment)',
        },
      ],
    },
    {
      sql_property_id: 3,
      facilities: ['Water Heater', 'WiFi 75Mbps', 'Balkon Pribadi', 'Meja Belajar'],
      house_rules: {
        curfew: '22:30',
        pet_allowed: true,
        guest_overnight: 'Dilarang menginap untuk lawan jenis',
      },
      activity_logs: [
        {
          timestamp: '2026-11-25 09:30:00',
          action: 'PROPERTY_SYNCED',
          actor: 'System Seed',
          detail: 'Dokumen atribut NoSQL ditautkan ke properties.id = 3',
        },
      ],
    },
    {
      sql_property_id: 4,
      facilities: ['Kipas Angin / AC Opsional', 'WiFi 50Mbps', 'CCTV 24 Jam', 'Kulkas Bersama'],
      house_rules: {
        curfew: '23:30',
        pet_allowed: false,
        guest_overnight: 'Khusus keluarga inti',
        quiet_hours: '22:00 - 06:00',
      },
      activity_logs: [
        {
          timestamp: '2026-11-25 09:30:00',
          action: 'PROPERTY_SYNCED',
          actor: 'System Seed',
          detail: 'Dokumen atribut NoSQL ditautkan ke properties.id = 4',
        },
      ],
    },
  ];
}

export async function seedIfEmpty() {
  if (mysqlPool) {
    const [[{ total }]] = await mysqlPool.query('SELECT COUNT(*) AS total FROM users');
    if (total === 0) {
      await mysqlPool.query(`
        INSERT INTO users (id, name, email, role) VALUES
          (1, 'Budi Santoso', 'budi.owner@kosmo.id', 'owner'),
          (2, 'Siti Rahmawati', 'siti.owner@kosmo.id', 'owner'),
          (3, 'Andi Pratama', 'andi.tenant@kosmo.id', 'tenant'),
          (4, 'Nadia Kusuma', 'nadia.tenant@kosmo.id', 'tenant'),
          (5, 'Rizky Fauzan', 'rizky.tenant@kosmo.id', 'tenant')
      `);

      await mysqlPool.query(`
        INSERT INTO properties (id, owner_id, title, city, monthly_price, available_rooms, status) VALUES
          (1, 1, 'Kos Melati Eksklusif', 'Yogyakarta', 1850000, 3, 'active'),
          (2, 1, 'Paviliun Menteng Residence', 'Jakarta Selatan', 3200000, 2, 'active'),
          (3, 2, 'Griya Dago Asri', 'Bandung', 1500000, 1, 'active'),
          (4, 2, 'Kos Kencana Putra & Putri', 'Surabaya', 1250000, 4, 'active')
      `);

      await mysqlPool.query(`
        INSERT INTO bookings (id, property_id, tenant_id, check_in, months, total_amount, status) VALUES
          (1, 1, 3, '2026-12-01', 3, 5550000, 'confirmed'),
          (2, 2, 4, '2026-12-10', 2, 6400000, 'pending_payment')
      `);

      await mysqlPool.query(`
        INSERT INTO payments (id, booking_id, amount, status, paid_at) VALUES
          (1, 1, 5550000, 'settlement', '2026-11-26 14:22:00'),
          (2, 2, 6400000, 'unpaid', NULL)
      `);
    }
  }

  const col = getMongoCollection();
  if (col) {
    const count = await col.countDocuments();
    if (count === 0) {
      await col.insertMany(getInitialMongoSeedDocs());
    }
  }
}

export async function resetAndSeedData() {
  if (!mysqlPool) throw new Error('Koneksi MySQL belum siap.');
  const col = getMongoCollection();
  if (!col) throw new Error('Koneksi MongoDB belum siap.');

  const conn = await mysqlPool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM payments');
    await conn.query('DELETE FROM bookings');
    await conn.query('DELETE FROM properties');
    await conn.query('DELETE FROM users');
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  // Reset AUTO_INCREMENT outside transaction (DDL causes implicit commit in MySQL)
  await mysqlPool.query('ALTER TABLE payments AUTO_INCREMENT = 1');
  await mysqlPool.query('ALTER TABLE bookings AUTO_INCREMENT = 1');
  await mysqlPool.query('ALTER TABLE properties AUTO_INCREMENT = 1');
  await mysqlPool.query('ALTER TABLE users AUTO_INCREMENT = 1');

  await col.deleteMany({});
  await seedIfEmpty();
}

export async function initDatabases() {
  const result = {
    mysql: { ok: false, error: null },
    mongodb: { ok: false, error: null },
  };

  try {
    await ensureMysqlSchema();
    result.mysql.ok = true;
    console.log(`[MySQL] Terhubung ke ${MYSQL_CONFIG.user}@${MYSQL_CONFIG.host}:${MYSQL_CONFIG.port}/${MYSQL_CONFIG.database}`);
  } catch (err) {
    result.mysql.error = formatDbError(err);
    console.error('[MySQL] Gagal inisialisasi:', result.mysql.error);
  }

  try {
    await ensureMongoConnection();
    result.mongodb.ok = true;
    console.log(`[MongoDB] Terhubung ke ${MONGO_CONFIG.uri}/${MONGO_CONFIG.database} (${MONGO_CONFIG.collection})`);
  } catch (err) {
    result.mongodb.error = formatDbError(err);
    console.error('[MongoDB] Gagal inisialisasi:', result.mongodb.error);
  }

  try {
    await seedIfEmpty();
  } catch (err) {
    console.error('[Seed] Gagal mengisi data awal:', formatDbError(err));
  }

  return result;
}

export async function closeDatabases() {
  if (mysqlPool) {
    await mysqlPool.end().catch(() => {});
    mysqlPool = null;
  }
  if (mongoClient) {
    await mongoClient.close().catch(() => {});
    mongoClient = null;
    mongoDb = null;
  }
}

export async function getConnectionStatus() {
  const mysqlStatus = {
    connected: false,
    host: MYSQL_CONFIG.host,
    port: MYSQL_CONFIG.port,
    user: MYSQL_CONFIG.user,
    database: MYSQL_CONFIG.database,
    latencyMs: null,
    error: null,
  };

  const mongoStatus = {
    connected: false,
    uri: MONGO_CONFIG.uri,
    database: MONGO_CONFIG.database,
    collection: MONGO_CONFIG.collection,
    latencyMs: null,
    error: null,
  };

  if (mysqlPool) {
    const start = performance.now();
    try {
      await mysqlPool.query('SELECT 1');
      mysqlStatus.connected = true;
      mysqlStatus.latencyMs = Math.round((performance.now() - start) * 10) / 10;
    } catch (err) {
      mysqlStatus.error = formatDbError(err);
    }
  } else {
    mysqlStatus.error = 'Pool belum diinisialisasi';
  }

  if (mongoDb) {
    const start = performance.now();
    try {
      await mongoDb.admin().ping();
      mongoStatus.connected = true;
      mongoStatus.latencyMs = Math.round((performance.now() - start) * 10) / 10;
    } catch (err) {
      mongoStatus.error = formatDbError(err);
    }
  } else {
    mongoStatus.error = 'MongoClient belum terhubung';
  }

  return { mysql: mysqlStatus, mongodb: mongoStatus };
}

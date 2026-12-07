import { getConnectionStatus, getMongoCollection, getMysqlPool } from '../config/db.js';

const MAX_TRACE_HISTORY = 15;
const traceHistory = [];

export function getTraceHistory() {
  return [...traceHistory];
}

export function pushTrace(trace) {
  traceHistory.unshift(trace);
  if (traceHistory.length > MAX_TRACE_HISTORY) {
    traceHistory.length = MAX_TRACE_HISTORY;
  }
  return trace;
}

/**
 * Application-Level Join (Data Stitching) antara tabel relasional MySQL dan dokumen MongoDB.
 */
export function stitchProperties({
  users = [],
  properties = [],
  bookings = [],
  payments = [],
  propertyDetails = [],
}) {
  const userMap = new Map(users.map((u) => [u.id, u]));
  const detailMap = new Map(propertyDetails.map((d) => [d.sql_property_id, d]));
  const paymentByBookingMap = new Map(payments.map((pay) => [pay.booking_id, pay]));

  const statsByPropMap = new Map();
  for (const b of bookings) {
    const current = statsByPropMap.get(b.property_id) || { booking_count: 0, confirmed_revenue: 0 };
    current.booking_count += 1;
    const pay = paymentByBookingMap.get(b.id);
    if (pay && pay.status === 'settlement') {
      current.confirmed_revenue += Number(pay.amount || 0);
    }
    statsByPropMap.set(b.property_id, current);
  }

  return properties.map((prop) => {
    const owner = userMap.get(prop.owner_id);
    const nosql = detailMap.get(prop.id);
    const stats = statsByPropMap.get(prop.id) || { booking_count: 0, confirmed_revenue: 0 };
    return {
      ...prop,
      owner_name: owner?.name || `Owner #${prop.owner_id}`,
      owner_email: owner?.email || null,
      booking_count: stats.booking_count,
      confirmed_revenue: stats.confirmed_revenue,
      mongo_id: nosql?._id || null,
      facilities: nosql?.facilities || [],
      house_rules: nosql?.house_rules || {},
      activity_logs: nosql?.activity_logs || [],
    };
  });
}

export async function getFullState() {
  const pool = getMysqlPool();
  const col = getMongoCollection();
  const connections = await getConnectionStatus();

  let users = [];
  let properties = [];
  let bookings = [];
  let payments = [];

  if (pool && connections.mysql.connected) {
    const [[uRows], [pRows], [bRows], [payRows]] = await Promise.all([
      pool.query('SELECT id, name, email, role FROM users ORDER BY id ASC'),
      pool.query('SELECT id, owner_id, title, city, monthly_price, available_rooms, status FROM properties ORDER BY id ASC'),
      pool.query('SELECT id, property_id, tenant_id, check_in, months, total_amount, status FROM bookings ORDER BY id ASC'),
      pool.query('SELECT id, booking_id, amount, status, paid_at FROM payments ORDER BY id ASC'),
    ]);
    users = uRows;
    properties = pRows;
    bookings = bRows;
    payments = payRows;
  }

  let propertyDetails = [];
  if (col && connections.mongodb.connected) {
    const docs = await col.find({}).sort({ sql_property_id: 1 }).toArray();
    propertyDetails = docs.map((doc) => ({
      ...doc,
      _id: String(doc._id),
    }));
  }

  // Backend Data Stitching: menggabungkan data relasional MySQL dengan dokumen fleksibel MongoDB
  const userMap = new Map(users.map((u) => [u.id, u]));
  const propertyMap = new Map(properties.map((p) => [p.id, p]));
  const paymentByBookingMap = new Map(payments.map((pay) => [pay.booking_id, pay]));

  const stitchedProperties = stitchProperties({
    users,
    properties,
    bookings,
    payments,
    propertyDetails,
  });

  const enrichedBookings = [...bookings]
    .sort((a, b) => b.id - a.id)
    .map((b) => {
      const prop = propertyMap.get(b.property_id);
      const tenant = userMap.get(b.tenant_id);
      const pay = paymentByBookingMap.get(b.id);
      return {
        ...b,
        property_title: prop?.title || `Properti #${b.property_id}`,
        property_city: prop?.city || '-',
        tenant_name: tenant?.name || `Tenant #${b.tenant_id}`,
        payment_id: pay?.id || null,
        payment_status: pay?.status || 'unpaid',
        paid_at: pay?.paid_at || null,
      };
    });

  return {
    connections,
    sql: {
      users,
      properties,
      bookings,
      payments,
    },
    nosql: {
      property_details: propertyDetails,
    },
    stitchedProperties,
    enrichedBookings,
    syncedAt: new Date().toISOString(),
  };
}

export async function emitDbUpdate(io, { latestTrace = null, highlights = { sql: {}, nosql: {} } } = {}) {
  if (latestTrace) {
    pushTrace(latestTrace);
  }
  const state = await getFullState();
  const payload = {
    ...state,
    latestTrace,
    highlights,
    traceHistory: getTraceHistory(),
  };
  if (io) {
    io.emit('db:update', payload);
  }
  return payload;
}

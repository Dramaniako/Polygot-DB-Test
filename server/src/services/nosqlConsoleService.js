import vm from 'node:vm';
import { types } from 'node:util';
import { ObjectId } from 'mongodb';

const COLLECTION_NAME_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
const FORBIDDEN_TOKEN_RE =
  /\b(dropDatabase|process|require|import|global|globalThis|Function|eval|__proto__|prototype|constructor|child_process)\b/i;

function assertValidCollection(name) {
  const clean = String(name || '').trim();
  if (!COLLECTION_NAME_RE.test(clean) || clean.startsWith('system.')) {
    throw new Error(`Nama collection "${name}" tidak valid.`);
  }
  return clean;
}

/**
 * Mengonversi objek lintas-realm dari node:vm (RegExp, Date, Array, Object)
 * ke instance realm host agar driver MongoDB menerimanya sebagai BSON valid.
 */
function normalizeVmValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val !== 'object') return val;

  if (val instanceof ObjectId || val?._bsontype === 'ObjectId') {
    return new ObjectId(String(val));
  }
  if (types.isRegExp(val)) {
    return new RegExp(val.source, val.flags);
  }
  if (types.isDate(val)) {
    return new Date(val.getTime());
  }
  if (Array.isArray(val)) {
    return val.map(normalizeVmValue);
  }

  const out = {};
  for (const [k, v] of Object.entries(val)) {
    out[k] = normalizeVmValue(v);
  }
  return out;
}

function serializeMongoDoc(doc) {
  if (doc === null || doc === undefined) return doc;
  if (typeof doc !== 'object') return doc;
  if (doc instanceof ObjectId || doc?._bsontype === 'ObjectId') return String(doc);
  if (doc instanceof Date) return doc.toISOString();
  if (Array.isArray(doc)) return doc.map(serializeMongoDoc);

  const copy = {};
  for (const [k, v] of Object.entries(doc)) {
    copy[k] = serializeMongoDoc(v);
  }
  return copy;
}

function makeCursorDescriptor(collection, filter = {}, projection = undefined) {
  const descriptor = {
    __kosmoType: 'collection_op',
    collection,
    operation: 'find',
    filter,
    projection,
    sortSpec: undefined,
    skipCount: undefined,
    limitCount: undefined,
    countOnly: false,
    sort(spec) {
      descriptor.sortSpec = spec;
      return descriptor;
    },
    projection(spec) {
      descriptor.projection = spec;
      return descriptor;
    },
    project(spec) {
      descriptor.projection = spec;
      return descriptor;
    },
    skip(n) {
      descriptor.skipCount = n;
      return descriptor;
    },
    limit(n) {
      descriptor.limitCount = n;
      return descriptor;
    },
    count() {
      descriptor.countOnly = true;
      return descriptor;
    },
    pretty() {
      return descriptor;
    },
    toArray() {
      return descriptor;
    },
  };
  return descriptor;
}

function makeCollectionHandle(rawName) {
  const collection = assertValidCollection(rawName);

  return {
    find(filter = {}, projection = undefined) {
      return makeCursorDescriptor(collection, filter, projection);
    },
    findOne(filter = {}, projection = undefined) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'findOne',
        filter,
        projection,
      };
    },
    countDocuments(filter = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'countDocuments',
        filter,
      };
    },
    count(filter = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'countDocuments',
        filter,
      };
    },
    distinct(field, filter = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'distinct',
        field,
        filter,
      };
    },
    aggregate(pipeline = []) {
      const desc = {
        __kosmoType: 'collection_op',
        collection,
        operation: 'aggregate',
        pipeline,
        toArray() {
          return desc;
        },
        pretty() {
          return desc;
        },
      };
      return desc;
    },
    insertOne(document) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'insertOne',
        document,
      };
    },
    insertMany(documents) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'insertMany',
        documents,
      };
    },
    updateOne(filter, update, options = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'updateOne',
        filter,
        update,
        options,
      };
    },
    updateMany(filter, update, options = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'updateMany',
        filter,
        update,
        options,
      };
    },
    replaceOne(filter, replacement, options = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'replaceOne',
        filter,
        replacement,
        options,
      };
    },
    deleteOne(filter = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'deleteOne',
        filter,
      };
    },
    deleteMany(filter = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'deleteMany',
        filter,
      };
    },
    createIndex(keys, options = {}) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'createIndex',
        keys,
        options,
      };
    },
    getIndexes() {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'getIndexes',
      };
    },
    dropIndex(indexName) {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'dropIndex',
        indexName,
      };
    },
    drop() {
      return {
        __kosmoType: 'collection_op',
        collection,
        operation: 'drop',
      };
    },
  };
}

function createDbSandboxProxy() {
  const dbMethods = {
    getCollectionNames() {
      return { __kosmoType: 'db_op', operation: 'getCollectionNames' };
    },
    listCollections() {
      return { __kosmoType: 'db_op', operation: 'listCollections' };
    },
    createCollection(name, options = {}) {
      return {
        __kosmoType: 'db_op',
        operation: 'createCollection',
        collection: assertValidCollection(name),
        options,
      };
    },
    getCollection(name) {
      return makeCollectionHandle(name);
    },
    dropDatabase() {
      throw new Error('Perintah dropDatabase() diblokir pada Query Console demi keamanan database.');
    },
  };

  return new Proxy(dbMethods, {
    get(target, prop) {
      if (typeof prop === 'symbol') return undefined;
      if (Object.prototype.hasOwnProperty.call(target, prop)) {
        return target[prop];
      }
      return makeCollectionHandle(prop);
    },
  });
}

function preprocessRawQuery(rawQuery) {
  let text = String(rawQuery || '').trim();
  // Hapus komentar satu baris // ... di awal atau baris terpisah secara aman
  text = text.replace(/^\s*use\s*\([^)]*\)\s*;?\s*/i, '');
  text = text.replace(/^\s*use\s+[a-zA-Z0-9_-]+\s*;?\s*/i, '');
  text = text.replace(/;+\s*$/, '').trim();
  return text;
}

/**
 * Mengeksekusi query MongoDB manual gaya mongosh/MQL secara aman terhadap instance `mongoDb`.
 */
export async function executeRawMongoQuery(mongoDb, rawQuery) {
  const cleanQuery = preprocessRawQuery(rawQuery);
  if (!cleanQuery) {
    throw new Error('Query NoSQL tidak boleh kosong.');
  }

  if (FORBIDDEN_TOKEN_RE.test(cleanQuery)) {
    throw new Error('Query mengandung perintah atau identifier yang tidak diizinkan pada Query Console.');
  }

  if (/^show\s+(collections|tables)$/i.test(cleanQuery)) {
    const cols = await mongoDb.listCollections().toArray();
    const names = cols.map((c) => c.name);
    return {
      collection: '*',
      operation: 'show collections',
      opLabel: 'show collections',
      summary: `${names.length} collection ditemukan`,
      data: names,
    };
  }

  const sandbox = Object.create(null);
  sandbox.db = createDbSandboxProxy();
  sandbox.ObjectId = function SafeObjectId(id) {
    return id !== undefined ? new ObjectId(String(id)) : new ObjectId();
  };
  sandbox.ISODate = function SafeISODate(iso) {
    return iso !== undefined ? new Date(String(iso)) : new Date();
  };

  let descriptor;
  try {
    descriptor = vm.runInNewContext(`(\n${cleanQuery}\n)`, sandbox, {
      timeout: 1000,
      codeGeneration: { strings: false, wasm: false },
    });
  } catch (err) {
    throw new Error(`Sintaks MQL tidak valid: ${err.message}`);
  }

  if (!descriptor || (descriptor.__kosmoType !== 'db_op' && descriptor.__kosmoType !== 'collection_op')) {
    throw new Error(
      'Ekspresi harus berupa perintah MongoDB yang valid, misalnya: db.property_details.find({}) atau show collections.'
    );
  }

  // Eksekusi operasi level database
  if (descriptor.__kosmoType === 'db_op') {
    if (descriptor.operation === 'getCollectionNames') {
      const cols = await mongoDb.listCollections().toArray();
      const names = cols.map((c) => c.name);
      return {
        collection: '*',
        operation: 'getCollectionNames',
        opLabel: 'db.getCollectionNames()',
        summary: `${names.length} collection ditemukan`,
        data: names,
      };
    }

    if (descriptor.operation === 'listCollections') {
      const cols = await mongoDb.listCollections().toArray();
      const data = cols.map((c) => ({ name: c.name, type: c.type }));
      return {
        collection: '*',
        operation: 'listCollections',
        opLabel: 'db.listCollections()',
        summary: `${data.length} collection ditemukan`,
        data,
      };
    }

    if (descriptor.operation === 'createCollection') {
      const opts = normalizeVmValue(descriptor.options) || {};
      await mongoDb.createCollection(descriptor.collection, opts);
      return {
        collection: descriptor.collection,
        operation: 'createCollection',
        opLabel: `db.createCollection("${descriptor.collection}")`,
        summary: `Collection "${descriptor.collection}" berhasil dibuat`,
        data: { ok: 1, collection: descriptor.collection },
      };
    }
  }

  // Eksekusi operasi level collection
  const colName = assertValidCollection(descriptor.collection);
  const col = mongoDb.collection(colName);
  const op = descriptor.operation;

  if (op === 'find') {
    const filter = normalizeVmValue(descriptor.filter) || {};
    const projection = normalizeVmValue(descriptor.projection);
    const sortSpec = normalizeVmValue(descriptor.sortSpec);

    if (descriptor.countOnly) {
      const total = await col.countDocuments(filter);
      return {
        collection: colName,
        operation: 'count',
        opLabel: `db.${colName}.find(...).count()`,
        summary: `Total dokumen cocok: ${total}`,
        data: { count: total },
      };
    }

    const findOpts = projection ? { projection } : {};
    let cursor = col.find(filter, findOpts);
    if (sortSpec && typeof sortSpec === 'object') {
      cursor = cursor.sort(sortSpec);
    }
    if (Number.isFinite(descriptor.skipCount) && descriptor.skipCount > 0) {
      cursor = cursor.skip(Math.floor(descriptor.skipCount));
    }
    const rawLimit = Number(descriptor.limitCount);
    const safeLimit =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(200, Math.floor(rawLimit)) : 100;
    cursor = cursor.limit(safeLimit);

    const docs = await cursor.toArray();
    const data = docs.map(serializeMongoDoc);
    return {
      collection: colName,
      operation: 'find',
      opLabel: `db.${colName}.find(...)`,
      summary: `${data.length} dokumen ditemukan`,
      data,
    };
  }

  if (op === 'findOne') {
    const filter = normalizeVmValue(descriptor.filter) || {};
    const projection = normalizeVmValue(descriptor.projection);
    const findOpts = projection ? { projection } : {};
    const doc = await col.findOne(filter, findOpts);
    const data = doc ? serializeMongoDoc(doc) : null;
    return {
      collection: colName,
      operation: 'findOne',
      opLabel: `db.${colName}.findOne(...)`,
      summary: data ? '1 dokumen ditemukan' : 'Dokumen tidak ditemukan (null)',
      data,
    };
  }

  if (op === 'countDocuments') {
    const filter = normalizeVmValue(descriptor.filter) || {};
    const count = await col.countDocuments(filter);
    return {
      collection: colName,
      operation: 'countDocuments',
      opLabel: `db.${colName}.countDocuments(...)`,
      summary: `Total dokumen cocok: ${count}`,
      data: { count },
    };
  }

  if (op === 'distinct') {
    const field = String(descriptor.field || '').trim();
    if (!field) throw new Error('distinct() membutuhkan nama field pada argumen pertama.');
    const filter = normalizeVmValue(descriptor.filter) || {};
    const values = await col.distinct(field, filter);
    return {
      collection: colName,
      operation: 'distinct',
      opLabel: `db.${colName}.distinct("${field}")`,
      summary: `${values.length} nilai unik ditemukan`,
      data: values.map(serializeMongoDoc),
    };
  }

  if (op === 'aggregate') {
    const pipeline = normalizeVmValue(descriptor.pipeline);
    if (!Array.isArray(pipeline)) {
      throw new Error('aggregate() membutuhkan array pipeline stages.');
    }
    const docs = await col.aggregate(pipeline).toArray();
    const data = docs.map(serializeMongoDoc);
    return {
      collection: colName,
      operation: 'aggregate',
      opLabel: `db.${colName}.aggregate([...])`,
      summary: `Pipeline mengembalikan ${data.length} dokumen`,
      data,
    };
  }

  if (op === 'insertOne') {
    const doc = normalizeVmValue(descriptor.document);
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      throw new Error('insertOne() membutuhkan 1 objek dokumen.');
    }
    const r = await col.insertOne(doc);
    const insertedId = String(r.insertedId);
    return {
      collection: colName,
      operation: 'insertOne',
      opLabel: `db.${colName}.insertOne(...)`,
      summary: `1 dokumen ditambahkan (_id=${insertedId})`,
      data: { acknowledged: r.acknowledged, insertedId },
    };
  }

  if (op === 'insertMany') {
    const docs = normalizeVmValue(descriptor.documents);
    if (!Array.isArray(docs) || docs.length === 0) {
      throw new Error('insertMany() membutuhkan array dokumen tidak kosong.');
    }
    const r = await col.insertMany(docs);
    return {
      collection: colName,
      operation: 'insertMany',
      opLabel: `db.${colName}.insertMany([...])`,
      summary: `${r.insertedCount} dokumen ditambahkan`,
      data: {
        acknowledged: r.acknowledged,
        insertedCount: r.insertedCount,
        insertedIds: Object.fromEntries(
          Object.entries(r.insertedIds || {}).map(([k, v]) => [k, String(v)])
        ),
      },
    };
  }

  if (op === 'updateOne' || op === 'updateMany') {
    const filter = normalizeVmValue(descriptor.filter) || {};
    const update = normalizeVmValue(descriptor.update);
    const options = normalizeVmValue(descriptor.options) || {};
    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      throw new Error(`${op}() membutuhkan objek update operator (mis. { $set: ... }).`);
    }
    const r =
      op === 'updateOne'
        ? await col.updateOne(filter, update, options)
        : await col.updateMany(filter, update, options);
    return {
      collection: colName,
      operation: op,
      opLabel: `db.${colName}.${op}(...)`,
      summary: `matched=${r.matchedCount}, modified=${r.modifiedCount}`,
      data: {
        acknowledged: r.acknowledged,
        matchedCount: r.matchedCount,
        modifiedCount: r.modifiedCount,
        upsertedId: r.upsertedId ? String(r.upsertedId) : null,
      },
    };
  }

  if (op === 'replaceOne') {
    const filter = normalizeVmValue(descriptor.filter) || {};
    const replacement = normalizeVmValue(descriptor.replacement);
    const options = normalizeVmValue(descriptor.options) || {};
    if (!replacement || typeof replacement !== 'object' || Array.isArray(replacement)) {
      throw new Error('replaceOne() membutuhkan objek dokumen pengganti.');
    }
    const r = await col.replaceOne(filter, replacement, options);
    return {
      collection: colName,
      operation: 'replaceOne',
      opLabel: `db.${colName}.replaceOne(...)`,
      summary: `matched=${r.matchedCount}, modified=${r.modifiedCount}`,
      data: {
        acknowledged: r.acknowledged,
        matchedCount: r.matchedCount,
        modifiedCount: r.modifiedCount,
      },
    };
  }

  if (op === 'deleteOne' || op === 'deleteMany') {
    const filter = normalizeVmValue(descriptor.filter) || {};
    const r = op === 'deleteOne' ? await col.deleteOne(filter) : await col.deleteMany(filter);
    return {
      collection: colName,
      operation: op,
      opLabel: `db.${colName}.${op}(...)`,
      summary: `${r.deletedCount} dokumen dihapus`,
      data: { acknowledged: r.acknowledged, deletedCount: r.deletedCount },
    };
  }

  if (op === 'createIndex') {
    const keys = normalizeVmValue(descriptor.keys);
    const options = normalizeVmValue(descriptor.options) || {};
    if (!keys || typeof keys !== 'object') {
      throw new Error('createIndex() membutuhkan objek kunci index.');
    }
    const indexName = await col.createIndex(keys, options);
    return {
      collection: colName,
      operation: 'createIndex',
      opLabel: `db.${colName}.createIndex(...)`,
      summary: `Index "${indexName}" siap`,
      data: { indexName },
    };
  }

  if (op === 'getIndexes') {
    const indexes = await col.indexes();
    return {
      collection: colName,
      operation: 'getIndexes',
      opLabel: `db.${colName}.getIndexes()`,
      summary: `${indexes.length} index ditemukan`,
      data: indexes,
    };
  }

  if (op === 'dropIndex') {
    const indexName = String(descriptor.indexName || '').trim();
    if (!indexName) throw new Error('dropIndex() membutuhkan nama index.');
    const r = await col.dropIndex(indexName);
    return {
      collection: colName,
      operation: 'dropIndex',
      opLabel: `db.${colName}.dropIndex("${indexName}")`,
      summary: `Index "${indexName}" dihapus`,
      data: r,
    };
  }

  if (op === 'drop') {
    const dropped = await col.drop();
    return {
      collection: colName,
      operation: 'drop',
      opLabel: `db.${colName}.drop()`,
      summary: `Collection "${colName}" dihapus`,
      data: { dropped },
    };
  }

  throw new Error(`Operasi "${op}" tidak dikenali.`);
}

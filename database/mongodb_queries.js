// ============================================================================
// KOSMO — Platform Booking Kos & Properti Sewa (Polyglot Persistence)
// Kumpulan Lengkap Query MongoDB / mongosh (Engine NoSQL Document-Oriented)
// ============================================================================

// Pilih atau buat database NoSQL
use("kosmo_nosql");


// ============================================================================
// BAGIAN 1: MEMBENTUK COLLECTION, VALIDATOR SKEMA, & INDEX
// ============================================================================

// 1.1 Membuat collection `property_details` dengan JSON Schema Validation
//     (menjamin field inti wajib ada sambil tetap membebaskan isi `house_rules`)
db.createCollection("property_details", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["sql_property_id", "facilities", "house_rules", "activity_logs"],
      properties: {
        sql_property_id: {
          bsonType: ["int", "long", "double"],
          description: "Kunci relasi logis ke properties.id pada MySQL"
        },
        facilities: {
          bsonType: "array",
          items: { bsonType: "string" }
        },
        house_rules: {
          bsonType: "object"
        },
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

// 1.2 Membuat Index: unik pada sql_property_id (1-to-1) & index array facilities
db.property_details.createIndex({ sql_property_id: 1 }, { unique: true });
db.property_details.createIndex({ facilities: 1 });


// ============================================================================
// BAGIAN 2: MENGISI DATA (INSERT)
// ============================================================================

// 2.1 Mengisi 4 dokumen awal yang tertaut ke properties.id = 1..4 di MySQL
db.property_details.insertMany([
  {
    sql_property_id: 1,
    facilities: ["AC", "WiFi 100Mbps", "Kamar Mandi Dalam", "Token Listrik", "Dapur Bersama"],
    house_rules: {
      curfew: "23:00",
      pet_allowed: false,
      guest_overnight: "Izin pengelola"
    },
    activity_logs: [
      {
        timestamp: "2026-11-25 09:30:00",
        action: "PROPERTY_SYNCED",
        actor: "System Seed",
        detail: "Dokumen atribut NoSQL ditautkan ke properties.id = 1"
      },
      {
        timestamp: "2026-11-26 14:15:00",
        action: "BOOKING_CREATED",
        actor: "Andi Pratama",
        detail: "Booking #1 (3 bulan) dibuat via ACID MySQL Transaction"
      },
      {
        timestamp: "2026-11-26 14:22:00",
        action: "PAYMENT_SETTLED",
        actor: "Andi Pratama",
        detail: "Pembayaran #1 lunas (settlement) dan booking #1 confirmed"
      }
    ]
  },
  {
    sql_property_id: 2,
    facilities: ["AC Inverter", "WiFi 150Mbps", "Smart TV", "Kamar Mandi Dalam", "Laundry Mingguan"],
    house_rules: {
      curfew: "Bebas 24 Jam (Akses Kartu)",
      pet_allowed: false,
      guest_overnight: "Maksimal 2 malam dengan lapor satpam",
      parkir_motor: true
    },
    activity_logs: [
      {
        timestamp: "2026-11-25 09:30:00",
        action: "PROPERTY_SYNCED",
        actor: "System Seed",
        detail: "Dokumen atribut NoSQL ditautkan ke properties.id = 2"
      },
      {
        timestamp: "2026-11-27 10:05:00",
        action: "BOOKING_CREATED",
        actor: "Nadia Kusuma",
        detail: "Booking #2 (2 bulan) menunggu pembayaran (pending_payment)"
      }
    ]
  },
  {
    sql_property_id: 3,
    facilities: ["Water Heater", "WiFi 75Mbps", "Balkon Pribadi", "Meja Belajar"],
    house_rules: {
      curfew: "22:30",
      pet_allowed: true,
      guest_overnight: "Dilarang menginap untuk lawan jenis"
    },
    activity_logs: [
      {
        timestamp: "2026-11-25 09:30:00",
        action: "PROPERTY_SYNCED",
        actor: "System Seed",
        detail: "Dokumen atribut NoSQL ditautkan ke properties.id = 3"
      }
    ]
  },
  {
    sql_property_id: 4,
    facilities: ["Kipas Angin / AC Opsional", "WiFi 50Mbps", "CCTV 24 Jam", "Kulkas Bersama"],
    house_rules: {
      curfew: "23:30",
      pet_allowed: false,
      guest_overnight: "Khusus keluarga inti",
      quiet_hours: "22:00 - 06:00"
    },
    activity_logs: [
      {
        timestamp: "2026-11-25 09:30:00",
        action: "PROPERTY_SYNCED",
        actor: "System Seed",
        detail: "Dokumen atribut NoSQL ditautkan ke properties.id = 4"
      }
    ]
  }
]);

// 2.2 Mengisi 1 dokumen baru untuk properti baru (mis. properties.id = 5) dengan field dinamis tambahan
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


// ============================================================================
// BAGIAN 3: MENGAMBIL DATA (FIND & AGGREGATION)
// ============================================================================

// 3.1 Mengambil seluruh dokumen urut berdasarkan sql_property_id
db.property_details.find({}).sort({ sql_property_id: 1 });

// 3.2 Mengambil satu dokumen berdasarkan tautan sql_property_id
db.property_details.findOne({ sql_property_id: 1 });

// 3.3 Mencari properti yang memiliki fasilitas mengandung kata "AC" (case-insensitive)
db.property_details.find({
  facilities: { $regex: "AC", $options: "i" }
});

// 3.4 Mencari properti yang mengizinkan hewan peliharaan (nested field query)
db.property_details.find(
  { "house_rules.pet_allowed": true },
  { sql_property_id: 1, facilities: 1, house_rules: 1, _id: 0 }
);

// 3.5 Aggregation Pipeline: meringkas jumlah fasilitas, jumlah log, dan log terbaru tiap properti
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


// ============================================================================
// BAGIAN 4: MERUBAH DATA (UPDATE — SCHEMA-LESS & LOGGING)
// ============================================================================

// 4.1 Menambahkan atribut baru secara dinamis (tanpa ALTER TABLE) + mencatat log
db.property_details.updateOne(
  { sql_property_id: 1 },
  {
    $set: {
      "house_rules.parkir_mobil": true,
      "house_rules.deposit_jaminan": 500000
    },
    $addToSet: {
      facilities: "Parkir Mobil"
    },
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

// 4.2 Mengganti seluruh daftar fasilitas dan house_rules (pola Editor Atribut NoSQL di aplikasi)
db.property_details.updateOne(
  { sql_property_id: 2 },
  {
    $set: {
      facilities: ["AC Inverter", "WiFi 150Mbps", "Smart TV", "Parkir Mobil"],
      house_rules: {
        curfew: "Bebas 24 Jam (Akses Kartu)",
        pet_allowed: false,
        guest_overnight: "Maksimal 2 malam dengan lapor satpam",
        parkir_motor: true,
        parkir_mobil: true
      }
    },
    $push: {
      activity_logs: {
        timestamp: "2026-12-03 09:15:00",
        action: "NOSQL_ATTR_UPDATED",
        actor: "Admin / Pemilik Kos",
        detail: "Pembaruan fasilitas & aturan rumah properti #2"
      }
    }
  }
);

// 4.3 Menghapus satu item dari array facilities menggunakan $pull
db.property_details.updateOne(
  { sql_property_id: 1 },
  { $pull: { facilities: "Token Listrik" } }
);

// 4.4 Menghapus satu key dinamis dari object house_rules menggunakan $unset
db.property_details.updateOne(
  { sql_property_id: 1 },
  { $unset: { "house_rules.deposit_jaminan": "" } }
);

// 4.5 Update massal (updateMany) menambahkan atribut standar ke dokumen yang belum memilikinya
db.property_details.updateMany(
  { "house_rules.smoking_area": { $exists: false } },
  { $set: { "house_rules.smoking_area": false } }
);


// ============================================================================
// BAGIAN 5: MENGHAPUS DATA (DELETE)
// ============================================================================

// 5.1 Menghapus satu dokumen properti ketika baris master MySQL properties.id = 5 dihapus
db.property_details.deleteOne({ sql_property_id: 5 });

// 5.2 Menghapus log aktivitas tertentu dari array activity_logs
db.property_details.updateOne(
  { sql_property_id: 1 },
  { $pull: { activity_logs: { action: "NOSQL_ATTR_UPDATED" } } }
);

// 5.3 Menghapus seluruh dokumen dalam collection (dipakai saat Reset Demo)
db.property_details.deleteMany({});

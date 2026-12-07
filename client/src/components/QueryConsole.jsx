import React, { useMemo, useState } from 'react';
import {
  Play,
  RotateCcw,
  Copy,
  Check,
  Database,
  Braces,
  Table2,
  Clock,
  AlertCircle,
  History,
  Code2,
  SlidersHorizontal,
} from 'lucide-react';
import { executeNoSqlQuery, executeSqlQuery } from '../lib/api';

const SQL_PRESETS = [
  {
    label: 'SELECT JOIN',
    sql: `SELECT p.id, p.title, p.city, p.monthly_price, p.available_rooms, u.name AS owner_name
FROM properties p
INNER JOIN users u ON u.id = p.owner_id
ORDER BY p.id ASC;`,
  },
  {
    label: 'Filter Kota',
    sql: `SELECT id, title, city, monthly_price, available_rooms, status
FROM properties
WHERE city = 'Yogyakarta' AND monthly_price <= 2000000;`,
  },
  {
    label: 'INSERT Kos',
    sql: `INSERT INTO properties (owner_id, title, city, monthly_price, available_rooms, status)
VALUES (1, 'Kos Console Uji', 'Semarang', 1600000, 3, 'active');`,
  },
  {
    label: 'UPDATE Harga',
    sql: `UPDATE properties
SET monthly_price = 1900000
WHERE id = 1;`,
  },
  {
    label: 'DELETE Kos',
    sql: `DELETE FROM properties
WHERE title = 'Kos Console Uji';`,
  },
  {
    label: 'SHOW TABLES',
    sql: `SHOW TABLES;`,
  },
];

const NOSQL_RAW_PRESETS = [
  {
    label: 'find Semua',
    query: `db.property_details.find({}).sort({ sql_property_id: 1 });`,
  },
  {
    label: 'find Regex AC',
    query: `db.property_details.find({ facilities: /AC/i }).sort({ sql_property_id: 1 });`,
  },
  {
    label: 'find Pet Allowed',
    query: `db.property_details.find(
  { "house_rules.pet_allowed": true },
  { _id: 0, sql_property_id: 1, facilities: 1, house_rules: 1 }
);`,
  },
  {
    label: 'aggregate',
    query: `db.property_details.aggregate([
  {
    $project: {
      _id: 0,
      sql_property_id: 1,
      total_facilities: { $size: "$facilities" },
      total_logs: { $size: "$activity_logs" }
    }
  },
  { $sort: { sql_property_id: 1 } }
]);`,
  },
  {
    label: 'insertOne',
    query: `db.property_details.insertOne({
  sql_property_id: 99,
  facilities: ["AC", "WiFi 100Mbps", "Parkir Luas"],
  house_rules: {
    curfew: "23:00",
    pet_allowed: false
  },
  activity_logs: [
    {
      timestamp: "2026-12-07 21:30:00",
      action: "CONSOLE_INSERT",
      actor: "Query Console",
      detail: "Dokumen uji dibuat secara manual via MQL Console"
    }
  ]
});`,
  },
  {
    label: 'updateOne',
    query: `db.property_details.updateOne(
  { sql_property_id: 1 },
  {
    $set: { "house_rules.parkir_mobil": true },
    $push: {
      activity_logs: {
        timestamp: "2026-12-07 21:30:00",
        action: "CONSOLE_UPDATE",
        actor: "Query Console",
        detail: "Menambahkan parkir_mobil via MQL Console"
      }
    }
  }
);`,
  },
  {
    label: 'deleteOne',
    query: `db.property_details.deleteOne({ sql_property_id: 99 });`,
  },
  {
    label: 'getIndexes',
    query: `db.property_details.getIndexes();`,
  },
  {
    label: 'show collections',
    query: `show collections`,
  },
];

const NOSQL_FORM_PRESETS = [
  {
    label: 'find Semua',
    collection: 'property_details',
    operation: 'find',
    primaryJson: '{}',
    updateJson: '{}',
    sortJson: '{ "sql_property_id": 1 }',
    limit: 20,
  },
  {
    label: 'find AC',
    collection: 'property_details',
    operation: 'find',
    primaryJson: '{\n  "facilities": { "$regex": "AC", "$options": "i" }\n}',
    updateJson: '{}',
    sortJson: '{ "sql_property_id": 1 }',
    limit: 20,
  },
  {
    label: 'find Pet Allowed',
    collection: 'property_details',
    operation: 'find',
    primaryJson: '{\n  "house_rules.pet_allowed": true\n}',
    updateJson: '{}',
    sortJson: '{ "sql_property_id": 1 }',
    limit: 20,
  },
  {
    label: 'aggregate Ringkasan',
    collection: 'property_details',
    operation: 'aggregate',
    primaryJson: `[
  {
    "$project": {
      "_id": 0,
      "sql_property_id": 1,
      "total_facilities": { "$size": "$facilities" },
      "total_logs": { "$size": "$activity_logs" }
    }
  },
  { "$sort": { "sql_property_id": 1 } }
]`,
    updateJson: '{}',
    sortJson: '{}',
    limit: 20,
  },
  {
    label: 'insertOne',
    collection: 'property_details',
    operation: 'insertOne',
    primaryJson: `{
  "sql_property_id": 99,
  "facilities": ["AC", "WiFi 100Mbps", "Parkir Luas"],
  "house_rules": {
    "curfew": "23:00",
    "pet_allowed": false
  },
  "activity_logs": [
    {
      "timestamp": "2026-12-07 21:30:00",
      "action": "CONSOLE_INSERT",
      "actor": "Query Console",
      "detail": "Dokumen uji dibuat dari NoSQL Form"
    }
  ]
}`,
    updateJson: '{}',
    sortJson: '{}',
    limit: 20,
  },
  {
    label: 'updateOne ($set & $push)',
    collection: 'property_details',
    operation: 'updateOne',
    primaryJson: '{\n  "sql_property_id": 1\n}',
    updateJson: `{
  "$set": {
    "house_rules.parkir_mobil": true
  },
  "$push": {
    "activity_logs": {
      "timestamp": "2026-12-07 21:30:00",
      "action": "CONSOLE_UPDATE",
      "actor": "Query Console",
      "detail": "Menambahkan parkir_mobil lewat Query Console"
    }
  }
}`,
    sortJson: '{}',
    limit: 20,
  },
  {
    label: 'deleteOne',
    collection: 'property_details',
    operation: 'deleteOne',
    primaryJson: '{\n  "sql_property_id": 99\n}',
    updateJson: '{}',
    sortJson: '{}',
    limit: 20,
  },
];

const NOSQL_OPERATIONS = [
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

function getPrimaryFieldLabel(operation) {
  if (operation === 'aggregate') return 'Pipeline (JSON Array)';
  if (operation === 'insertOne') return 'Document (JSON Object)';
  if (operation === 'insertMany') return 'Documents (JSON Array)';
  return 'Filter / Query (JSON Object)';
}

export default function QueryConsole({ onQueryExecuted }) {
  const [engine, setEngine] = useState('sql'); // 'sql' | 'nosql'
  const [nosqlInputMode, setNosqlInputMode] = useState('raw'); // 'raw' | 'form'

  // SQL state
  const [sqlText, setSqlText] = useState(SQL_PRESETS[0].sql);
  const [sqlViewMode, setSqlViewMode] = useState('table'); // 'table' | 'json'

  // NoSQL Manual (MQL/Shell) state
  const [nosqlRawText, setNosqlRawText] = useState(NOSQL_RAW_PRESETS[0].query);

  // NoSQL Structured Form state
  const [collection, setCollection] = useState('property_details');
  const [operation, setOperation] = useState('find');
  const [primaryJson, setPrimaryJson] = useState(NOSQL_FORM_PRESETS[0].primaryJson);
  const [updateJson, setUpdateJson] = useState(NOSQL_FORM_PRESETS[5].updateJson);
  const [sortJson, setSortJson] = useState('{ "sql_property_id": 1 }');
  const [limitVal, setLimitVal] = useState(20);

  // Execution state
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);

  const mqlPreview = useMemo(() => {
    if (operation === 'listCollections') return 'db.getCollectionNames()';
    const compactPrimary = primaryJson.replace(/\s+/g, ' ').trim();
    const shortPrimary = compactPrimary.length > 70 ? `${compactPrimary.slice(0, 70)}...` : compactPrimary;
    if (operation === 'updateOne' || operation === 'updateMany') {
      return `db.${collection}.${operation}(${shortPrimary || '{}'}, { ... })`;
    }
    if (operation === 'find') {
      return `db.${collection}.find(${shortPrimary || '{}'}).limit(${limitVal})`;
    }
    return `db.${collection}.${operation}(${shortPrimary || '{}'})`;
  }, [collection, operation, primaryJson, limitVal]);

  const pushHistory = (item) => {
    setHistory((prev) => [item, ...prev].slice(0, 6));
  };

  const runSql = async () => {
    if (!sqlText.trim()) {
      setErrorMsg('Query SQL tidak boleh kosong.');
      return;
    }
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const res = await executeSqlQuery(sqlText);
      setResult(res);
      pushHistory({
        id: `${Date.now()}`,
        kind: 'sql',
        label: sqlText.replace(/\s+/g, ' ').trim().slice(0, 80),
        durationMs: res.durationMs,
        sqlText,
      });
      if (res.state && onQueryExecuted) {
        onQueryExecuted(res.state);
      }
    } catch (err) {
      setErrorMsg(err.message);
      setResult(null);
    } finally {
      setIsRunning(false);
    }
  };

  const runNoSqlRaw = async () => {
    if (!nosqlRawText.trim()) {
      setErrorMsg('Query NoSQL manual tidak boleh kosong.');
      return;
    }
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const res = await executeNoSqlQuery({
        mode: 'raw',
        query: nosqlRawText,
      });
      setResult(res);
      pushHistory({
        id: `${Date.now()}`,
        kind: 'nosql-raw',
        label: nosqlRawText.replace(/\s+/g, ' ').trim().slice(0, 80),
        durationMs: res.durationMs,
        nosqlRawText,
      });
      if (res.state && onQueryExecuted) {
        onQueryExecuted(res.state);
      }
    } catch (err) {
      setErrorMsg(err.message);
      setResult(null);
    } finally {
      setIsRunning(false);
    }
  };

  const runNoSqlForm = async () => {
    setErrorMsg(null);
    let parsedPrimary = {};
    let parsedUpdate = {};
    let parsedSort = undefined;

    try {
      if (operation !== 'listCollections') {
        parsedPrimary = JSON.parse(
          primaryJson.trim() || (operation === 'aggregate' || operation === 'insertMany' ? '[]' : '{}')
        );
      }
    } catch (e) {
      setErrorMsg(`JSON tidak valid pada ${getPrimaryFieldLabel(operation)}: ${e.message}`);
      return;
    }

    if (operation === 'updateOne' || operation === 'updateMany') {
      try {
        parsedUpdate = JSON.parse(updateJson.trim() || '{}');
      } catch (e) {
        setErrorMsg(`JSON tidak valid pada Update Operator: ${e.message}`);
        return;
      }
    }

    if (operation === 'find' && sortJson.trim()) {
      try {
        parsedSort = JSON.parse(sortJson.trim());
      } catch (e) {
        setErrorMsg(`JSON tidak valid pada Sort: ${e.message}`);
        return;
      }
    }

    const payload = {
      mode: 'form',
      collection: collection.trim() || 'property_details',
      operation,
      options: {
        ...(parsedSort ? { sort: parsedSort } : {}),
        ...(operation === 'find' ? { limit: Number(limitVal) || 20 } : {}),
      },
    };

    if (operation === 'aggregate') payload.pipeline = parsedPrimary;
    else if (operation === 'insertOne') payload.document = parsedPrimary;
    else if (operation === 'insertMany') payload.documents = parsedPrimary;
    else if (operation === 'updateOne' || operation === 'updateMany') {
      payload.filter = parsedPrimary;
      payload.update = parsedUpdate;
    } else if (operation !== 'listCollections') {
      payload.filter = parsedPrimary;
    }

    setIsRunning(true);
    try {
      const res = await executeNoSqlQuery(payload);
      setResult(res);
      pushHistory({
        id: `${Date.now()}`,
        kind: 'nosql-form',
        label: `${payload.collection}.${operation}`,
        durationMs: res.durationMs,
        nosqlState: {
          collection: payload.collection,
          operation,
          primaryJson,
          updateJson,
          sortJson,
          limitVal,
        },
      });
      if (res.state && onQueryExecuted) {
        onQueryExecuted(res.state);
      }
    } catch (err) {
      setErrorMsg(err.message);
      setResult(null);
    } finally {
      setIsRunning(false);
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (engine === 'sql') runSql();
      else if (nosqlInputMode === 'raw') runNoSqlRaw();
      else runNoSqlForm();
    }
  };

  const handleCopyJson = async () => {
    if (!result) return;
    const text = JSON.stringify(result.rows ?? result.data ?? result, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const loadNoSqlFormPreset = (preset) => {
    setCollection(preset.collection);
    setOperation(preset.operation);
    setPrimaryJson(preset.primaryJson);
    setUpdateJson(preset.updateJson);
    setSortJson(preset.sortJson);
    setLimitVal(preset.limit);
    setErrorMsg(null);
  };

  return (
    <div className="space-y-4">
      {/* Top Engine & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setEngine('sql');
                setErrorMsg(null);
                setResult(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                engine === 'sql'
                  ? 'bg-white text-sky-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              <span>MySQL (SQL)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEngine('nosql');
                setErrorMsg(null);
                setResult(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                engine === 'nosql'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Braces className="h-3.5 w-3.5" />
              <span>MongoDB (NoSQL)</span>
            </button>
          </div>

          {engine === 'nosql' && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setNosqlInputMode('raw');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  nosqlInputMode === 'raw'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span>Manual (MQL / Shell)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNosqlInputMode('form');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  nosqlInputMode === 'form'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>Form Terstruktur</span>
              </button>
            </div>
          )}
        </div>

        <span className="text-[11px] text-slate-400">
          Shortcut:{' '}
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
            Ctrl
          </kbd>{' '}
          +{' '}
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
            Enter
          </kbd>
        </span>
      </div>

      {/* SQL Mode */}
      {engine === 'sql' ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-500">Preset:</span>
            {SQL_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setSqlText(p.sql);
                  setErrorMsg(null);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
              >
                {p.label}
              </button>
            ))}
          </div>

          <textarea
            value={sqlText}
            onChange={(e) => setSqlText(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={7}
            spellCheck={false}
            placeholder="Tulis query SQL MySQL secara manual di sini..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setSqlText('');
                setErrorMsg(null);
                setResult(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Bersihkan</span>
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={runSql}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isRunning ? 'Menjalankan...' : 'Jalankan SQL'}</span>
            </button>
          </div>
        </div>
      ) : nosqlInputMode === 'raw' ? (
        /* NoSQL Mode 1: Fully Manual MQL / Shell Input */
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-500">Preset:</span>
            {NOSQL_RAW_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setNosqlRawText(p.query);
                  setErrorMsg(null);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              >
                {p.label}
              </button>
            ))}
          </div>

          <textarea
            value={nosqlRawText}
            onChange={(e) => setNosqlRawText(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={8}
            spellCheck={false}
            placeholder="Tulis perintah MongoDB manual, mis: db.property_details.find({ facilities: /AC/i }).sort({ sql_property_id: 1 })"
            className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-emerald-100 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Mendukung <code className="rounded bg-slate-100 px-1 font-mono">db.&lt;collection&gt;.find/findOne/aggregate/insertOne/updateOne/deleteOne/createIndex/getIndexes</code>, <code className="rounded bg-slate-100 px-1 font-mono">/regex/i</code>, <code className="rounded bg-slate-100 px-1 font-mono">ObjectId()</code>, dan <code className="rounded bg-slate-100 px-1 font-mono">show collections</code>.
            </span>

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setNosqlRawText('');
                  setErrorMsg(null);
                  setResult(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Bersihkan</span>
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={runNoSqlRaw}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{isRunning ? 'Menjalankan...' : 'Jalankan NoSQL'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* NoSQL Mode 2: Structured Form */
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-500">Preset:</span>
            {NOSQL_FORM_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => loadNoSqlFormPreset(p)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Collection</label>
              <input
                type="text"
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
                disabled={operation === 'listCollections'}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500 disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Operation</label>
              <select
                value={operation}
                onChange={(e) => setOperation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500"
              >
                {NOSQL_OPERATIONS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </div>

            {operation === 'find' && (
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-slate-500">Limit</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={limitVal}
                  onChange={(e) => setLimitVal(Math.max(1, Math.min(200, Number(e.target.value) || 20)))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          <div className="truncate rounded-lg bg-slate-100 px-3 py-1.5 font-mono text-[11px] text-slate-600">
            {mqlPreview}
          </div>

          {operation !== 'listCollections' && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className={operation === 'updateOne' || operation === 'updateMany' ? '' : 'lg:col-span-2'}>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  {getPrimaryFieldLabel(operation)}
                </label>
                <textarea
                  value={primaryJson}
                  onChange={(e) => setPrimaryJson(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={6}
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-100 outline-none focus:border-emerald-500"
                />
              </div>

              {(operation === 'updateOne' || operation === 'updateMany') && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">
                    Update Operator ($set, $push, $pull, $unset)
                  </label>
                  <textarea
                    value={updateJson}
                    onChange={(e) => setUpdateJson(e.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={6}
                    spellCheck={false}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-amber-100 outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              {operation === 'find' && (
                <div className="lg:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">
                    Sort (opsional, JSON Object)
                  </label>
                  <input
                    type="text"
                    value={sortJson}
                    onChange={(e) => setSortJson(e.target.value)}
                    onKeyDown={handleKeyDown}
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setPrimaryJson('{}');
                setUpdateJson('{}');
                setErrorMsg(null);
                setResult(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={runNoSqlForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isRunning ? 'Menjalankan...' : 'Jalankan NoSQL'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Error Box */}
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1 font-mono">{errorMsg}</div>
        </div>
      )}

      {/* Result Panel */}
      {result && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  result.engine === 'MySQL'
                    ? 'bg-sky-100 text-sky-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {result.engine}
              </span>
              <span className="font-medium text-slate-700">
                {result.engine === 'MySQL'
                  ? result.kind === 'rows'
                    ? `${result.rowCount} baris ditemukan`
                    : `affectedRows: ${result.affectedRows}, insertId: ${result.insertId}`
                  : result.summary}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                <Clock className="h-3 w-3" />
                {result.durationMs}ms
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {result.engine === 'MySQL' && result.kind === 'rows' && (
                <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => setSqlViewMode('table')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                      sqlViewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <Table2 className="h-3 w-3" />
                    <span>Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSqlViewMode('json')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                      sqlViewMode === 'json' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <Braces className="h-3 w-3" />
                    <span>JSON</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Disalin' : 'Salin JSON'}</span>
              </button>
            </div>
          </div>

          {result.engine === 'MySQL' && result.kind === 'rows' && sqlViewMode === 'table' ? (
            <div className="light-scroll max-h-96 overflow-auto">
              {result.rows.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">Query berhasil, 0 baris dikembalikan.</div>
              ) : (
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      {result.columns.map((col) => (
                        <th key={col} className="whitespace-nowrap px-3 py-2 font-semibold">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70">
                        {result.columns.map((col) => (
                          <td key={col} className="whitespace-nowrap px-3 py-2 text-slate-800">
                            {row[col] === null ? (
                              <span className="italic text-slate-400">NULL</span>
                            ) : typeof row[col] === 'object' ? (
                              JSON.stringify(row[col])
                            ) : (
                              String(row[col])
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <pre className="dark-scroll max-h-96 overflow-auto bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-200">
              {JSON.stringify(
                result.engine === 'MySQL'
                  ? result.kind === 'rows'
                    ? result.rows
                    : {
                        affectedRows: result.affectedRows,
                        insertId: result.insertId,
                        changedRows: result.changedRows,
                        info: result.info,
                      }
                  : result.data,
                null,
                2
              )}
            </pre>
          )}
        </div>
      )}

      {/* Recent Query History */}
      {history.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <History className="h-3.5 w-3.5" />
            <span>Riwayat Query Console</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  if (item.kind === 'sql') {
                    setEngine('sql');
                    setSqlText(item.sqlText);
                  } else if (item.kind === 'nosql-raw') {
                    setEngine('nosql');
                    setNosqlInputMode('raw');
                    setNosqlRawText(item.nosqlRawText);
                  } else {
                    setEngine('nosql');
                    setNosqlInputMode('form');
                    setCollection(item.nosqlState.collection);
                    setOperation(item.nosqlState.operation);
                    setPrimaryJson(item.nosqlState.primaryJson);
                    setUpdateJson(item.nosqlState.updateJson);
                    setSortJson(item.nosqlState.sortJson);
                    setLimitVal(item.nosqlState.limitVal);
                  }
                }}
                className="inline-flex max-w-xs items-center gap-1.5 truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700 hover:border-slate-300 hover:bg-slate-100"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    item.kind === 'sql' ? 'bg-sky-500' : 'bg-emerald-500'
                  }`}
                />
                <span className="truncate">{item.label}</span>
                <span className="text-[10px] text-slate-400">{item.durationMs}ms</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

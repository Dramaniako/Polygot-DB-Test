import React, { useMemo, useState } from 'react';
import {
  Database,
  Braces,
  Play,
  Trash2,
  Copy,
  Check,
  AlertCircle,
  Clock,
  Table2,
  Code2,
  History,
} from 'lucide-react';
import { executeNoSqlQuery, executeSqlQuery } from '../lib/api';

const SQL_PRESETS = [
  {
    label: 'SELECT JOIN',
    sql: `SELECT p.id, p.title, p.city, p.monthly_price, p.available_rooms, u.name AS owner_name
FROM properties p
JOIN users u ON u.id = p.owner_id
ORDER BY p.id ASC;`,
  },
  {
    label: 'Filter Kota',
    sql: `SELECT id, title, city, monthly_price, available_rooms
FROM properties
WHERE city = 'Yogyakarta' AND monthly_price <= 2000000;`,
  },
  {
    label: 'INSERT Kos',
    sql: `INSERT INTO properties (owner_id, title, city, monthly_price, available_rooms, status)
VALUES (1, 'Kos Baru Console', 'Semarang', 1600000, 3, 'active');`,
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
WHERE title = 'Kos Baru Console';`,
  },
  {
    label: 'SHOW TABLES',
    sql: `SHOW TABLES;`,
  },
];

const NOSQL_PRESETS = [
  {
    label: 'find Semua',
    collection: 'property_details',
    operation: 'find',
    primaryJson: '{\n  \n}',
    updateJson: '{\n  "$set": {}\n}',
    sortJson: '{\n  "sql_property_id": 1\n}',
    limit: '20',
  },
  {
    label: 'find AC',
    collection: 'property_details',
    operation: 'find',
    primaryJson: '{\n  "facilities": { "$regex": "AC", "$options": "i" }\n}',
    updateJson: '{\n  "$set": {}\n}',
    sortJson: '{\n  "sql_property_id": 1\n}',
    limit: '20',
  },
  {
    label: 'find Pet Allowed',
    collection: 'property_details',
    operation: 'find',
    primaryJson: '{\n  "house_rules.pet_allowed": true\n}',
    updateJson: '{\n  "$set": {}\n}',
    sortJson: '{\n  "sql_property_id": 1\n}',
    limit: '20',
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
      "jumlah_fasilitas": { "$size": "$facilities" },
      "jumlah_log": { "$size": "$activity_logs" },
      "house_rules": 1
    }
  },
  { "$sort": { "sql_property_id": 1 } }
]`,
    updateJson: '{\n  "$set": {}\n}',
    sortJson: '{}',
    limit: '20',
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
      "timestamp": "2026-12-07 21:00:00",
      "action": "CONSOLE_INSERT",
      "actor": "Query Console",
      "detail": "Dokumen uji dibuat langsung dari Query Console"
    }
  ]
}`,
    updateJson: '{\n  "$set": {}\n}',
    sortJson: '{}',
    limit: '20',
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
      "timestamp": "2026-12-07 21:05:00",
      "action": "CONSOLE_UPDATE",
      "actor": "Query Console",
      "detail": "Menambahkan parkir_mobil via Query Console"
    }
  }
}`,
    sortJson: '{}',
    limit: '20',
  },
  {
    label: 'deleteOne',
    collection: 'property_details',
    operation: 'deleteOne',
    primaryJson: '{\n  "sql_property_id": 99\n}',
    updateJson: '{\n  "$set": {}\n}',
    sortJson: '{}',
    limit: '20',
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

function getPrimaryJsonLabel(operation) {
  switch (operation) {
    case 'aggregate':
      return 'Pipeline (JSON Array)';
    case 'insertOne':
      return 'Document (JSON Object)';
    case 'insertMany':
      return 'Documents (JSON Array)';
    case 'listCollections':
      return 'Tidak memerlukan input JSON';
    default:
      return 'Filter (JSON Object)';
  }
}

export default function QueryConsole({ onQueryExecuted }) {
  const [engine, setEngine] = useState('sql'); // 'sql' | 'nosql'
  const [isRunning, setIsRunning] = useState(false);

  // SQL state
  const [sqlText, setSqlText] = useState(SQL_PRESETS[0].sql);
  const [sqlViewMode, setSqlViewMode] = useState('table'); // 'table' | 'json'

  // NoSQL state
  const [collection, setCollection] = useState('property_details');
  const [operation, setOperation] = useState('find');
  const [primaryJson, setPrimaryJson] = useState('{\n  \n}');
  const [updateJson, setUpdateJson] = useState('{\n  "$set": {}\n}');
  const [sortJson, setSortJson] = useState('{\n  "sql_property_id": 1\n}');
  const [limitVal, setLimitVal] = useState('20');

  // Result & history state
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);

  const pushLocalHistory = (entry) => {
    setHistory((prev) => [entry, ...prev].slice(0, 6));
  };

  const mqlPreview = useMemo(() => {
    const compactPrimary = primaryJson.replace(/\s+/g, ' ').trim() || '{}';
    const compactUpdate = updateJson.replace(/\s+/g, ' ').trim() || '{}';
    if (operation === 'listCollections') return 'db.listCollections()';
    if (operation === 'updateOne' || operation === 'updateMany') {
      return `db.${collection}.${operation}(${compactPrimary}, ${compactUpdate})`;
    }
    if (operation === 'find') {
      const compactSort = sortJson.replace(/\s+/g, ' ').trim();
      return `db.${collection}.find(${compactPrimary})${compactSort && compactSort !== '{}' ? `.sort(${compactSort})` : ''}.limit(${limitVal || 100})`;
    }
    return `db.${collection}.${operation}(${compactPrimary})`;
  }, [collection, operation, primaryJson, updateJson, sortJson, limitVal]);

  const handleRunSql = async () => {
    if (!sqlText.trim() || isRunning) return;
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const res = await executeSqlQuery(sqlText);
      setResult(res);
      pushLocalHistory({
        id: Date.now(),
        engine: 'sql',
        label: res.sql.replace(/\s+/g, ' ').slice(0, 64),
        durationMs: res.durationMs,
        sql: sqlText,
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

  const handleRunNoSql = async () => {
    if (isRunning) return;
    setErrorMsg(null);

    let parsedPrimary;
    let parsedUpdate;
    let parsedSort;

    try {
      if (operation !== 'listCollections') {
        parsedPrimary = JSON.parse(primaryJson.trim() || (operation === 'aggregate' || operation === 'insertMany' ? '[]' : '{}'));
      }
    } catch (e) {
      setErrorMsg(`JSON ${getPrimaryJsonLabel(operation)} tidak valid: ${e.message}`);
      return;
    }

    if (operation === 'updateOne' || operation === 'updateMany') {
      try {
        parsedUpdate = JSON.parse(updateJson.trim() || '{}');
      } catch (e) {
        setErrorMsg(`JSON Update tidak valid: ${e.message}`);
        return;
      }
    }

    if (operation === 'find') {
      try {
        parsedSort = JSON.parse(sortJson.trim() || '{}');
      } catch (e) {
        setErrorMsg(`JSON Sort tidak valid: ${e.message}`);
        return;
      }
    }

    const payload = {
      collection: collection.trim() || 'property_details',
      operation,
      options: {},
    };

    if (operation === 'aggregate') {
      payload.pipeline = parsedPrimary;
    } else if (operation === 'insertOne') {
      payload.document = parsedPrimary;
    } else if (operation === 'insertMany') {
      payload.documents = parsedPrimary;
    } else if (operation !== 'listCollections') {
      payload.filter = parsedPrimary;
    }

    if (operation === 'updateOne' || operation === 'updateMany') {
      payload.update = parsedUpdate;
    }

    if (operation === 'find') {
      if (parsedSort && Object.keys(parsedSort).length > 0) {
        payload.options.sort = parsedSort;
      }
      payload.options.limit = Number(limitVal) || 100;
    }

    setIsRunning(true);
    try {
      const res = await executeNoSqlQuery(payload);
      setResult(res);
      pushLocalHistory({
        id: Date.now(),
        engine: 'nosql',
        label: `${payload.collection}.${operation} • ${res.summary}`,
        durationMs: res.durationMs,
        snapshot: {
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
      if (engine === 'sql') handleRunSql();
      else handleRunNoSql();
    }
  };

  const handleCopyJson = async () => {
    if (!result) return;
    const raw =
      result.engine === 'MySQL'
        ? JSON.stringify(result.kind === 'rows' ? result.rows : result, null, 2)
        : JSON.stringify(result.data, null, 2);
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleApplyPresetNoSql = (preset) => {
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
      {/* Header & Engine Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Query Console Langsung (SQL &amp; NoSQL)
          </h2>
          <p className="text-xs text-slate-500">
            Jalankan perintah MySQL atau operasi MongoDB secara langsung. Tekan{' '}
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px]">
              Ctrl+Enter
            </kbd>{' '}
            untuk eksekusi.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setEngine('sql');
              setErrorMsg(null);
              setResult(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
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
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              engine === 'nosql'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Braces className="h-3.5 w-3.5" />
            <span>MongoDB (NoSQL)</span>
          </button>
        </div>
      </div>

      {/* Editor Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        {engine === 'sql' ? (
          <div className="space-y-3">
            {/* Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold text-slate-400">Contoh Query:</span>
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
              rows={6}
              spellCheck={false}
              placeholder="Tulis query MySQL di sini (mis. SELECT * FROM properties;)"
              className="dark-scroll w-full rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setSqlText('');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Bersihkan</span>
              </button>

              <button
                type="button"
                disabled={isRunning || !sqlText.trim()}
                onClick={handleRunSql}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{isRunning ? 'Menjalankan...' : 'Jalankan SQL'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* NoSQL Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold text-slate-400">Contoh Query:</span>
              {NOSQL_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handleApplyPresetNoSql(p)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Collection + Operation Bar */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Collection
                </label>
                <input
                  type="text"
                  value={collection}
                  disabled={operation === 'listCollections'}
                  onChange={(e) => setCollection(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500 disabled:bg-slate-100"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Operation
                </label>
                <select
                  value={operation}
                  onChange={(e) => setOperation(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500"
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
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Limit
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={limitVal}
                    onChange={(e) => setLimitVal(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>

            {/* MQL Preview */}
            <div className="truncate rounded-lg bg-slate-100 px-3 py-1.5 font-mono text-[11px] text-slate-600">
              {mqlPreview}
            </div>

            {operation !== 'listCollections' && (
              <div
                className={`grid grid-cols-1 gap-3 ${
                  operation === 'updateOne' || operation === 'updateMany' || operation === 'find'
                    ? 'lg:grid-cols-2'
                    : ''
                }`}
              >
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {getPrimaryJsonLabel(operation)}
                  </label>
                  <textarea
                    value={primaryJson}
                    onChange={(e) => setPrimaryJson(e.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={6}
                    spellCheck={false}
                    className="dark-scroll w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-100 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                {(operation === 'updateOne' || operation === 'updateMany') && (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Update Operators ($set, $push, $pull, $unset)
                    </label>
                    <textarea
                      value={updateJson}
                      onChange={(e) => setUpdateJson(e.target.value)}
                      onKeyDown={handleKeyDown}
                      rows={6}
                      spellCheck={false}
                      className="dark-scroll w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-amber-100 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                )}

                {operation === 'find' && (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Sort (JSON Object, opsional)
                    </label>
                    <textarea
                      value={sortJson}
                      onChange={(e) => setSortJson(e.target.value)}
                      onKeyDown={handleKeyDown}
                      rows={6}
                      spellCheck={false}
                      className="dark-scroll w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={isRunning}
                onClick={handleRunNoSql}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{isRunning ? 'Menjalankan...' : 'Jalankan MongoDB'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Error Display */}
      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1">
            <div className="font-bold">Eksekusi Gagal</div>
            <div className="mt-0.5 break-words font-mono text-[11px]">{errorMsg}</div>
          </div>
        </div>
      )}

      {/* Result Display */}
      {result && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                  result.engine === 'MySQL'
                    ? 'bg-sky-100 text-sky-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {result.engine}
              </span>
              <span className="font-semibold text-slate-800">
                {result.engine === 'MySQL'
                  ? result.kind === 'rows'
                    ? `${result.rowCount} baris ditemukan`
                    : `affectedRows: ${result.affectedRows}${
                        result.insertId ? ` • insertId: ${result.insertId}` : ''
                      }`
                  : result.summary}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                <Clock className="h-3 w-3" />
                {result.durationMs}ms
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {result.engine === 'MySQL' && result.kind === 'rows' && (
                <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSqlViewMode('table')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                      sqlViewMode === 'table' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <Table2 className="h-3 w-3" />
                    <span>Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSqlViewMode('json')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                      sqlViewMode === 'json' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <Code2 className="h-3 w-3" />
                    <span>JSON</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Disalin' : 'Salin JSON'}</span>
              </button>
            </div>
          </div>

          {result.engine === 'MySQL' && result.kind === 'rows' && sqlViewMode === 'table' ? (
            <div className="light-scroll overflow-x-auto">
              {result.rows.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">(0 baris)</div>
              ) : (
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      {result.columns.map((col) => (
                        <th key={col} className="whitespace-nowrap px-3.5 py-2 font-semibold">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80">
                        {result.columns.map((col) => {
                          const val = row[col];
                          return (
                            <td key={col} className="whitespace-nowrap px-3.5 py-2 text-slate-700">
                              {val === null || val === undefined ? (
                                <span className="italic text-slate-400">NULL</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <pre className="dark-scroll max-h-96 overflow-auto bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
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

      {/* Local Query History */}
      {history.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <History className="h-3.5 w-3.5" />
            <span>Riwayat Query Console</span>
          </div>
          <div className="space-y-1">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.engine === 'sql') {
                    setEngine('sql');
                    setSqlText(item.sql);
                  } else {
                    setEngine('nosql');
                    setCollection(item.snapshot.collection);
                    setOperation(item.snapshot.operation);
                    setPrimaryJson(item.snapshot.primaryJson);
                    setUpdateJson(item.snapshot.updateJson);
                    setSortJson(item.snapshot.sortJson);
                    setLimitVal(item.snapshot.limitVal);
                  }
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-[11px] text-slate-600 transition hover:bg-slate-50"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      item.engine === 'sql'
                        ? 'bg-sky-50 text-sky-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {item.engine.toUpperCase()}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="shrink-0 text-[10px] text-slate-400">{item.durationMs}ms</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

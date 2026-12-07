import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Save, Wand2 } from 'lucide-react';

function parseTypedValue(type, rawVal) {
  if (type === 'boolean') return rawVal === true || rawVal === 'true';
  if (type === 'number') {
    const n = Number(rawVal);
    return Number.isNaN(n) ? 0 : n;
  }
  return String(rawVal ?? '');
}

export default function NoSqlEditor({
  properties,
  selectedPropertyId,
  onSelectProperty,
  isBusy,
  onSave,
}) {
  const currentProp =
    properties.find((p) => p.id === selectedPropertyId) || properties[0] || null;

  const [facilities, setFacilities] = useState([]);
  const [houseRules, setHouseRules] = useState({});
  const [newFacility, setNewFacility] = useState('');

  const [newKey, setNewKey] = useState('');
  const [newType, setNewType] = useState('boolean');
  const [newVal, setNewVal] = useState('true');

  useEffect(() => {
    if (currentProp) {
      setFacilities([...(currentProp.facilities || [])]);
      setHouseRules({ ...(currentProp.house_rules || {}) });
    }
  }, [currentProp]);

  if (!currentProp) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
        Tidak ada properti tersedia untuk diedit.
      </div>
    );
  }

  const handleAddFacility = () => {
    const trimmed = newFacility.trim();
    if (!trimmed) return;
    if (!facilities.includes(trimmed)) {
      setFacilities([...facilities, trimmed]);
    }
    setNewFacility('');
  };

  const handleRemoveFacility = (idx) => {
    setFacilities(facilities.filter((_, i) => i !== idx));
  };

  const handleRuleChange = (key, value) => {
    setHouseRules((prev) => ({ ...prev, [key]: value }));
  };

  const handleDeleteRule = (key) => {
    setHouseRules((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleAddRule = () => {
    const cleanKey = newKey.trim().replace(/\s+/g, '_');
    if (!cleanKey) return;
    const parsed = parseTypedValue(newType, newVal);
    setHouseRules((prev) => ({ ...prev, [cleanKey]: parsed }));
    setNewKey('');
    setNewVal(newType === 'boolean' ? 'true' : '');
  };

  const applyPresetField = (key, value, facilityToAdd) => {
    setHouseRules((prev) => ({ ...prev, [key]: value }));
    if (facilityToAdd && !facilities.includes(facilityToAdd)) {
      setFacilities((prev) => [...prev, facilityToAdd]);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const changedFields = [];
    if (JSON.stringify(currentProp.facilities || []) !== JSON.stringify(facilities)) {
      changedFields.push('facilities');
    }

    const origRules = currentProp.house_rules || {};
    const allRuleKeys = new Set([...Object.keys(origRules), ...Object.keys(houseRules)]);
    let rulesChanged = false;
    for (const k of allRuleKeys) {
      if (origRules[k] !== houseRules[k]) {
        rulesChanged = true;
        changedFields.push(`house_rules.${k}`);
      }
    }
    if (rulesChanged) changedFields.push('house_rules');

    onSave(currentProp.id, {
      facilities,
      house_rules: houseRules,
      changedFields: changedFields.length > 0 ? changedFields : ['facilities', 'house_rules'],
      summary: `Update NoSQL properti #${currentProp.id}: ${changedFields.filter((f) => !f.includes('.')).join(', ') || 'atribut'}`,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left column: Property selector & Facilities */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Properti (<code className="font-mono text-emerald-700">sql_property_id</code>)
            </label>
            <select
              value={currentProp.id}
              onChange={(e) => onSelectProperty(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-emerald-500"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} — {p.title} ({p.city})
                </option>
              ))}
            </select>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                <Wand2 className="h-3 w-3" />
                Preset:
              </span>
              <button
                type="button"
                onClick={() => applyPresetField('parkir_mobil', true, 'Parkir Mobil')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              >
                + parkir_mobil
              </button>
              <button
                type="button"
                onClick={() => applyPresetField('smoking_area', false)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              >
                + smoking_area
              </button>
              <button
                type="button"
                onClick={() => applyPresetField('deposit_jaminan', 500000)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              >
                + deposit_jaminan
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
            <div className="mb-2.5 flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800">Fasilitas (Array)</h4>
              <span className="font-mono text-[11px] text-slate-400">{facilities.length}</span>
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5">
              {facilities.map((item, idx) => (
                <span
                  key={`${item}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800"
                >
                  <span>{item}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveFacility(idx)}
                    className="text-slate-400 hover:text-rose-600"
                    title="Hapus fasilitas"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newFacility}
                onChange={(e) => setNewFacility(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFacility();
                  }
                }}
                placeholder="Tambah fasilitas baru..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleAddFacility}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right column: House Rules dynamic object */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm lg:col-span-7 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800">Aturan Rumah (Schema-less Object)</h4>
              <span className="font-mono text-[11px] text-slate-400">
                {Object.keys(houseRules).length} fields
              </span>
            </div>

            <div className="space-y-2">
              {Object.entries(houseRules).map(([key, val]) => (
                <div key={key} className="flex items-center gap-2">
                  <div className="w-36 shrink-0 truncate rounded-lg bg-slate-100 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-700">
                    {key}
                  </div>

                  {typeof val === 'boolean' ? (
                    <select
                      value={val ? 'true' : 'false'}
                      onChange={(e) => handleRuleChange(key, e.target.value === 'true')}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500"
                    >
                      <option value="true">true</option>
                      <option value="false">false</option>
                    </select>
                  ) : typeof val === 'number' ? (
                    <input
                      type="number"
                      value={val}
                      onChange={(e) => handleRuleChange(key, Number(e.target.value) || 0)}
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-500"
                    />
                  ) : (
                    <input
                      type="text"
                      value={String(val)}
                      onChange={(e) => handleRuleChange(key, e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-emerald-500"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteRule(key)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    title={`Hapus field ${key}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add Arbitrary Field */}
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3">
              <div className="mb-2 text-[11px] font-semibold text-slate-600">
                + Tambah Field Dinamis
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="Nama field"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-emerald-500 sm:col-span-4"
                />
                <select
                  value={newType}
                  onChange={(e) => {
                    const nextT = e.target.value;
                    setNewType(nextT);
                    setNewVal(nextT === 'boolean' ? 'true' : nextT === 'number' ? '0' : '');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-emerald-500 sm:col-span-3"
                >
                  <option value="boolean">boolean</option>
                  <option value="string">string</option>
                  <option value="number">number</option>
                </select>

                {newType === 'boolean' ? (
                  <select
                    value={newVal}
                    onChange={(e) => setNewVal(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-emerald-500 sm:col-span-3"
                  >
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                ) : (
                  <input
                    type={newType === 'number' ? 'number' : 'text'}
                    value={newVal}
                    onChange={(e) => setNewVal(e.target.value)}
                    placeholder="Nilai..."
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500 sm:col-span-3"
                  />
                )}

                <button
                  type="button"
                  onClick={handleAddRule}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 sm:col-span-2"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-3">
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isBusy ? 'Menyimpan...' : 'Simpan ke MongoDB'}</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

// Import des données de l'app Flutter Encave (fichier « encave-export »).
//
// Tout se passe sur l'appareil : le fichier (ou le texte collé) est lu par la
// page, converti, puis enregistré dans le stockage Encave (sdk.storage dans PLOC).
// Rien n'est envoyé ailleurs.
//
// Format attendu (écrit par lib/features/settings/data_export.dart) :
//   { format: 'encave-export', version: 1, exportedAt, tables: {
//       purchasePlans, planRegionTargets, salons, salonProducers, salonWines,
//       cellarSnapshots, apogeeOverrides, settings } }
// Chaque ligne est le toJson() Drift : dates en millisecondes (ou ISO), enums en index,
// colonnes JSON en texte.

import { kvGet, kvSet } from './store.js';
import { normalizeKey } from './normalize.js';
import { dayString } from '../domain/stats-selection.js';

const PLAN_MODES = ['replaceOutputs', 'manualRatios'];
/** Réglages repris (les autres, comme le dossier d'import CSV, n'ont plus de sens). */
const SETTING_KEYS = (k) => k === 'stats.selection' || k === 'stats.chartMode' || k === 'apogee.rules' || k.startsWith('cellar.layout.');

const toDate = (v) => {
  if (v == null || v === '') return null;
  const d = typeof v === 'number' ? new Date(v) : new Date(v);
  return isNaN(d) ? null : d;
};
const iso = (v) => toDate(v)?.toISOString() ?? null;
const day = (v) => (toDate(v) ? dayString(toDate(v)) : null);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const int = (v) => (num(v) == null ? null : Math.trunc(v));
const str = (v) => (v == null ? '' : String(v));
const jsonOr = (v, fallback) => {
  if (v == null || v === '') return fallback;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return fallback; }
};
const split = (v) => {
  const m = jsonOr(v, null);
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const out = {};
  for (const [k, n] of Object.entries(m)) if (typeof n === 'number' && n > 0) out[k] = Math.trunc(n);
  return out;
};
const tags = (v) => {
  const a = jsonOr(v, []);
  return Array.isArray(a) ? a.map((x) => String(x).trim()).filter(Boolean) : [];
};

/**
 * Lit le texte d'un export et le convertit au modèle de la mini-app.
 * Lève une Error lisible si le texte n'est pas un export Encave.
 */
export function parseEncaveExport(text) {
  let root;
  try {
    root = JSON.parse(String(text ?? '').trim().replace(/^﻿/, ''));
  } catch {
    throw new Error('Ce texte n’est pas un export Encave (JSON illisible).');
  }
  if (!root || root.format !== 'encave-export' || typeof root.tables !== 'object') {
    throw new Error('Ce fichier n’est pas un export de l’app Encave.');
  }
  if (root.version > 1) throw new Error(`Export en version ${root.version} : mets à jour la mini-app.`);
  const t = root.tables;
  const rows = (name) => (Array.isArray(t[name]) ? t[name] : []);

  const targetsByPlan = new Map();
  for (const r of rows('planRegionTargets')) {
    let colorSplit = split(r.colorSplit);
    if (!colorSplit && (r.redMax != null || r.whiteMax != null)) {
      colorSplit = split({ rouge: r.redMax ?? 0, blanc: r.whiteMax ?? 0 });
    }
    let adjustedSplit = split(r.adjustedSplit);
    if (!adjustedSplit && r.adjustedRed != null && r.adjustedWhite != null) {
      adjustedSplit = split({ rouge: r.adjustedRed, blanc: r.adjustedWhite });
    }
    const list = targetsByPlan.get(r.planId) ?? [];
    list.push({
      countryKey: str(r.countryKey), regionKey: str(r.regionKey),
      country: str(r.country), region: str(r.region),
      ratio: num(r.ratio), computedMax: int(r.computedMax) ?? 0, adjustedMax: int(r.adjustedMax),
      colorSplit, adjustedSplit,
    });
    targetsByPlan.set(r.planId, list);
  }

  const plans = rows('purchasePlans').map((p) => ({
    id: int(p.id),
    name: str(p.name),
    periodStart: day(p.periodStart),
    periodEnd: day(p.periodEnd),
    cellars: tags(p.cellars),
    mode: PLAN_MODES[int(p.mode)] ?? (PLAN_MODES.includes(p.mode) ? p.mode : 'replaceOutputs'),
    totalOverride: int(p.totalOverride),
    createdAt: iso(p.createdAt) ?? new Date().toISOString(),
    targets: targetsByPlan.get(p.id) ?? [],
  }));
  const planIds = new Set(plans.map((p) => p.id));

  const salons = rows('salons').map((s) => ({
    id: int(s.id), name: str(s.name), date: day(s.date), location: str(s.location),
    planId: planIds.has(s.planId) ? int(s.planId) : null,
  }));
  const salonIds = new Set(salons.map((s) => s.id));

  const producers = rows('salonProducers').filter((p) => salonIds.has(p.salonId)).map((p) => ({
    id: int(p.id), salonId: int(p.salonId), producerName: str(p.producerName), stand: str(p.stand),
    country: str(p.country), region: str(p.region),
    countryKey: p.countryKey != null ? str(p.countryKey) : normalizeKey(p.country),
    regionKey: p.regionKey != null ? str(p.regionKey) : normalizeKey(p.region),
    notes: str(p.notes), appellations: tags(p.appellations), cultures: tags(p.cultures),
  }));
  const producerIds = new Set(producers.map((p) => p.id));

  const salonWines = rows('salonWines').filter((w) => producerIds.has(w.producerId)).map((w) => ({
    id: int(w.id), producerId: int(w.producerId), name: str(w.name), vintage: int(w.vintage),
    color: str(w.color), price: num(w.price), plannedQty: int(w.plannedQty), rating: int(w.rating),
    favorite: !!w.favorite, notes: str(w.notes), purchased: !!w.purchased,
  }));

  const snapshots = rows('cellarSnapshots').map((s) => ({
    meta: {
      id: int(s.id), name: str(s.name), note: str(s.note),
      createdAt: iso(s.createdAt) ?? new Date().toISOString(), importedAt: iso(s.importedAt),
      salonId: salonIds.has(s.salonId) ? int(s.salonId) : null,
    },
    payload: jsonOr(s.payload, { v: 1, wines: [], slots: [] }),
  }));

  const apogee = {};
  for (const o of rows('apogeeOverrides')) {
    if (!o.wineKey) continue;
    const a = int(o.startYear), b = int(o.endYear);
    if (a == null || b == null) continue;
    apogee[o.wineKey] = { startYear: Math.min(a, b), endYear: Math.max(a, b), source: str(o.source), validatedAt: iso(o.validatedAt) ?? new Date().toISOString() };
  }

  const settings = {};
  for (const r of rows('settings')) {
    if (!r.key || !SETTING_KEYS(r.key)) continue;
    settings[r.key] = r.key === 'stats.chartMode' ? str(r.value) : jsonOr(r.value, r.value);
  }

  return {
    exportedAt: toDate(root.exportedAt),
    plans, salons, producers, salonWines, snapshots, apogee, settings,
    counts: {
      plans: plans.length, salons: salons.length, producers: producers.length, salonWines: salonWines.length,
      snapshots: snapshots.length, apogee: Object.keys(apogee).length, settings: Object.keys(settings).length,
    },
  };
}

/** Données Encave déjà présentes dans la mini-app (pour prévenir avant de remplacer). */
export async function existingCounts() {
  const n = async (name) => ((await kvGet(`col.${name}`, null))?.items ?? []).length;
  return { plans: await n('plans'), salons: await n('salons'), snapshots: await n('snapshots') };
}

/**
 * Remplace les données Encave de la mini-app par celles de l'export
 * (les ids sont conservés : les liens salon → plan, état → salon restent justes).
 */
export async function applyEncaveImport(imp) {
  const col = (items) => ({ next: Math.max(0, ...items.map((d) => d.id ?? 0)) + 1, items });
  // Contenus des anciens états : supprimés pour ne pas laisser d'orphelins.
  for (const s of (await kvGet('col.snapshots', null))?.items ?? []) await kvSet(`snapshot.${s.id}`, null);

  await kvSet('col.plans', col(imp.plans));
  await kvSet('col.salons', col(imp.salons));
  await kvSet('col.producers', col(imp.producers));
  await kvSet('col.salonWines', col(imp.salonWines));
  for (const s of imp.snapshots) await kvSet(`snapshot.${s.meta.id}`, s.payload);
  await kvSet('col.snapshots', col(imp.snapshots.map((s) => s.meta)));
  await kvSet('apogee.overrides', imp.apogee);
  for (const [k, v] of Object.entries(imp.settings)) await kvSet(`setting.${k}`, v);
}

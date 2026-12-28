// Données PLOC : lues en direct via le SDK (remplace l'import des CSV).
//
// Forme retournée (identique au modèle de l'app Flutter) :
//   wines:     [{ id, name, vintage, color, stock, producer, country, region,
//                 countryKey, regionKey, appellation, grapes, format, alcohol,
//                 apogeeStart, apogeeEnd, cuvee, classification, comments }]
//   movements: [{ wineId, date: Date, qtyIn, qtyOut, unitPrice, salePrice,
//                 currency, occasion, supplier, comment }]
//   slots:     [{ cellarName, row, col, wineId|null }]   (row/col à partir de 1)
//   cellarNames: noms des caves triés
//   source: 'ploc' | 'demo', loadedAt: Date, warnings: [texte]

import { cleanLabel, normalizeKey, parseApogee, compareText } from './normalize.js';
import { parseDay } from '../domain/stats-selection.js';

export const hasSdk = () => typeof sdk !== 'undefined' && sdk && !sdk.isMock;

let current = null;
let loading = null;
const listeners = new Set();

export const getData = () => current;
export const onDataChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));

/** Charge (ou recharge) les données. Lève l'erreur SDK (PERMISSION_DENIED…). */
export function loadData() {
  if (!loading) {
    loading = (hasSdk() ? loadFromSdk(sdk) : loadDemo())
      .then((d) => {
        current = d;
        listeners.forEach((fn) => fn(d));
        return d;
      })
      .finally(() => (loading = null));
  }
  return loading;
}

const OCCASIONS = {
  0: '', 1: 'Plaisir', 2: 'Fête', 4: 'Cadeau', 8: 'Vente', 16: 'Perte',
  32: 'Vindredi', 64: 'Parce que', 128: 'Inventaire', 200: 'Éphémère',
};

const toArray = (c) => (c ? (typeof c.toArray === 'function' ? c.toArray() : [...c]) : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Liste de référence facultative : vide (avec avertissement) si l'app ne répond pas. */
async function optionalList(repo, label, warnings, timeoutMs = 10000) {
  let timer;
  try {
    const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error('délai dépassé')), timeoutMs)));
    return toArray(await Promise.race([repo.getAll(), late]));
  } catch (e) {
    if (e && e.code === 'PERMISSION_DENIED') throw e;
    warnings.push(`${label} non lus (${e?.message ?? e})`);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Lecture complète de la cave via le SDK (moins de quelques milliers d'objets). */
export async function loadFromSdk(api) {
  const warnings = [];
  // Première lecture seule : c'est elle qui demande l'autorisation.
  const rawWines = toArray(await api.cellar.wine.getAll());
  const c = api.cellar;
  const [orders, racks, countries, regions, colors, owners, formats, appellations, classifications, vendors] = await Promise.all([
    optionalList(c.order, 'Achats et consommations', warnings, 20000),
    optionalList(c.rack, 'Caves', warnings, 20000),
    optionalList(c.country, 'Pays', warnings),
    optionalList(c.region, 'Régions', warnings),
    optionalList(c.color, 'Couleurs', warnings),
    optionalList(c.owner, 'Producteurs', warnings),
    optionalList(c.bottleFormat, 'Formats', warnings),
    optionalList(c.appellation, 'Appellations', warnings),
    optionalList(c.classification, 'Classements', warnings),
    optionalList(c.vendor, 'Fournisseurs', warnings),
  ]);
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const countryById = byId(countries), regionById = byId(regions), colorById = byId(colors);
  const ownerById = byId(owners), formatById = byId(formats), appellationById = byId(appellations);
  const classificationById = byId(classifications), vendorById = byId(vendors);
  const nameOf = (map, id) => cleanLabel(map.get(id)?.name);

  const wines = rawWines.map((w) => {
    const region = regionById.get(w.regionId);
    const countryId = w.countryId || region?.countryId || null;
    const ap = periodOf(w.apogee);
    return makeWine({
      id: w.id,
      name: w.name,
      vintage: num(w.vintage) || null,
      color: nameOf(colorById, w.colorId),
      stock: num(w.bottles) ?? 0,
      producer: nameOf(ownerById, w.ownerId),
      country: nameOf(countryById, countryId),
      region: cleanLabel(region?.name),
      appellation: nameOf(appellationById, w.appellationId),
      grapes: w.grapes,
      format: nameOf(formatById, w.bottleFormatId),
      alcohol: num(w.degree) || null,
      apogeeStart: ap?.[0] ?? null,
      apogeeEnd: ap?.[1] ?? null,
      cuvee: w.cuvee,
      classification: nameOf(classificationById, w.classificationId),
      comments: w.comments,
    });
  });

  const movements = [];
  for (const o of orders) {
    const date = o.date instanceof Date ? o.date : null;
    if (!date || isNaN(date) || !o.wineId) continue;
    const qtyIn = Math.round(num(o.purchases) ?? 0), qtyOut = Math.round(num(o.consumptions) ?? 0);
    if (qtyIn <= 0 && qtyOut <= 0) continue;
    movements.push({
      wineId: o.wineId,
      date: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
      qtyIn: Math.max(qtyIn, 0),
      qtyOut: Math.max(qtyOut, 0),
      unitPrice: num(o.unitPrice),
      salePrice: qtyOut > 0 ? num(o.amount) : null,
      currency: o.currency ?? '',
      occasion: OCCASIONS[o.occasion] ?? '',
      supplier: nameOf(vendorById, o.vendorId),
      comment: o.comments ?? '',
    });
  }

  // Une cave PLOC = un rack. Ses rackItems sont les emplacements qui existent
  // (comme Caves.csv) ; un rack sans aucun emplacement créé compte sa grille entière.
  const slots = [];
  for (const r of racks) {
    const name = cleanLabel(r.name) || 'Sans nom';
    const items = toArray(r.rackItems).filter((i) => !i.deleted && typeof i.row === 'number' && typeof i.column === 'number');
    if (items.length === 0) {
      for (let row = 0; row < (r.rows ?? 0); row++)
        for (let col = 0; col < (r.columns ?? 0); col++) slots.push({ cellarName: name, row: row + 1, col: col + 1, wineId: null });
    } else {
      for (const i of items) slots.push({ cellarName: name, row: i.row + 1, col: i.column + 1, wineId: i.wine?.id ?? null });
    }
  }
  return finalize({ wines, movements, slots, source: 'ploc', warnings });
}

/** Apogée SDK ({from, to}, 0 = non renseigné) → [début, fin] ou null. */
function periodOf(p) {
  const from = num(p?.from) || null, to = num(p?.to) || null;
  if (!from && !to) return null;
  const a = from ?? to, b = to ?? from;
  return a <= b ? [a, b] : [b, a];
}

function makeWine(w) {
  const country = cleanLabel(w.country), region = cleanLabel(w.region);
  return {
    id: w.id,
    name: cleanLabel(w.name),
    vintage: w.vintage ?? null,
    color: cleanLabel(w.color),
    stock: w.stock ?? 0,
    producer: cleanLabel(w.producer),
    country,
    region,
    countryKey: normalizeKey(country),
    regionKey: normalizeKey(region),
    appellation: cleanLabel(w.appellation),
    grapes: cleanLabel(w.grapes),
    format: cleanLabel(w.format),
    alcohol: w.alcohol ?? null,
    apogeeStart: w.apogeeStart ?? null,
    apogeeEnd: w.apogeeEnd ?? null,
    cuvee: cleanLabel(w.cuvee),
    classification: cleanLabel(w.classification),
    comments: w.comments ?? '',
  };
}

function finalize({ wines, movements, slots, source, warnings = [] }) {
  const cellarNames = [...new Set(slots.map((s) => s.cellarName))].sort(compareText);
  return { wines, movements, slots, cellarNames, source, warnings, loadedAt: new Date() };
}

/** Jeu de démonstration (navigateur, hors PLOC). */
export async function loadDemo() {
  const { DEMO } = await import('./demo-data.js');
  const wines = DEMO.wines.map((w) => {
    const ap = parseApogee(w.apogee);
    return makeWine({ ...w, apogeeStart: ap?.[0], apogeeEnd: ap?.[1] });
  });
  const movements = DEMO.movements.map((m) => ({
    unitPrice: null, salePrice: null, currency: '', occasion: '', supplier: '', comment: '',
    ...m,
    date: parseDay(m.date),
  }));
  const slots = DEMO.slots.map((s) => ({ ...s, wineId: s.wineId || null }));
  return finalize({ wines, movements, slots, source: 'demo' });
}

/** Libellé court « 12 vins · 40 mouvements · 60 emplacements ». */
export function dataSummary(d) {
  return `${d.wines.length} vins · ${d.movements.length} mouvements · ${d.slots.length} emplacements`;
}

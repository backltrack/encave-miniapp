// Page de stats (port de lib/features/stats/domain/stats_calculator.dart).
//
// Les entrées et sorties sont globales : un mouvement PLOC ne précise pas la
// cave. Les caves choisies ne servent qu'aux places disponibles et au contenu.

import { normalizeKey, unknownLabel, compareText } from '../core/normalize.js';

export const colorLabel = (w) => (w.color ? w.color : unknownLabel);
export const countryLabel = (w) => (w.country ? w.country : unknownLabel);
export const regionLabel = (w) => (w.region ? w.region : unknownLabel);

/** Identifiant stable d'une région : « clé pays|clé région ». */
export const regionIdOf = (w) => regionId(w.countryKey, w.regionKey);
export const regionId = (countryKey, regionKey) => `${countryKey}|${regionKey}`;
export const splitRegionId = (id) => {
  const i = id.indexOf('|');
  return { countryKey: id.slice(0, i), regionKey: id.slice(i + 1) };
};

const byQtyThenName = (a, b) => b.qty - a.qty || compareText(a.wine.name, b.wine.name);

/**
 * @param {{wines, movements, slots}} data  données PLOC (voir core/data.js)
 * @param {import('./stats-selection.js').DateRange} range
 * @param {Set<string>} cellars
 */
export function computeStats({ data, range, cellars }) {
  const winesById = new Map(data.wines.map((w) => [w.id, w]));

  const inAcc = new Map(), outAcc = new Map();
  const add = (acc, id, q, d) => {
    let a = acc.get(id);
    if (!a) acc.set(id, (a = { qty: 0, first: null, last: null }));
    a.qty += q;
    if (!a.first || d < a.first) a.first = d;
    if (!a.last || d > a.last) a.last = d;
  };
  for (const m of data.movements) {
    if (!range.contains(m.date) || !winesById.has(m.wineId)) continue;
    if (m.qtyIn > 0) add(inAcc, m.wineId, m.qtyIn, m.date);
    if (m.qtyOut > 0) add(outAcc, m.wineId, m.qtyOut, m.date);
  }
  const flows = (acc) =>
    [...acc].map(([id, a]) => ({ wine: winesById.get(id), qty: a.qty, first: a.first, last: a.last })).sort(byQtyThenName);

  const entries = flows(inAcc);
  const exits = flows(outAcc);

  // Bilan par région (mouvements de la période + stock actuel).
  const balances = new Map();
  const bal = (w) => {
    const id = regionIdOf(w);
    let b = balances.get(id);
    if (!b) balances.set(id, (b = { id, country: countryLabel(w), region: regionLabel(w), qtyIn: 0, qtyOut: 0, stock: 0 }));
    return b;
  };
  for (const f of entries) bal(f.wine).qtyIn += f.qty;
  for (const f of exits) bal(f.wine).qtyOut += f.qty;
  for (const w of data.wines) if (w.stock > 0) bal(w).stock += w.stock;

  // Places et contenu des caves sélectionnées.
  const capacity = new Map();
  const inCellar = new Map();
  for (const s of data.slots) {
    if (!cellars.has(s.cellarName)) continue;
    const c = capacity.get(s.cellarName) ?? { slots: 0, occupied: 0 };
    c.slots += 1;
    if (s.wineId != null) c.occupied += 1;
    capacity.set(s.cellarName, c);
    if (s.wineId != null && winesById.has(s.wineId)) {
      const e = inCellar.get(s.wineId) ?? { qty: 0, cellars: new Set() };
      e.qty += 1;
      e.cellars.add(s.cellarName);
      inCellar.set(s.wineId, e);
    }
  }
  const cellarWines = [...inCellar]
    .map(([id, e]) => ({ wine: winesById.get(id), qty: e.qty, cellars: [...e.cellars].sort(compareText) }))
    .sort(byQtyThenName);

  const q = (list) => list.map((x) => [x.wine, x.qty]);
  const cellarList = [...capacity.keys()].sort(compareText).map((name) => {
    const c = capacity.get(name);
    return { name, slots: c.slots, occupied: c.occupied, free: c.slots - c.occupied };
  });

  const result = {
    range,
    entries,
    exits,
    inByCountry: byCountry(q(entries)),
    outByCountry: byCountry(q(exits)),
    inByColor: byColor(q(entries)),
    outByColor: byColor(q(exits)),
    cellarWines,
    cellarByCountry: byCountry(q(cellarWines)),
    cellarByColor: byColor(q(cellarWines)),
    balances: [...balances.values()]
      .map((b) => ({ ...b, net: b.qtyIn - b.qtyOut }))
      .sort((a, b) => b.qtyOut - a.qtyOut || b.qtyIn - a.qtyIn || b.stock - a.stock || compareText(a.region, b.region)),
    cellars: cellarList,
  };
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  result.totalIn = sum(entries, (e) => e.qty);
  result.totalOut = sum(exits, (e) => e.qty);
  result.totalInCellar = sum(cellarWines, (e) => e.qty);
  result.totalSlots = sum(cellarList, (c) => c.slots);
  result.totalFree = sum(cellarList, (c) => c.free);
  return result;
}

/** [[vin, quantité]] → [{key, label, qty, regions:[{id, country, region, qty}]}] */
export function byCountry(items) {
  const countries = new Map();
  for (const [w, n] of items) {
    let c = countries.get(w.countryKey);
    if (!c) countries.set(w.countryKey, (c = { label: countryLabel(w), regions: new Map() }));
    const r = c.regions.get(w.regionKey) ?? { label: regionLabel(w), qty: 0 };
    r.qty += n;
    c.regions.set(w.regionKey, r);
  }
  return [...countries]
    .map(([key, c]) => {
      const regions = [...c.regions]
        .map(([rk, r]) => ({ id: regionId(key, rk), country: c.label, region: r.label, qty: r.qty }))
        .sort((a, b) => b.qty - a.qty);
      return { key, label: c.label, qty: regions.reduce((s, r) => s + r.qty, 0), regions };
    })
    .sort((a, b) => b.qty - a.qty);
}

/** [[vin, quantité]] → [{key, label, qty}] par couleur. */
export function byColor(items) {
  const acc = new Map();
  for (const [w, n] of items) {
    const key = normalizeKey(w.color);
    const e = acc.get(key) ?? { key, label: colorLabel(w), qty: 0 };
    e.qty += n;
    acc.set(key, e);
  }
  return [...acc.values()].sort((a, b) => b.qty - a.qty);
}

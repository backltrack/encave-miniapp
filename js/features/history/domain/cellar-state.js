// État de la cave à un instant donné et comparaison de deux états
// (port de lib/features/history/domain/cellar_state.dart).
//
// État : { wines: [StateWine], slots: [StateSlot] }
//   StateWine : { id, name, vintage|null, color, producer, country, region, appellation, stock }
//               copie autonome : le vin peut avoir été modifié ou supprimé dans PLOC depuis.
//   StateSlot : { cellar, row, col, wineId|null }  (null = libre)

import { normalizeKey, unknownLabel, compareText } from '../../../core/normalize.js';

const VERSION = 1;

export const colorLabelOf = (w) => (w.color ? w.color : unknownLabel);
export const countryLabelOf = (w) => (w.country ? w.country : unknownLabel);
export const regionLabelOf = (w) => (w.region ? w.region : unknownLabel);

function stateWine(w) {
  return {
    id: String(w.id),
    name: w.name ?? '',
    vintage: w.vintage ?? null,
    color: w.color ?? '',
    producer: w.producer ?? '',
    country: w.country ?? '',
    region: w.region ?? '',
    appellation: w.appellation ?? '',
    stock: w.stock ?? 0,
  };
}

/** État actuel à partir des données PLOC : vins en stock (> 0) ou rangés, et tous les emplacements. */
export function stateFromData(data) {
  const placed = new Set(data.slots.filter((s) => s.wineId != null).map((s) => s.wineId));
  return {
    wines: data.wines.filter((w) => w.stock > 0 || placed.has(w.id)).map(stateWine),
    slots: data.slots.map((s) => ({ cellar: s.cellarName, row: s.row, col: s.col, wineId: s.wineId ?? null })),
  };
}

/** Forme stockée (compacte : champs vides omis, emplacements en tableaux). */
export function encodeState(state) {
  return {
    v: VERSION,
    wines: state.wines.map((w) => {
      const o = { id: w.id, name: w.name };
      if (w.vintage != null) o.vintage = w.vintage;
      for (const k of ['color', 'producer', 'country', 'region', 'appellation']) if (w[k]) o[k] = w[k];
      if (w.stock) o.stock = w.stock;
      return o;
    }),
    slots: state.slots.map((s) => [s.cellar, s.row, s.col, s.wineId ?? null]),
  };
}

/** Inverse d'encodeState (accepte aussi la chaîne JSON). État vide si illisible. */
export function decodeState(payload) {
  let m = payload;
  if (typeof m === 'string') {
    try { m = JSON.parse(m); } catch { m = null; }
  }
  if (!m || typeof m !== 'object') return { wines: [], slots: [] };
  return {
    wines: (Array.isArray(m.wines) ? m.wines : []).map((w) => stateWine({
      ...w,
      vintage: typeof w.vintage === 'number' ? Math.trunc(w.vintage) : null,
      stock: typeof w.stock === 'number' ? Math.trunc(w.stock) : 0,
    })),
    slots: (Array.isArray(m.slots) ? m.slots : []).map((l) => ({
      cellar: String(l[0]),
      row: Math.trunc(Number(l[1])),
      col: Math.trunc(Number(l[2])),
      wineId: l.length > 3 && l[3] != null ? String(l[3]) : null,
    })),
  };
}

/** Noms des caves de l'état, triés. */
export const cellarNamesOf = (state) => [...new Set(state.slots.map((s) => s.cellar))].sort(compareText);

/** Bouteilles rangées (toutes caves). */
export const bottlesOf = (state) => state.slots.filter((s) => s.wineId != null).length;

/** Bouteilles rangées par vin, dans les caves données. Map<id, n>. */
export function bottlesByWine(state, cellars) {
  const out = new Map();
  for (const s of state.slots) {
    if (s.wineId != null && cellars.has(s.cellar)) out.set(s.wineId, (out.get(s.wineId) ?? 0) + 1);
  }
  return out;
}

/** « +3 » / « −2 » / « = » : le signe porte le sens, pas la couleur seule. */
export const deltaText = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '=');

/**
 * Compare deux états sur les caves données (bouteilles rangées dans les
 * emplacements, comme l'onglet Cave des stats).
 * Renvoie { before, after, delta, cellars: [{ name, slotsBefore, occupiedBefore, slotsAfter, occupiedAfter, freeBefore, freeAfter }],
 *           byColor, byCountry, byRegion: [{ key, label, secondary, before, after, delta }],
 *           entered, left: [{ wine, before, after, delta }] }
 * @param {Set<string>} cellars
 */
export function compareCellarStates(a, b, cellars) {
  const winesA = new Map(a.wines.map((w) => [w.id, w]));
  const winesB = new Map(b.wines.map((w) => [w.id, w]));
  const info = (id) => winesB.get(id) ?? winesA.get(id);

  const qa = bottlesByWine(a, cellars), qb = bottlesByWine(b, cellars);
  const ids = [...new Set([...qa.keys(), ...qb.keys()])].filter((id) => winesA.has(id) || winesB.has(id));

  const group = (key, label, secondary) => {
    const acc = new Map();
    for (const id of ids) {
      const w = info(id);
      const k = key(w);
      const e = acc.get(k) ?? { key: k, label: label(w), secondary: secondary ? secondary(w) : null, before: 0, after: 0 };
      e.before += qa.get(id) ?? 0;
      e.after += qb.get(id) ?? 0;
      acc.set(k, e);
    }
    return [...acc.values()]
      .map((e) => ({ ...e, delta: e.after - e.before }))
      .sort((x, y) => Math.max(y.before, y.after) - Math.max(x.before, x.after) || compareText(x.label, y.label));
  };

  const cave = (name) => {
    let sa = 0, oa = 0, sb = 0, ob = 0;
    for (const s of a.slots) if (s.cellar === name) { sa++; if (s.wineId != null) oa++; }
    for (const s of b.slots) if (s.cellar === name) { sb++; if (s.wineId != null) ob++; }
    return { name, slotsBefore: sa, occupiedBefore: oa, slotsAfter: sb, occupiedAfter: ob, freeBefore: sa - oa, freeAfter: sb - ob };
  };

  const changes = ids
    .filter((id) => (qa.get(id) ?? 0) !== (qb.get(id) ?? 0))
    .map((id) => {
      const before = qa.get(id) ?? 0, after = qb.get(id) ?? 0;
      return { wine: info(id), before, after, delta: after - before };
    });
  const byDelta = (x, y) => Math.abs(y.delta) - Math.abs(x.delta) || compareText(x.wine.name, y.wine.name);
  const sum = (m) => [...m.values()].reduce((s, v) => s + v, 0);
  const before = sum(qa), after = sum(qb);

  return {
    before,
    after,
    delta: after - before,
    cellars: [...cellars].sort(compareText).map(cave),
    byColor: group((w) => normalizeKey(w.color), colorLabelOf),
    byCountry: group((w) => normalizeKey(w.country), countryLabelOf),
    byRegion: group((w) => `${normalizeKey(w.country)}|${normalizeKey(w.region)}`, regionLabelOf, countryLabelOf),
    entered: changes.filter((c) => c.delta > 0).sort(byDelta),
    left: changes.filter((c) => c.delta < 0).sort(byDelta),
  };
}

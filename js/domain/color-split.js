// Couleurs du plan d'achat (port de lib/features/purchase_plan/domain/color_split.dart).

import { normalizeKey, unknownLabel, compareText } from '../core/normalize.js';
import { regionIdOf } from './stats-calculator.js';

/** Couleurs proposées dans le plan, dans l'ordre d'affichage (clés normalisées). */
export const planColors = ['rouge', 'blanc', 'rose', 'effervescent', 'orange', 'liquoreux', 'mute'];

/** Couleurs toujours affichées dans le plan ; les autres à la demande. */
export const mainPlanColors = ['rouge', 'blanc'];

export const planColorLabels = {
  rouge: 'Rouge', blanc: 'Blanc', rose: 'Rosé', effervescent: 'Effervescent',
  orange: 'Orange', liquoreux: 'Liquoreux', mute: 'Muté',
};

/** Libellé d'une clé de couleur (« Non renseigné » si vide). */
export const colorKeyLabel = (key) => planColorLabels[key] ?? (key === '' ? unknownLabel : key);

/** Clé de couleur d'un libellé PLOC (« Rosé » → `rose`, vide → ''). */
export const colorKeyOf = (color) => normalizeKey(color);

/** Répartition enregistrée → objet (valeurs nulles ou négatives retirées), ou null. */
export function cleanSplit(split) {
  if (!split || typeof split !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(split)) if (typeof v === 'number' && v > 0) out[k] = Math.trunc(v);
  return out;
}

/** Quantités par couleur (clé normalisée, '' = non renseignée). Immuable. */
export class ColorCounts {
  constructor(m = {}) {
    this._m = { ...m };
    Object.freeze(this);
  }
  get(key) { return this._m[key] ?? 0; }
  get asObject() { return { ...this._m }; }
  get keys() { return Object.keys(this._m); }
  get total() { return Object.values(this._m).reduce((s, v) => s + v, 0); }
  /** Au moins une bouteille dans une couleur du plan. */
  get hasPlanColor() { return planColors.some((k) => this.get(k) > 0); }
  add(key, n) { return new ColorCounts({ ...this._m, [key]: this.get(key) + n }); }
  plus(o) {
    const m = { ...this._m };
    for (const k of o.keys) m[k] = (m[k] ?? 0) + o.get(k);
    return new ColorCounts(m);
  }
  /** Clés présentes, dans l'ordre du plan, puis les autres. */
  get orderedKeys() {
    return [
      ...planColors.filter((k) => this.get(k) > 0),
      ...this.keys.filter((k) => !planColors.includes(k) && this._m[k] > 0),
    ];
  }
}

const EMPTY = new ColorCounts();

/**
 * Données couleur utilisées par le plan.
 * Retourne { outputs: Map<regionId, ColorCounts>, cellar: Map<regionId, ColorCounts>,
 *            cellarTotal, outputsTotal, outputsOf(id), cellarOf(id) }.
 */
export function computeColorStats({ data, range, cellars }) {
  const wines = new Map(data.wines.map((w) => [w.id, w]));
  const outputs = new Map();
  let outputsTotal = EMPTY;
  for (const m of data.movements) {
    const w = wines.get(m.wineId);
    if (!w || m.qtyOut <= 0 || !range.contains(m.date)) continue;
    const id = regionIdOf(w), k = colorKeyOf(w.color);
    outputs.set(id, (outputs.get(id) ?? EMPTY).add(k, m.qtyOut));
    outputsTotal = outputsTotal.add(k, m.qtyOut);
  }
  const cellar = new Map();
  let cellarTotal = EMPTY;
  for (const s of data.slots) {
    if (s.wineId == null || !cellars.has(s.cellarName)) continue;
    const w = wines.get(s.wineId);
    const k = w ? colorKeyOf(w.color) : '';
    if (w) {
      const id = regionIdOf(w);
      cellar.set(id, (cellar.get(id) ?? EMPTY).add(k, 1));
    }
    cellarTotal = cellarTotal.add(k, 1);
  }
  return {
    outputs, cellar, cellarTotal, outputsTotal,
    outputsOf: (id) => outputs.get(id) ?? EMPTY,
    cellarOf: (id) => cellar.get(id) ?? EMPTY,
  };
}

/**
 * Régions des caves du plan + régions du plan, triées par quantité après achat.
 * @param {Map<string, ColorCounts>} cellar
 * @param {Map<string, number>} planned  maximum retenu par région
 * @param {Map<string, [string, string]>} labels  (pays, région)
 */
export function computeRegionMix({ cellar, planned, labels }) {
  const ids = new Set([...cellar.keys(), ...planned.keys()]);
  const out = [];
  for (const id of ids) {
    const today = cellar.get(id)?.total ?? 0;
    const p = planned.get(id) ?? 0;
    if (today + p <= 0) continue;
    const [country, region] = labels.get(id) ?? [unknownLabel, unknownLabel];
    out.push({ id, country, region, today, after: today + p });
  }
  return out.sort((a, b) => b.after - a.after || compareText(a.region, b.region));
}

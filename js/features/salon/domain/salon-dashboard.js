// Tableau de bord du salon : vins notés et quantités envisagées par région,
// comparés au plan d'achat lié (port de lib/features/salon/domain/salon_dashboard.dart).

import { planColors, colorKeyOf, cleanSplit } from '../../../domain/color-split.js';
import { regionId } from '../../../domain/stats-calculator.js';

/** Maximum retenu pour une région du plan : ajusté, sinon calculé. */
export const targetMax = (t) => (t.adjustedMax ?? t.computedMax ?? 0);

/**
 * Suivi d'une couleur dans une région.
 * max : maximum prévu (null = pas de découpage connu).
 */
export function toneProgress({ max = null, qty = 0, wines = 0 } = {}) {
  return { max, qty, wines, isOver: max != null && qty > max };
}

const EMPTY_TONE = toneProgress();

/**
 * @param {{ targets: object[], producers: object[], wines: object[], hasPlan?: boolean }} input
 * @returns {{ rows, hasPlan, wines, plannedQty, planMax, budget, overRegions }}
 *   rows : [{ id, country, region, max: number|null, wines, plannedQty, budget,
 *             colors: Map<clé, ToneProgress>, color(k), inPlan, isOver, isToneOver, remaining }]
 *   Régions du plan (par maximum décroissant) puis régions hors plan.
 */
export function computeSalonDashboard({ targets = [], producers = [], wines = [], hasPlan = true }) {
  const acc = new Map();
  for (const t of targets) {
    const max = targetMax(t);
    if (max <= 0) continue; // région du plan sans achat prévu
    const a = newAcc(t.country, t.region, max);
    // Répartition par couleur enregistrée par le plan (sinon l'ajustée).
    a.split = cleanSplit(t.colorSplit) ?? cleanSplit(t.adjustedSplit);
    acc.set(regionId(t.countryKey ?? '', t.regionKey ?? ''), a);
  }

  const producerById = new Map(producers.map((p) => [p.id, p]));
  for (const w of wines) {
    const p = producerById.get(w.producerId);
    if (!p) continue;
    const id = regionId(p.countryKey ?? '', p.regionKey ?? '');
    let a = acc.get(id);
    if (!a) acc.set(id, (a = newAcc(p.country ? p.country : '—', p.region ? p.region : 'Région non précisée', null)));
    const q = w.plannedQty ?? 0;
    a.wines++;
    a.qty += q;
    const k = colorKeyOf(w.color);
    if (k !== '') {
      a.colorWines.set(k, (a.colorWines.get(k) ?? 0) + 1);
      a.colorQty.set(k, (a.colorQty.get(k) ?? 0) + q);
    }
    if (w.price != null && w.plannedQty != null) a.budget += w.price * w.plannedQty;
  }

  const rows = [...acc].map(([id, a]) => makeRow(id, a)).sort((a, b) => {
    if (a.inPlan !== b.inPlan) return a.inPlan ? -1 : 1;
    let c = (b.max ?? 0) - (a.max ?? 0);
    if (c === 0) c = b.wines - a.wines;
    return c !== 0 ? c : a.region < b.region ? -1 : a.region > b.region ? 1 : 0;
  });
  const sum = (f) => rows.reduce((s, r) => s + f(r), 0);
  return {
    rows,
    hasPlan,
    wines: sum((r) => r.wines),
    plannedQty: sum((r) => r.plannedQty),
    planMax: sum((r) => r.max ?? 0),
    budget: sum((r) => r.budget),
    overRegions: rows.filter((r) => r.isOver || r.isToneOver).length,
  };
}

function newAcc(country, region, max) {
  return { country, region, max, wines: 0, qty: 0, budget: 0, split: null, colorWines: new Map(), colorQty: new Map() };
}

function makeRow(id, a) {
  const colors = progress(a);
  const row = {
    id,
    country: a.country,
    region: a.region,
    max: a.max,
    wines: a.wines,
    plannedQty: a.qty,
    budget: a.budget,
    colors,
    color: (k) => colors.get(k) ?? EMPTY_TONE,
  };
  row.inPlan = row.max != null;
  row.isOver = row.max != null && row.plannedQty > row.max;
  row.isToneOver = [...colors.values()].some((c) => c.isOver);
  row.remaining = (row.max ?? 0) - row.plannedQty;
  return row;
}

/** Couleurs prévues ou dégustées, dans l'ordre du plan puis les autres. */
function progress(a) {
  const split = a.split;
  const keys = new Set([...Object.keys(split ?? {}), ...a.colorWines.keys()]);
  const ordered = [...planColors.filter((k) => keys.has(k)), ...[...keys].filter((k) => !planColors.includes(k))];
  const out = new Map();
  for (const k of ordered) {
    if ((split?.[k] ?? 0) > 0 || (a.colorWines.get(k) ?? 0) > 0) {
      out.set(k, toneProgress({
        // Couleur absente d'une répartition connue : 0 prévu.
        max: split == null ? null : (split[k] ?? 0),
        qty: a.colorQty.get(k) ?? 0,
        wines: a.colorWines.get(k) ?? 0,
      }));
    }
  }
  return out;
}

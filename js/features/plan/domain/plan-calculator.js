// Calcul du plan d'achat (port de lib/features/purchase_plan/domain/plan_calculator.dart).
//
// Les couleurs viennent de js/domain/color-split.js (partagé, non recopié).

import { ColorCounts, planColors, mainPlanColors, cleanSplit } from '../../../domain/color-split.js';

/** Modes de calcul (mêmes valeurs que l'enum Dart `PlanMode`). */
export const PLAN_MODES = ['replaceOutputs', 'manualRatios'];

export const modeLabel = (m) => (m === 'manualRatios' ? 'Ratios manuels' : 'Remplacer les sorties');

const EMPTY = new ColorCounts();

/** Comparaison de textes comme `String.compareTo` en Dart (unités de code). */
export const compareCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---------------------------------------------------------------------------
// Saisies utilisateur par région (PlanRegionInput)
// ---------------------------------------------------------------------------

/**
 * Saisie pour une région du plan.
 * { id, country, region, ratio: number|null, adjusted: number|null, adjustedSplit: {clé: n}|null }
 *   - ratio : mode « ratios manuels », poids en % (somme ≤ 100 conseillée) ;
 *   - adjusted : maximum forcé à la main (prime sur le calcul) ;
 *   - adjustedSplit : répartition par couleur forcée, prise en compte tant que sa somme = maximum retenu.
 */
export function regionInput({ id, country, region, ratio = null, adjusted = null, adjustedSplit = null }) {
  return { id, country, region, ratio: ratio ?? null, adjusted: adjusted ?? null, adjustedSplit: adjustedSplit ?? null };
}

export const isEmptyInput = (i) => i.ratio == null && i.adjusted == null && i.adjustedSplit == null;

const sum = (values) => values.reduce((s, v) => s + v, 0);
const splitTotal = (split) => sum(Object.values(split ?? {}));

// ---------------------------------------------------------------------------
// Plus fort reste
// ---------------------------------------------------------------------------

/**
 * Répartit `total` entiers proportionnellement à `weights` (méthode du plus
 * fort reste) : la somme vaut exactement `total` dès qu'un poids est > 0.
 */
export function largestRemainder(weights, total) {
  const s = weights.reduce((acc, w) => acc + (w > 0 ? w : 0), 0);
  if (s <= 0 || total <= 0) return weights.map(() => 0);
  const quotas = weights.map((w) => ((w > 0 ? w : 0) / s) * total);
  const result = quotas.map((q) => Math.floor(q));
  let left = total - sum(result);
  const order = weights.map((_, i) => i).sort((a, b) => {
    const fa = quotas[a] - result[a], fb = quotas[b] - result[b];
    if (fb !== fa) return fb > fa ? 1 : -1;
    if (weights[b] !== weights[a]) return weights[b] > weights[a] ? 1 : -1;
    return a - b;
  });
  for (const i of order) {
    if (left === 0) break;
    if (weights[i] <= 0) continue;
    result[i]++;
    left--;
  }
  return result;
}

/**
 * Répartit `total` entre les couleurs du plan d'après la première source
 * qui contient au moins une couleur du plan (sorties de la région, cave de
 * la région, sorties globales, cave globale) ; à défaut, moitié rouge /
 * moitié blanc. Les bouteilles sans couleur sont ignorées.
 * @param {number} total
 * @param {ColorCounts[]} sources
 */
export function splitColors(total, sources) {
  const src = sources.find((c) => c.hasPlanColor) ?? null;
  const weights = planColors.map((k) => (src == null ? (mainPlanColors.includes(k) ? 1 : 0) : src.get(k)));
  const shares = largestRemainder(weights, total);
  const out = {};
  planColors.forEach((k, i) => { if (shares[i] > 0) out[k] = shares[i]; });
  return out;
}

// ---------------------------------------------------------------------------
// Calcul du plan
// ---------------------------------------------------------------------------

/** Nombre de bouteilles d'une couleur dans une ligne. */
export const colorCount = (row, key) => row.split[key] ?? 0;

/**
 * Calcule le plan d'achat.
 *
 * - 'replaceOutputs' : total réparti au prorata des sorties de la période
 *   (on rachète ce qu'on a bu).
 * - 'manualRatios' : total réparti selon les % saisis ; si leur somme est
 *   < 100 %, le reste est « non affecté » ; si > 100 %, les % sont ramenés à 100.
 *
 * Les lignes regroupent les régions avec sorties ou stock, plus celles
 * saisies par l'utilisateur.
 *
 * @param {{ mode: string, total: number, balances: Array<{id, country, region, qtyOut, stock}>,
 *           inputs: Array, colors?: { outputsOf(id), cellarOf(id), outputsTotal, cellarTotal } }} p
 * @returns {{ mode, total, rows, unallocated, planned, plannedByColor, remaining, ratioSum }}
 */
export function computePlan({ mode, total, balances, inputs, colors = null }) {
  const byId = new Map(balances.map((b) => [b.id, b]));
  const inputById = new Map(inputs.map((i) => [i.id, i]));
  const ids = [
    ...balances.filter((b) => b.qtyOut > 0 || b.stock > 0).map((b) => b.id),
    ...inputs
      .filter((i) => !byId.has(i.id) || (byId.get(i.id).qtyOut === 0 && byId.get(i.id).stock === 0))
      .map((i) => i.id),
  ];

  const weights = ids.map((id) =>
    mode === 'manualRatios' ? (inputById.get(id)?.ratio ?? 0) : (byId.get(id)?.qtyOut ?? 0));

  let unallocatedWeight = 0;
  if (mode === 'manualRatios') {
    const s = sum(weights);
    if (s < 100) unallocatedWeight = 100 - s;
  }
  const shares = largestRemainder([...weights, unallocatedWeight], total);

  const rows = ids.map((id, i) => {
    const input = inputById.get(id);
    const bal = byId.get(id);
    const finalMax = input?.adjusted ?? shares[i];
    const outColors = colors?.outputsOf(id) ?? EMPTY;
    const cellarColors = colors?.cellarOf(id) ?? EMPTY;
    const manualSplit = input?.adjustedSplit ?? null;
    const manual = manualSplit != null && splitTotal(manualSplit) === finalMax;
    let split;
    if (manual) {
      split = {};
      for (const [k, v] of Object.entries(manualSplit)) if (v > 0) split[k] = v;
    } else {
      split = splitColors(finalMax, [outColors, cellarColors, colors?.outputsTotal ?? EMPTY, colors?.cellarTotal ?? EMPTY]);
    }
    const adjusted = input?.adjusted ?? null;
    return {
      id,
      country: bal?.country ?? input.country,
      region: bal?.region ?? input.region,
      outputs: bal?.qtyOut ?? 0,
      stock: bal?.stock ?? 0,
      ratio: input?.ratio ?? null,
      computed: shares[i],
      adjusted,
      /** Maximum retenu : ajusté s'il existe, sinon calculé. */
      finalMax: adjusted ?? shares[i],
      split,
      colorsAdjusted: manual,
      outputsColors: outColors,
      cellarColors,
    };
  }).sort((a, b) =>
    b.finalMax - a.finalMax || b.outputs - a.outputs || b.stock - a.stock || compareCodeUnits(a.region, b.region));

  const planned = sum(rows.map((r) => r.finalMax));
  let plannedByColor = EMPTY;
  for (const r of rows) for (const [k, v] of Object.entries(r.split)) plannedByColor = plannedByColor.add(k, v);
  return {
    mode,
    total,
    rows,
    unallocated: shares[shares.length - 1],
    planned,
    plannedByColor,
    remaining: total - planned,
    ratioSum: sum(rows.map((r) => r.ratio ?? 0)),
  };
}

/**
 * Régions de la cave et du plan, par bouteilles en cave (décroissant), puis
 * stock total, puis nom. Ne dépend pas des quantités prévues : l'ordre (et
 * donc les couleurs des graphiques) ne bouge pas pendant qu'on modifie le plan.
 */
export function stableRegionOrder(colors, stats, computation) {
  const stock = new Map(stats.balances.map((b) => [b.id, b.stock]));
  const names = new Map([
    ...stats.balances.map((b) => [b.id, b.region]),
    ...computation.rows.map((r) => [r.id, r.region]),
  ]);
  const ids = [...new Set([...colors.cellar.keys(), ...computation.rows.map((r) => r.id)])];
  return ids.sort((a, b) =>
    colors.cellarOf(b).total - colors.cellarOf(a).total
    || (stock.get(b) ?? 0) - (stock.get(a) ?? 0)
    || compareCodeUnits(names.get(a) ?? '', names.get(b) ?? ''));
}

// ---------------------------------------------------------------------------
// Enregistrement (targets intégrés au document du plan)
// ---------------------------------------------------------------------------

/** Répartition JSON (texte) → objet (valeurs nulles ou négatives retirées), ou null. */
export function decodeSplit(json) {
  if (json == null) return null;
  try {
    return cleanSplit(JSON.parse(json));
  } catch {
    return null;
  }
}

export const encodeSplit = (split) => JSON.stringify(split);

/**
 * Lignes calculées → `targets` enregistrés (lus tels quels par le carnet de salon).
 * Schéma : voir js/core/repos.js.
 */
export function targetsFromRows(rows) {
  return rows.map((r) => {
    const i = r.id.indexOf('|');
    return {
      countryKey: r.id.slice(0, i),
      regionKey: r.id.slice(i + 1),
      country: r.country,
      region: r.region,
      ratio: r.ratio,
      computedMax: r.computed,
      adjustedMax: r.adjusted,
      colorSplit: { ...r.split },
      adjustedSplit: r.colorsAdjusted ? { ...r.split } : null,
    };
  });
}

/** Saisies utilisateur conservées d'une ligne enregistrée (null si aucune). */
export function inputFromTarget(t) {
  const input = regionInput({
    id: `${t.countryKey}|${t.regionKey}`,
    country: t.country,
    region: t.region,
    ratio: typeof t.ratio === 'number' ? t.ratio : null,
    adjusted: typeof t.adjustedMax === 'number' ? t.adjustedMax : null,
    adjustedSplit: cleanSplit(t.adjustedSplit),
  });
  return isEmptyInput(input) ? null : input;
}

/** Saisies d'un plan enregistré, par id de région. */
export function inputsFromPlan(plan) {
  const m = new Map();
  for (const t of plan.targets ?? []) {
    const i = inputFromTarget(t);
    if (i) m.set(i.id, i);
  }
  return m;
}

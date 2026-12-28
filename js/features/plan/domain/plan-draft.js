// Plan en cours d'édition (port de lib/features/purchase_plan/plan_providers.dart).
//
// Un brouillon = le document du plan + les saisies par région (Map id → saisie).
// Les fonctions d'édition sont pures : elles renvoient de nouvelles saisies.

import { DateRange, dayString } from '../../../domain/stats-selection.js';
import { computeStats } from '../../../domain/stats-calculator.js';
import { computeColorStats } from '../../../domain/color-split.js';
import { cycled, other } from '../../../core/palette.js';
import { computePlan, stableRegionOrder, regionInput, isEmptyInput, inputsFromPlan, targetsFromRows } from './plan-calculator.js';

/** Période d'un plan (dates « AAAA-MM-JJ » ou Date). */
export const planRange = (plan) => new DateRange(plan.periodStart, plan.periodEnd);
export const planCellars = (plan) => new Set(plan.cellars ?? []);

/**
 * Résultat affiché : stats de la période du plan + répartition.
 * @param {object} plan  document du plan (repos.plans)
 * @param {Map<string, object>} inputs  saisies par région
 */
export function buildPlanView(plan, inputs, data) {
  const range = planRange(plan);
  const cellars = planCellars(plan);
  const stats = computeStats({ data, range, cellars });
  const colors = computeColorStats({ data, range, cellars });
  const computation = computePlan({
    mode: plan.mode ?? 'replaceOutputs',
    total: plan.totalOverride ?? stats.totalFree,
    balances: stats.balances,
    inputs: [...inputs.values()],
    colors,
  });
  const regionOrder = stableRegionOrder(colors, stats, computation);
  return {
    plan, inputs, stats, colors, computation, regionOrder,
    /** Couleur d'une région, identique dans le graphique et sur sa tuile. */
    regionColor(id) {
      const i = regionOrder.indexOf(id);
      return i < 0 ? other() : cycled(i, regionOrder.length);
    },
  };
}

/** Vue d'un plan enregistré (saisies lues dans ses `targets`). */
export const viewOfPlan = (plan, data) => buildPlanView(plan, inputsFromPlan(plan), data);

/** Plan à enregistrer : saisies + maximums recalculés (lus par le carnet de salon). */
export function planWithTargets(plan, inputs, data) {
  const view = buildPlanView(plan, inputs, data);
  return { ...plan, targets: targetsFromRows(view.computation.rows) };
}

// ---------------------------------------------------------------------------
// Éditions (pures)
// ---------------------------------------------------------------------------

function updateInput(inputs, row, f) {
  const current = inputs.get(row.id) ?? regionInput({ id: row.id, country: row.country, region: row.region });
  const next = f(current);
  const out = new Map(inputs);
  if (isEmptyInput(next)) out.delete(row.id); else out.set(row.id, next);
  return out;
}

/** Maximum de la région (`null` = revenir au calcul) ; la répartition par couleur est recalculée. */
export const setAdjusted = (inputs, row, value) => updateInput(inputs, row, (i) =>
  value == null
    ? { ...i, adjusted: null, adjustedSplit: null }
    : { ...i, adjusted: value < 0 ? 0 : value, adjustedSplit: null });

/** Nombre de bouteilles d'une couleur ; le maximum de la région devient la somme des couleurs. */
export function setColor(inputs, row, colorKey, value) {
  const split = { ...row.split, [colorKey]: value < 0 ? 0 : value };
  for (const k of Object.keys(split)) if (split[k] <= 0) delete split[k];
  const total = Object.values(split).reduce((s, v) => s + v, 0);
  return updateInput(inputs, row, (i) => ({ ...i, adjusted: total, adjustedSplit: split }));
}

/** Part de la région en mode « ratios manuels » (`null` = retirer). */
export const setRatio = (inputs, row, ratio) => updateInput(inputs, row, (i) =>
  ratio == null ? { ...i, ratio: null } : { ...i, ratio: ratio < 0 ? 0 : ratio });

/**
 * Ajoute une région absente des données (ex. une région à découvrir au salon).
 * Elle est gardée grâce à un ratio de 0 %.
 */
export function addRegion(inputs, region) {
  if (inputs.has(region.id)) return inputs;
  const out = new Map(inputs);
  out.set(region.id, { ...region, ratio: region.ratio ?? 0 });
  return out;
}

/** Retire les saisies d'une région (ratio, ajustement, ajout manuel). */
export function clearRegion(inputs, row) {
  const out = new Map(inputs);
  out.delete(row.id);
  return out;
}

// ---------------------------------------------------------------------------
// Création
// ---------------------------------------------------------------------------

const dMedium = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

/** « 5 déc. 2026 » (format Flutter `d MMM yyyy`). */
export const formatDay = (d) => dMedium.format(d);

/** « 1 janv. 2026 – 31 déc. 2026 » (formatRange de la page de stats Flutter). */
export const formatRange = (r) => `${formatDay(r.start)} – ${formatDay(r.end)}`;

/** Nouveau plan (sans `id`) à partir d'une sélection de stats. */
export function newPlanDoc({ selection, cellarNames, now = new Date() }) {
  const range = selection.range(now);
  return {
    name: `Plan du ${formatDay(now)}`,
    periodStart: dayString(range.start),
    periodEnd: dayString(range.end),
    cellars: [...selection.effectiveCellars(cellarNames)].sort(),
    mode: 'replaceOutputs',
    totalOverride: null,
    createdAt: now.toISOString(),
    targets: [],
  };
}

/** Plans du plus récent au plus ancien. */
export const sortPlans = (plans) => [...plans].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));

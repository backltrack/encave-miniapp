// Apogées : règles, habitudes, années d'achat et apogées validées
// (port de apogee_providers.dart et data/apogee_repository.dart).
//
// Interface publique (utilisée par la feature salon) :
//   loadApogeeTools(data) → { rules, habits, overrides, purchaseYears, currentYear,
//                              estimate(facts), factsFromWine(w), factsFromSalonWine(sw, producer) }
//   estimateSalonWineApogee(data, salonWine, producer) → { start, end, window, explanation } | null

import * as repos from '../../core/repos.js';
import { compareCodeUnits, decodeRules, encodeRules, estimateApogee, learnHabits, WineFacts } from './domain/apogee-estimator.js';
import { defaultApogeeRules } from './domain/default-rules.js';

export const APOGEE_RULES_SETTING_KEY = 'apogee.rules';

// ---------------------------------------------------------------------------
// Règles : celles de l'utilisateur, sinon les règles par défaut
// ---------------------------------------------------------------------------

export async function loadRules() {
  return decodeRules(await repos.getSetting(APOGEE_RULES_SETTING_KEY)) ?? defaultApogeeRules();
}

async function saveRules(rules) {
  await repos.setSetting(APOGEE_RULES_SETTING_KEY, encodeRules(rules));
}

/** Ajoute ou remplace (même id). */
export async function upsertRule(rule) {
  const rules = await loadRules();
  const i = rules.findIndex((r) => r.id === rule.id);
  if (i < 0) rules.push(rule);
  else rules[i] = rule;
  await saveRules(rules);
}

export async function removeRule(id) {
  await saveRules((await loadRules()).filter((r) => r.id !== id));
}

export async function resetDefaultRules() {
  await repos.setSetting(APOGEE_RULES_SETTING_KEY, null);
}

// ---------------------------------------------------------------------------
// Habitudes, années d'achat
// ---------------------------------------------------------------------------

/** Habitudes apprises des apogées saisies dans PLOC. */
export const habitsOf = (data) => learnHabits(data?.wines ?? []);

/** Première année d'achat par vin (pour les vins sans millésime). Map IdVin → année. */
export function purchaseYearsOf(data) {
  const out = new Map();
  for (const m of data?.movements ?? []) {
    if (m.qtyIn <= 0) continue;
    const y = m.date.getFullYear();
    const prev = out.get(m.wineId);
    out.set(m.wineId, prev != null && prev < y ? prev : y);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Outils d'estimation
// ---------------------------------------------------------------------------

const yearOfDay = (day) => {
  const y = Number(String(day ?? '').slice(0, 4));
  return Number.isInteger(y) && y > 0 ? y : null;
};

/** Règles, habitudes, apogées validées et fonctions d'estimation, avec les réglages actuels. */
export async function loadApogeeTools(data) {
  const [rules, overrides, salons] = await Promise.all([loadRules(), repos.getApogeeOverrides(), repos.salons.all()]);
  const habits = habitsOf(data);
  const purchaseYears = purchaseYearsOf(data);
  const currentYear = new Date().getFullYear();
  const salonYear = new Map(salons.map((s) => [s.id, yearOfDay(s.date)]));
  return {
    rules,
    habits,
    /** { [wineKey]: { startYear, endYear, source, validatedAt } } */
    overrides,
    purchaseYears,
    currentYear,
    estimate: (facts) => estimateApogee(facts, { rules, habits, currentYear }),
    factsFromWine: (w) => WineFacts.fromWine(w, { purchaseYear: purchaseYears.get(w.id) ?? null }),
    /** Vin noté au salon : région du producteur ; sans millésime, année du salon. */
    factsFromSalonWine: (sw, producer) => new WineFacts({
      name: sw.name ?? '',
      color: sw.color ?? '',
      region: producer?.region ?? '',
      country: producer?.country ?? '',
      vintage: sw.vintage ?? null,
      purchaseYear: (producer && salonYear.get(producer.salonId)) ?? null,
    }),
  };
}

/** Apogée estimée d'un vin noté au salon (règles + habitudes). */
export async function estimateSalonWineApogee(data, salonWine, producer) {
  if (!salonWine) return null;
  try {
    const tools = await loadApogeeTools(data);
    const e = tools.estimate(tools.factsFromSalonWine(salonWine, producer));
    return {
      start: e.start,
      end: e.end,
      window: e.window,
      explanation: `${e.reason} · ${e.baseNote}`,
      reason: e.reason,
      baseNote: e.baseNote,
      alternatives: e.alternatives,
    };
  } catch (err) {
    console.error(err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Vins PLOC en stock sans apogée dans PLOC
// ---------------------------------------------------------------------------

/**
 * Vins en stock sans apogée PLOC, par nom : [{ wine, estimate, validated }]
 * (validated = apogée validée dans Encave, à recopier dans PLOC, sinon null).
 */
export function apogeeItems(data, tools) {
  return (data?.wines ?? [])
    .filter((w) => w.stock > 0 && w.apogeeStart == null)
    .map((w) => ({
      wine: w,
      estimate: tools.estimate(tools.factsFromWine(w)),
      validated: tools.overrides[repos.plocWineKey(w.id)] ?? null,
      wineKey: repos.plocWineKey(w.id),
    }))
    .sort((a, b) => compareCodeUnits(a.wine.name, b.wine.name));
}

// Données du remplissage (port de filling_providers.dart) : réglages des caves,
// bouteilles et emplacements à prendre en compte, calcul du plan.

import * as repos from '../../core/repos.js';
import { normalizeKey, unknownLabel } from '../../core/normalize.js';
import { CellarGeometry, CellarLayout, CellarStructure, cellarLayoutSettingKey, posKey } from './domain/cellar-layout.js';
import { loadApogeeTools } from '../apogee/apogee-service.js';
import { computeFillPlan, FillBottle, FillSlot, FillStrategy, NotEnoughSlots, slotRef } from './domain/fill-plan.js';

// ---------------------------------------------------------------------------
// Réglages d'une cave (sens d'affichage, clayettes, disposition)
// ---------------------------------------------------------------------------

export async function loadLayout(cellar) {
  return CellarLayout.decode(cellar, await repos.getSetting(cellarLayoutSettingKey(cellar)));
}

export async function saveLayout(layout) {
  await repos.setSetting(cellarLayoutSettingKey(layout.cellar), layout.encode());
}

/** Réglages de plusieurs caves : Map nom → CellarLayout. */
export async function loadLayouts(names) {
  const out = new Map();
  for (const n of names) out.set(n, await loadLayout(n));
  return out;
}

// ---------------------------------------------------------------------------
// Caves connues (PLOC)
// ---------------------------------------------------------------------------

/**
 * Caves avec leurs emplacements et occupation :
 * [{ name, geometry, occupants: Map « r,c » → IdVin, structure(layout) }].
 */
export function cellarsInfo(data) {
  if (!data) return [];
  return data.cellarNames.map((name) => {
    const slots = data.slots.filter((s) => s.cellarName === name);
    const geometry = new CellarGeometry(slots.map((s) => [s.row, s.col]));
    const occupants = new Map(slots.filter((s) => s.wineId != null).map((s) => [posKey(s.row, s.col), s.wineId]));
    return { name, geometry, occupants, structure: (layout) => new CellarStructure(geometry, layout) };
  });
}

// ---------------------------------------------------------------------------
// Choix de l'utilisateur (gardés en mémoire pendant la session)
// ---------------------------------------------------------------------------

/**
 * cellars : Set des caves retenues, null = toutes ; salonId / salonChosen : salon
 * dont on range les achats (null + salonChosen = aucun) ; strategy ; outside : Set
 * des bouteilles choisies pour rester dehors.
 */
export const fillSettings = {
  cellars: null,
  salonId: null,
  salonChosen: false,
  strategy: FillStrategy.balanced,
  outside: new Set(),
};

/** Étapes cochées (par texte d'étape), pendant la session. */
export const doneSteps = new Set();

/** Salons, du plus récent au plus ancien (comme watchSalons : date décroissante). */
export async function salonsByDate() {
  return [...(await repos.salons.all())].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Salon retenu : le choix de l'utilisateur, sinon le plus récent. */
export function fillSalonId(settings, salons) {
  if (settings.salonChosen) return settings.salonId;
  return salons[0]?.id ?? null;
}

/** Données d'un salon : { salon, producers, wines (par id), producer(id) } ou null. */
export async function loadSalonData(salonId) {
  if (salonId == null) return null;
  const salon = await repos.salons.get(salonId);
  if (!salon) return null;
  const producers = await repos.producers.where((p) => p.salonId === salonId);
  const ids = new Set(producers.map((p) => p.id));
  const wines = (await repos.salonWines.where((w) => ids.has(w.producerId))).sort((a, b) => a.id - b.id);
  const byId = new Map(producers.map((p) => [p.id, p]));
  return { salon, producers, wines, producer: (id) => byId.get(id) ?? null };
}

// ---------------------------------------------------------------------------
// Bouteilles et emplacements à prendre en compte
// ---------------------------------------------------------------------------

/**
 * { bottles, slots, cellars, inCellar, purchased, excess }.
 * tools : loadApogeeTools(data) ; layouts : Map cave → CellarLayout ; salon : loadSalonData(…) ou null.
 */
export function computeFillInputs({ data, settings, tools, layouts, salon }) {
  const cellars = data.cellarNames.filter((c) => settings.cellars == null || settings.cellars.has(c));
  const wines = new Map(data.wines.map((w) => [w.id, w]));

  const window = (key, start, end, facts) => {
    if (start != null && end != null) return [start, end];
    const o = tools.overrides[key];
    if (o) return [o.startYear, o.endYear];
    const e = tools.estimate(facts());
    return [e.start, e.end];
  };

  const bottles = [];
  const slots = [];
  for (const c of cellars) {
    const layout = layouts.get(c) ?? new CellarLayout({ cellar: c });
    const cellarSlots = data.slots.filter((s) => s.cellarName === c);
    const structure = new CellarStructure(new CellarGeometry(cellarSlots.map((s) => [s.row, s.col])), layout);
    for (const s of cellarSlots) {
      const ref0 = slotRef(c, s.row, s.col);
      const info = structure.at(s.row, s.col);
      slots.push(new FillSlot(ref0, info.access, { supports: info.supports.map((p) => slotRef(c, p[0], p[1])) }));
      const w = wines.get(s.wineId);
      if (!w) continue;
      const [start, end] = window(repos.plocWineKey(w.id), w.apogeeStart, w.apogeeEnd, () => tools.factsFromWine(w));
      bottles.push(new FillBottle({
        id: `cave:${c}:${s.row}:${s.col}`,
        name: w.name,
        vintage: w.vintage,
        colorKey: normalizeKey(w.color),
        regionKey: normalizeKey(w.region),
        regionLabel: w.region === '' ? unknownLabel : w.region,
        apogeeStart: start,
        apogeeEnd: end,
        current: ref0,
      }));
    }
  }
  const inCellar = bottles.length;

  // Achats cochés du salon retenu.
  if (salon) {
    for (const w of salon.wines) {
      if (!w.purchased || (w.plannedQty ?? 0) <= 0) continue;
      const p = salon.producer(w.producerId);
      const region = p?.region ?? '';
      const [start, end] = window(repos.salonWineKey(w.id), null, null, () => tools.factsFromSalonWine(w, p));
      const producer = p?.producerName ?? '';
      for (let i = 1; i <= w.plannedQty; i++) {
        bottles.push(new FillBottle({
          id: `achat:${w.id}:${i}`,
          name: producer === '' ? w.name : `${producer} · ${w.name}`,
          vintage: w.vintage ?? null,
          colorKey: normalizeKey(w.color),
          regionKey: normalizeKey(region),
          regionLabel: region === '' ? unknownLabel : region,
          apogeeStart: start,
          apogeeEnd: end,
        }));
      }
    }
  }
  return { bottles, slots, cellars, inCellar, purchased: bottles.length - inCellar, excess: bottles.length - slots.length };
}

/** Choix « dehors » qui correspondent encore à une bouteille (les données ont pu changer). */
export function effectiveOutside(settings, inputs) {
  const ids = new Set(inputs.bottles.map((b) => b.id));
  return new Set([...settings.outside].filter((id) => ids.has(id)));
}

/** Résultat : { plan } ou { missing } (bouteilles qu'il reste à sortir). */
export function computeFillResult(inputs, settings, year = new Date().getFullYear()) {
  try {
    return {
      plan: computeFillPlan({
        bottles: inputs.bottles,
        slots: inputs.slots,
        outside: effectiveOutside(settings, inputs),
        year,
        strategy: settings.strategy,
      }),
    };
  } catch (e) {
    if (e instanceof NotEnoughSlots) return { missing: e.missing };
    throw e;
  }
}

/** Tout ce qu'il faut à l'écran du plan, avec les réglages de session. */
export async function loadFillContext(data) {
  const [tools, salons, layouts] = await Promise.all([loadApogeeTools(data), salonsByDate(), loadLayouts(data.cellarNames)]);
  const salonId = fillSalonId(fillSettings, salons);
  const salon = await loadSalonData(salonId);
  const inputs = computeFillInputs({ data, settings: fillSettings, tools, layouts, salon });
  return { tools, salons, salonId, salon, layouts, inputs };
}

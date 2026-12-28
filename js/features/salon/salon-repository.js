// Accès aux carnets de salon (port de lib/features/salon/data/salon_repository.dart,
// sans photos ni billets). Données dans repos.salons / producers / salonWines ;
// le plan lié est lu dans repos.plans (écrit par la feature plan).

import * as repos from '../../core/repos.js';
import { cleanLabel, normalizeKey } from '../../core/normalize.js';
import { uniqueTags } from './domain/producer-list.js';

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Plans d'achat, du plus récent au plus ancien. */
export async function loadPlans() {
  return (await repos.plans.all()).sort((a, b) => byText(b.createdAt ?? '', a.createdAt ?? '') || b.id - a.id);
}

/** Salons (date décroissante) : [{ salon, planName: string|null, wines }]. */
export async function loadSalonList() {
  const [list, plans, producers, wines] = await Promise.all([
    repos.salons.all(), repos.plans.all(), repos.producers.all(), repos.salonWines.all(),
  ]);
  const planName = new Map(plans.map((p) => [p.id, p.name]));
  const salonOfProducer = new Map(producers.map((p) => [p.id, p.salonId]));
  const counts = new Map();
  for (const w of wines) {
    const s = salonOfProducer.get(w.producerId);
    if (s != null) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return [...list]
    .sort((a, b) => byText(b.date ?? '', a.date ?? '') || b.id - a.id)
    .map((s) => ({ salon: s, planName: planName.get(s.planId) ?? null, wines: counts.get(s.id) ?? 0 }));
}

/**
 * Tout ce qu'il faut pour afficher un salon, ou null s'il n'existe plus.
 * { salon, plan, targets, producers (par nom), wines (par id), producer(id), winesOf(producerId) }
 */
export async function loadSalonData(salonId) {
  const salon = await repos.salons.get(salonId);
  if (!salon) return null;
  const plan = salon.planId == null ? null : await repos.plans.get(salon.planId);
  const targets = plan?.targets ?? [];
  const producers = (await repos.producers.where((p) => p.salonId === salonId))
    .sort((a, b) => byText(a.producerName ?? '', b.producerName ?? ''));
  const ids = new Set(producers.map((p) => p.id));
  const wines = (await repos.salonWines.where((w) => ids.has(w.producerId))).sort((a, b) => a.id - b.id);
  return {
    salon,
    plan,
    targets,
    producers,
    wines,
    producer: (id) => producers.find((p) => p.id === id) ?? null,
    winesOf: (producerId) => wines.filter((w) => w.producerId === producerId),
  };
}

// --- Salons -----------------------------------------------------------------

/** values : { name, date: 'AAAA-MM-JJ', location, planId } */
export const createSalon = (v) => repos.salons.insert({ name: v.name, date: v.date, location: v.location ?? '', planId: v.planId ?? null });
export const updateSalon = (salon, v) => repos.salons.update({ ...salon, name: v.name, date: v.date, location: v.location ?? '', planId: v.planId ?? null });
export const deleteSalon = (id) => repos.deleteSalon(id);

// --- Producteurs ------------------------------------------------------------

/** Champs d'un producteur à partir des valeurs du formulaire. */
function producerFields(v) {
  const country = cleanLabel(v.country), region = cleanLabel(v.region);
  return {
    producerName: cleanLabel(v.name),
    stand: cleanLabel(v.stand),
    country,
    region,
    countryKey: normalizeKey(country),
    regionKey: normalizeKey(region),
    notes: (v.notes ?? '').trim(),
    appellations: uniqueTags(v.appellations ?? []),
    cultures: uniqueTags(v.cultures ?? []),
  };
}

/** Crée un producteur ; renvoie son id. */
export const createProducer = (salonId, v) => repos.producers.insert({ salonId, ...producerFields(v) });
export const updateProducer = (p, v) => repos.producers.update({ ...p, ...producerFields(v) });
export const deleteProducer = (id) => repos.deleteProducer(id);

// --- Vins -------------------------------------------------------------------

/** w : { name, vintage, color, price, plannedQty, rating, favorite, notes } */
export const createWine = (producerId, w) => repos.salonWines.insert({ producerId, purchased: false, ...w });
export const updateWine = (id, w) => repos.salonWines.update({ id, ...w }, { merge: true });

/** Coche / décoche un vin pendant la tournée d'achat. */
export const setWinePurchased = (id, purchased) => repos.salonWines.update({ id, purchased }, { merge: true });

export const deleteWine = (id) => repos.deleteSalonWine(id);

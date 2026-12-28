// Données utilisateur d'Encave (équivalent des tables Drift « jamais touchées par l'import »).
//
// Les régions sont référencées par clé normalisée (countryKey, regionKey),
// jamais par id PLOC : une modification dans PLOC ne casse rien.
// Les dates « jour » sont des chaînes « AAAA-MM-JJ », les horodatages des ISO complets.

import { collection, kvGet, kvSet } from './store.js';

/**
 * Plans d'achat.
 * { id, name, periodStart, periodEnd, cellars: [noms], mode: 'replaceOutputs' | 'manualRatios',
 *   totalOverride: number|null, createdAt: ISO,
 *   targets: [{ countryKey, regionKey, country, region, ratio: number|null, computedMax,
 *               adjustedMax: number|null, colorSplit: {clé: n}|null, adjustedSplit: {clé: n}|null }] }
 */
export const plans = collection('plans');

/** Salons. { id, name, date: 'AAAA-MM-JJ', location, planId: number|null } */
export const salons = collection('salons');

/**
 * Producteurs visités. { id, salonId, producerName, stand, country, region, countryKey, regionKey,
 *   notes, appellations: [libellés], cultures: [libellés] }
 */
export const producers = collection('producers');

/**
 * Vins notés au salon. { id, producerId, name, vintage: number|null, color, price: number|null,
 *   plannedQty: number|null, rating: 0..5|null, favorite: bool, notes, purchased: bool }
 */
export const salonWines = collection('salonWines');

/**
 * États enregistrés de la cave (métadonnées). { id, name, note, createdAt: ISO,
 *   importedAt: ISO|null, salonId: number|null }
 * Le contenu (CellarState encodé) est rangé à part : voir snapshotPayload.
 */
export const snapshots = collection('snapshots');
export const getSnapshotPayload = (id) => kvGet(`snapshot.${id}`, null);
export const setSnapshotPayload = (id, payload) => kvSet(`snapshot.${id}`, payload);

/**
 * Apogées validées dans Encave. Objet { [wineKey]: { startYear, endYear, source, validatedAt } }.
 * wineKey : `ploc:<id du vin PLOC>` ou `salon:<id du vin noté au salon>`.
 */
export const plocWineKey = (id) => `ploc:${id}`;
export const salonWineKey = (id) => `salon:${id}`;
export const getApogeeOverrides = async () => (await kvGet('apogee.overrides', null)) ?? {};
export async function setApogeeOverride(wineKey, { start, end, source = '' }) {
  const all = await getApogeeOverrides();
  all[wineKey] = {
    startYear: Math.min(start, end),
    endYear: Math.max(start, end),
    source,
    validatedAt: new Date().toISOString(),
  };
  await kvSet('apogee.overrides', all);
}
export async function deleteApogeeOverride(wineKey) {
  const all = await getApogeeOverrides();
  delete all[wineKey];
  await kvSet('apogee.overrides', all);
}

/**
 * Réglages clé/valeur (valeurs JSON). Clés utilisées :
 *   stats.selection          StatsSelection.toJSON()
 *   stats.chartMode          'bars' | 'donut'
 *   apogee.rules             règles d'apogée modifiées (absent = règles par défaut)
 *   cellar.layout.<cave>     structure d'une cave (remplissage)
 */
export const getSetting = (key, def = null) => kvGet(`setting.${key}`, def);
export const setSetting = (key, value) => kvSet(`setting.${key}`, value);

// --- Suppressions en cascade (comme les clés étrangères Drift) -------------

/** Supprime un plan ; les salons liés perdent leur plan. */
export async function deletePlan(id) {
  await plans.remove(id);
  await salons.updateWhere((s) => s.planId === id, (s) => ({ ...s, planId: null }));
}

/** Supprime un producteur et ses vins. */
export async function deleteProducer(id) {
  const removed = await salonWines.removeWhere((w) => w.producerId === id);
  await producers.remove(id);
  await dropWineApogees(removed.map((w) => w.id));
}

/** Supprime un vin noté au salon. */
export async function deleteSalonWine(id) {
  await salonWines.remove(id);
  await dropWineApogees([id]);
}

/** Supprime un salon, ses producteurs et leurs vins ; l'historique perd le lien. */
export async function deleteSalon(id) {
  const ps = await producers.removeWhere((p) => p.salonId === id);
  const ids = new Set(ps.map((p) => p.id));
  const ws = await salonWines.removeWhere((w) => ids.has(w.producerId));
  await salons.remove(id);
  await snapshots.updateWhere((s) => s.salonId === id, (s) => ({ ...s, salonId: null }));
  await dropWineApogees(ws.map((w) => w.id));
}

/** Supprime un état enregistré et son contenu. */
export async function deleteSnapshot(id) {
  await snapshots.remove(id);
  await kvSet(`snapshot.${id}`, null);
}

async function dropWineApogees(wineIds) {
  if (wineIds.length === 0) return;
  const all = await getApogeeOverrides();
  let changed = false;
  for (const id of wineIds) if (all[salonWineKey(id)]) (delete all[salonWineKey(id)], (changed = true));
  if (changed) await kvSet('apogee.overrides', all);
}

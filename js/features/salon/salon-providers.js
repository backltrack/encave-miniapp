// Valeurs dérivées d'un salon (port de lib/features/salon/salon_providers.dart).

import { knownRegions } from '../../core/ui.js';
import { computeSalonDashboard } from './domain/salon-dashboard.js';
import { uniqueTags, appellationTags, cultureTags, defaultCultures, cultureRank, naturalCompare } from './domain/producer-list.js';

/** Tableau de bord d'un salon chargé (voir loadSalonData). */
export const salonDashboard = (d) => computeSalonDashboard({
  targets: d.targets, producers: d.producers, wines: d.wines, hasPlan: d.plan != null,
});

/** Régions proposées à la saisie : celles de la cave, du plan et des producteurs déjà notés. */
export const salonKnownRegions = (plocData, d) =>
  knownRegions(plocData?.wines ?? [], [...(d?.targets ?? []), ...(d?.producers ?? [])]);

/** Appellations proposées : celles des producteurs du salon puis celles des vins de la cave. */
export function salonKnownAppellations(plocData, d) {
  return uniqueTags([
    ...(d?.producers ?? []).flatMap(appellationTags),
    ...(plocData?.wines ?? []).map((w) => w.appellation ?? ''),
  ]).sort(naturalCompare);
}

/** Modes de culture proposés : HVE, Bio, Biodynamie, puis ceux déjà saisis au salon. */
export function salonKnownCultures(d) {
  return uniqueTags([...defaultCultures, ...(d?.producers ?? []).flatMap(cultureTags)])
    .sort((a, b) => cultureRank(a) - cultureRank(b) || naturalCompare(a, b));
}

const eur2 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** « 24,50 € » */
export const euros = (n) => eur2.format(n ?? 0);
/** « 25 € » */
export const eurosRounded = (n) => eur0.format(n ?? 0);

/** « 27 novembre 2026 » à partir de 'AAAA-MM-JJ'. */
const dLong = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export function salonDate(day) {
  if (!day) return '';
  const d = new Date(String(day).slice(0, 10) + 'T00:00:00');
  return isNaN(d) ? '' : dLong.format(d);
}

/** Pluriel simple : « 2 vins notés ». */
export const s = (n) => (n > 1 ? 's' : '');

/** Nombre décimal saisi à la française (« 18,5 ») ; null si vide ou illisible. */
export function parseFrDouble(raw) {
  const t = String(raw ?? '').trim().replace(/\s/g, '').replace(/,/g, '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Date du jour 'AAAA-MM-JJ' (heure locale). */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

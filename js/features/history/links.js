// Liens et formats partagés par les écrans d'historique.

/** Identifiant de la cave actuelle dans les liens de comparaison. */
export const currentStateId = 'actuel';

export const compareLocation = (before, after) =>
  `/historique/comparer?avant=${encodeURIComponent(before)}&apres=${encodeURIComponent(after)}`;

const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const asDate = (d) => (d instanceof Date ? d : new Date(d));

/** « 5 déc. 2026 » */
export const formatDay = (d) => dayFmt.format(asDate(d));

/** « 5 déc. 2026 à 14:30 » (snapshotDateFormat). */
export const formatSnapshotDate = (d) => `${dayFmt.format(asDate(d))} à ${timeFmt.format(asDate(d))}`;

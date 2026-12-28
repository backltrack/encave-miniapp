// Normalisation des libellés (port de lib/core/utils/normalize.dart).

const ACCENTS = {
  à: 'a', â: 'a', ä: 'a', á: 'a', ã: 'a', å: 'a', ç: 'c',
  é: 'e', è: 'e', ê: 'e', ë: 'e', î: 'i', ï: 'i', í: 'i', ì: 'i',
  ô: 'o', ö: 'o', ó: 'o', ò: 'o', õ: 'o', ù: 'u', û: 'u', ü: 'u', ú: 'u',
  ÿ: 'y', ñ: 'n', œ: 'oe', æ: 'ae',
};

/** Libellé affichable : espaces superflus retirés. */
export function cleanLabel(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

/** Clé de regroupement : minuscules, sans accents, sans espaces superflus. */
export function normalizeKey(raw) {
  let out = '';
  for (const ch of cleanLabel(raw).toLowerCase()) out += ACCENTS[ch] ?? ch;
  return out;
}

/** Valeur de clé pour les vins sans pays/région. */
export const unknownKey = '';
export const unknownLabel = 'Non renseigné';

/** Apogée « 2030 », « 2026/2030 » → [début, fin] ou null. */
export function parseApogee(raw) {
  const years = [...String(raw ?? '').matchAll(/(\d{4})/g)].map((m) => Number(m[1]));
  if (years.length === 0 || years.length > 2) return null;
  const a = years[0], b = years[years.length - 1];
  return a <= b ? [a, b] : [b, a];
}

/** Comparaison de textes à la française (accents, casse). */
export function compareText(a, b) {
  return String(a ?? '').localeCompare(String(b ?? ''), 'fr', { sensitivity: 'base' });
}

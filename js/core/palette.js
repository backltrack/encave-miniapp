// Couleurs des graphiques (port de lib/shared/charts/chart_palette.dart).
// Palette validée (daltonisme + vision normale) : ne pas réordonner.

const CATEGORICAL_LIGHT = ['#2A78D6', '#EB6834', '#1BAF7A', '#EDA100', '#E87BA4', '#008300', '#6250D6', '#E34948'];
const CATEGORICAL_DARK = ['#3987E5', '#D95926', '#199E70', '#C98500', '#D55181', '#0CA30C', '#9085E9', '#E66767'];

export const WINE_COLOR_ORDER = ['rouge', 'blanc', 'rose', 'effervescent', 'orange', 'liquoreux'];
const WINE_LIGHT = ['#E34948', '#E6B800', '#E87BA4', '#EFE6CF', '#EB6834', '#6250D6'];
const WINE_DARK = ['#E66767', '#D4A900', '#D55181', '#EBE2C6', '#D95926', '#9085E9'];

export const SLOT_COUNT = 8;

export const isDark = () =>
  typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

export function slot(i, dark = isDark()) {
  return (dark ? CATEGORICAL_DARK : CATEGORICAL_LIGHT)[((i % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT];
}

/** Couleur de la part i sur n : deux parts voisines jamais identiques (camembert : circular). */
export function cycled(i, n, { circular = false, dark = isDark() } = {}) {
  if (circular && n > SLOT_COUNT && i === n - 1 && i % SLOT_COUNT === 0) return slot(5, dark);
  return slot(i, dark);
}

/** Gris neutre pour « Autres » / muté / non renseigné. */
export const other = (dark = isDark()) => (dark ? '#5C5B56' : '#A3A29D');

/** Teinte dédiée d'une couleur de vin (clé normalisée), ou null. */
export function wineColor(key, dark = isDark()) {
  const i = WINE_COLOR_ORDER.indexOf(key);
  return i < 0 ? null : (dark ? WINE_DARK : WINE_LIGHT)[i];
}

export const wineColorOrOther = (key, dark = isDark()) => wineColor(key, dark) ?? other(dark);

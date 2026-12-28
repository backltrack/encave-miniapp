// Parts des camemberts (port de lib/features/stats/presentation/chart_slices.dart).
//
// Une part : { label, secondary, value, color }.

import { cycled, other, wineColor, WINE_COLOR_ORDER, isDark } from '../../../core/palette.js';
import { compareText } from '../../../core/normalize.js';

export const otherLabel = 'Autres';

/**
 * Une part par élément (aucun regroupement), de la plus grande à la plus petite.
 * Palette validée, répétée au-delà de 8 parts sans jamais donner la même couleur
 * à deux parts voisines (anneau compris).
 * @param {{key, label, qty, secondary?}[]} items
 */
export function slicesBySize(items, dark = isDark()) {
  const sorted = items.filter((i) => i.qty > 0).sort((x, y) => y.qty - x.qty || compareText(x.label, y.label));
  return sorted.map((s, i) => ({
    label: s.label,
    secondary: s.secondary ?? null,
    value: s.qty,
    color: cycled(i, sorted.length, { circular: true, dark }),
  }));
}

/**
 * Couleurs de vin : teinte « parlante » fixe par couleur, dans l'ordre validé.
 * Le reste (muté, non renseigné…) est en gris, sous son nom s'il est seul,
 * sinon dans « Autres ».
 * @param {{key, label, qty}[]} byColor
 */
export function wineColorSlices(byColor, dark = isDark()) {
  const known = new Map();
  let rest = 0;
  const restLabels = [];
  for (const c of byColor) {
    const i = WINE_COLOR_ORDER.indexOf(c.key);
    if (i >= 0) known.set(i, c);
    else {
      rest += c.qty;
      restLabels.push(c.label);
    }
  }
  const out = [...known.keys()].sort((a, b) => a - b).map((i) => {
    const c = known.get(i);
    return { label: c.label, secondary: null, value: c.qty, color: wineColor(c.key, dark) };
  });
  if (rest > 0) {
    out.push({
      label: restLabels.length === 1 ? restLabels[0] : otherLabel,
      secondary: restLabels.length === 1 ? null : restLabels.join(', '),
      value: rest,
      color: other(dark),
    });
  }
  return out;
}

/** @param {{key, label, qty}[]} byCountry */
export const countrySlices = (byCountry, dark = isDark()) =>
  slicesBySize(byCountry.map((c) => ({ key: c.key, label: c.label, qty: c.qty })), dark);

/** Une part par région (pays en texte secondaire). */
export const regionSlices = (byCountry, dark = isDark()) =>
  slicesBySize(byCountry.flatMap((c) => c.regions.map((r) => ({ key: r.id, label: r.region, qty: r.qty, secondary: r.country }))), dark);

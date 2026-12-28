// Tournée d'achat : producteurs avec des bouteilles envisagées, dans l'ordre
// des stands (port de lib/features/salon/domain/shopping_list.dart).

import { filterAndSortProducers, naturalCompare } from './producer-list.js';

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const qtyOf = (w) => w.plannedQty ?? 0;

/** Un stand : un producteur et ses vins à acheter (par nom). */
function makeStand(producer, wines) {
  const bought = wines.filter((w) => w.purchased);
  return {
    producer,
    wines,
    bottles: sum(wines, qtyOf),
    boughtBottles: sum(bought, qtyOf),
    /** Somme prix × quantité (vins avec un prix). */
    cost: sum(wines, (w) => (w.price ?? 0) * qtyOf(w)),
    boughtCost: sum(bought, (w) => (w.price ?? 0) * qtyOf(w)),
    /** Au moins un vin sans prix : le coût affiché est incomplet. */
    hasMissingPrice: wines.some((w) => w.price == null),
    /** Tous les vins du stand sont cochés « achetés ». */
    done: wines.every((w) => w.purchased),
  };
}

/**
 * Producteurs chez qui au moins une bouteille est envisagée, avec ces vins
 * seulement, par stand (ordre naturel : B2 < B12 ; sans stand à la fin), puis nom.
 */
export function computeShoppingList({ producers, wines }) {
  const byProducer = new Map();
  for (const w of wines) {
    if (qtyOf(w) <= 0) continue;
    if (!byProducer.has(w.producerId)) byProducer.set(w.producerId, []);
    byProducer.get(w.producerId).push(w);
  }
  const stands = [];
  for (const p of filterAndSortProducers(producers, 'stand')) {
    const list = byProducer.get(p.id);
    if (list) stands.push(makeStand(p, [...list].sort((a, b) => naturalCompare(a.name, b.name))));
  }
  return {
    stands,
    isEmpty: stands.length === 0,
    bottles: sum(stands, (s) => s.bottles),
    boughtBottles: sum(stands, (s) => s.boughtBottles),
    doneStands: stands.filter((s) => s.done).length,
    cost: sum(stands, (s) => s.cost),
    boughtCost: sum(stands, (s) => s.boughtCost),
  };
}

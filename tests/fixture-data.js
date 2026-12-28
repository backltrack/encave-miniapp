// Cave fictive générée de façon déterministe pour les tests (aucune donnée réelle).

import { normalizeKey } from '../js/core/normalize.js';

const REGIONS = [
  ['France', 'Bordeaux'], ['France', 'Bourgogne'], ['France', 'Alsace'], ['France', 'Vallée de la Loire'],
  ['France', 'Vallée du Rhône'], ['Italie', 'Piemonte'], ['', ''],
];
const COLORS = ['Rouge', 'Blanc', 'Rouge', 'Rosé', 'Effervescent'];

export function fixtureData() {
  let seed = 42;
  const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
  const wines = [];
  for (let i = 0; i < 40; i++) {
    const [country, region] = REGIONS[i % REGIONS.length];
    wines.push({
      id: `f${i}`, name: `Vin fictif ${i}`, vintage: 2015 + (i % 9), color: COLORS[i % COLORS.length], stock: i % 3,
      producer: `Domaine ${i % 11}`, country, region, countryKey: normalizeKey(country), regionKey: normalizeKey(region),
      appellation: '', grapes: '', format: 'Bouteille', alcohol: null,
      apogeeStart: i % 4 === 0 ? 2026 : null, apogeeEnd: i % 4 === 0 ? 2032 : null,
      cuvee: '', classification: '', comments: '',
    });
  }
  const movements = [];
  for (let i = 0; i < 160; i++) {
    const w = wines[rnd(wines.length)];
    const isIn = rnd(3) === 0;
    movements.push({
      wineId: w.id, date: new Date(2024 + rnd(3), rnd(12), 1 + rnd(28)),
      qtyIn: isIn ? 1 + rnd(3) : 0, qtyOut: isIn ? 0 : 1,
      unitPrice: isIn ? 8 + rnd(30) : null, salePrice: null, currency: '€', occasion: '', supplier: '', comment: '',
    });
  }
  const slots = [];
  for (let r = 1; r <= 8; r++) for (let c = 1; c <= 6; c++) slots.push({ cellarName: 'Cave A', row: r, col: c, wineId: rnd(10) < 6 ? wines[rnd(wines.length)].id : null });
  for (let c = 1; c <= 12; c++) slots.push({ cellarName: 'Cave B', row: 1, col: c, wineId: rnd(10) < 8 ? wines[rnd(wines.length)].id : null });
  return { wines, movements, slots, cellarNames: ['Cave A', 'Cave B'], source: 'demo', warnings: [], loadedAt: new Date() };
}

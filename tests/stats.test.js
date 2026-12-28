// Tests de la feature stats : calculs (stats_calculator_test.dart, hors ce que couvre
// core.test.js), parts des camemberts (chart_slices_test.dart), création de plan.

import { test, eq, ok } from './harness.js';
import { normalizeKey, unknownLabel } from '../js/core/normalize.js';
import { wineColor, other } from '../js/core/palette.js';
import { computeStats } from '../js/domain/stats-calculator.js';
import { DateRange, StatsSelection } from '../js/domain/stats-selection.js';
import { slicesBySize, wineColorSlices, otherLabel } from '../js/features/stats/domain/chart-slices.js';
import { createPlanFromSelection } from '../js/features/stats/stats-screen.js';
import * as repos from '../js/core/repos.js';

const wine = (id, { country = '', region = '', stock = 0, color = '' } = {}) => ({
  id, name: `Vin ${id}`, vintage: null, color, stock, producer: '', country, region,
  countryKey: normalizeKey(country), regionKey: normalizeKey(region),
  appellation: '', grapes: '', format: '', alcohol: null, apogeeStart: null, apogeeEnd: null, cuvee: '', classification: '', comments: '',
});
const move = (wineId, date, { qIn = 0, qOut = 0 } = {}) => ({
  wineId, date, qtyIn: qIn, qtyOut: qOut, unitPrice: null, salePrice: null, currency: '', occasion: '', supplier: '', comment: '',
});
const slot = (cellarName, col, wineId = null) => ({ cellarName, row: 1, col, wineId });

const data = {
  wines: [
    wine('a', { country: 'France', region: 'Alsace', stock: 4, color: 'Blanc' }),
    wine('b', { country: 'France', region: 'Jura', stock: 1, color: 'Rosé' }),
    wine('c', { country: 'Italie', region: 'Puglia', color: 'Rouge' }),
    wine('d'), // sans pays ni région
  ],
  movements: [
    move('a', new Date(2025, 0, 10), { qIn: 6 }),
    move('a', new Date(2025, 2, 1), { qOut: 1 }),
    move('a', new Date(2025, 5, 1), { qOut: 1 }),
    move('b', new Date(2025, 1, 1), { qIn: 2 }),
    move('c', new Date(2025, 11, 31), { qOut: 3 }),
    move('d', new Date(2025, 4, 5), { qIn: 1 }),
    move('a', new Date(2024, 11, 31), { qIn: 99 }), // hors période
    move('a', new Date(2026, 0, 1), { qOut: 99 }), // hors période
  ],
  slots: [slot('Cave A', 1, 'a'), slot('Cave A', 2), slot('Cave A', 3), slot('Cave B', 1, 'b'), slot('Cave B', 2)],
  cellarNames: ['Cave A', 'Cave B'],
};
const range = new DateRange(new Date(2025, 0, 1), new Date(2025, 11, 31));

test('stats : entrées et sorties sur la période (bornes incluses)', () => {
  const r = computeStats({ data, range, cellars: new Set(['Cave A']) });
  eq([r.totalIn, r.totalOut], [9, 5]);
  eq([r.entries[0].wine.id, r.entries[0].qty], ['a', 6]);
  const exitA = r.exits.find((f) => f.wine.id === 'a');
  eq(exitA.qty, 2);
  eq(exitA.first.getTime(), new Date(2025, 2, 1).getTime());
  eq(exitA.last.getTime(), new Date(2025, 5, 1).getTime());
  eq(r.exits[0].wine.id, 'c', '3 > 2');
});

test('stats : répartition par pays puis région', () => {
  const r = computeStats({ data, range, cellars: new Set() });
  eq(r.inByCountry.map((c) => [c.label, c.qty]), [['France', 8], [unknownLabel, 1]]);
  eq(r.inByCountry[0].regions.map((x) => [x.region, x.qty]), [['Alsace', 6], ['Jura', 2]]);
  eq(r.outByCountry.map((c) => [c.label, c.qty]), [['Italie', 3], ['France', 2]]);
});

test('stats : répartition par couleur', () => {
  const r = computeStats({ data, range, cellars: new Set() });
  eq(r.inByColor.map((c) => [c.key, c.label, c.qty]), [['blanc', 'Blanc', 6], ['rose', 'Rosé', 2], ['', unknownLabel, 1]]);
  eq(r.outByColor.map((c) => [c.label, c.qty]), [['Rouge', 3], ['Blanc', 2]]);
});

test('stats : bilan par région avec stock', () => {
  const r = computeStats({ data, range, cellars: new Set() });
  const alsace = r.balances.find((b) => b.region === 'Alsace');
  eq([alsace.qtyIn, alsace.qtyOut, alsace.stock, alsace.net], [6, 2, 4, 4]);
  eq(r.balances[0].region, 'Puglia', 'plus de sorties');
});

test('stats : contenu actuel des caves sélectionnées', () => {
  const r = computeStats({ data, range, cellars: new Set(['Cave A', 'Cave B']) });
  eq(r.totalInCellar, 2);
  eq(r.cellarWines.map((c) => [c.wine.id, c.qty, c.cellars.join(',')]).sort(), [['a', 1, 'Cave A'], ['b', 1, 'Cave B']]);
  eq(r.cellarByColor.map((c) => c.label).sort(), ['Blanc', 'Rosé']);
  eq(r.cellarByCountry.map((c) => c.label), ['France']);
  eq(computeStats({ data, range, cellars: new Set(['Cave A']) }).cellarWines.map((c) => c.wine.id), ['a']);
});

test('stats : places libres des caves sélectionnées uniquement', () => {
  const r = computeStats({ data, range, cellars: new Set(['Cave A', 'Cave B']) });
  eq(r.cellars.map((c) => [c.name, c.slots, c.free]), [['Cave A', 3, 2], ['Cave B', 2, 1]]);
  eq(r.totalFree, 3);
  const onlyB = computeStats({ data, range, cellars: new Set(['Cave B']) });
  eq(onlyB.totalFree, 1);
  eq(onlyB.totalIn, 9, 'les mouvements restent globaux');
});

test('sélection : thisYear et caves inconnues ignorées', () => {
  const now = new Date(2026, 11, 5, 15, 30);
  const r = new StatsSelection({ preset: 'thisYear' }).range(now);
  ok(r.equals(new DateRange(new Date(2026, 0, 1), new Date(2026, 11, 5))));
  eq([...new StatsSelection({ cellars: ['A', 'Z'] }).effectiveCellars(['A', 'B'])], ['A']);
  eq(StatsSelection.fromJSON('pas du json').preset, 'last12Months');
});

test('parts : couleurs de vin, teinte fixe, ordre validé, muté en gris', () => {
  const slices = wineColorSlices([
    { key: 'blanc', label: 'Blanc', qty: 10 },
    { key: 'rouge', label: 'Rouge', qty: 5 },
    { key: 'orange', label: 'Orange', qty: 2 },
    { key: 'mute', label: 'Muté', qty: 1 },
    { key: 'rose', label: 'Rosé', qty: 3 },
    { key: 'effervescent', label: 'Effervescent', qty: 4 },
  ], false);
  eq(slices.map((s) => s.label), ['Rouge', 'Blanc', 'Rosé', 'Effervescent', 'Orange', 'Muté']);
  eq(slices[0].color, wineColor('rouge', false));
  eq(slices[4].color, wineColor('orange', false));
  eq(slices[5].color, other(false));
  eq(slices[5].secondary, null);
  const several = wineColorSlices([{ key: 'mute', label: 'Muté', qty: 1 }, { key: '', label: 'Non renseigné', qty: 2 }], false);
  eq(several.length, 1);
  eq([several[0].label, several[0].secondary, several[0].value], [otherLabel, 'Muté, Non renseigné', 3]);
});

test('parts : une par région, sans regroupement, de la plus grande à la plus petite', () => {
  const slices = slicesBySize(Array.from({ length: 20 }, (_, i) => ({ key: `r${i}`, label: `R${i}`, qty: i + 1 })), false);
  eq(slices.length, 20);
  ok(!slices.some((s) => s.label === otherLabel));
  eq(slices[0].label, 'R19');
  eq(slices.reduce((s, x) => s + x.value, 0), 210);
});

test('parts : jamais deux parts voisines identiques (anneau compris)', () => {
  for (const dark of [false, true]) {
    for (const n of [1, 2, 7, 8, 9, 16, 17, 25]) {
      const slices = slicesBySize(Array.from({ length: n }, (_, i) => ({ key: i, label: `R${i}`, qty: 100 - i })), dark);
      if (n > 1) for (let i = 0; i < n; i++) ok(slices[i].color !== slices[(i + 1) % n].color, `n=${n}, i=${i}`);
    }
  }
});

test('Préparer un achat : plan créé depuis la sélection', async () => {
  const sel = new StatsSelection({ preset: 'lastYear', cellars: ['Cave B', 'Cave A', 'Ancienne'] });
  const now = new Date(2026, 11, 5, 10, 0);
  const id = await createPlanFromSelection(sel, ['Cave B', 'Cave A', 'Cave C'], now);
  try {
    const p = await repos.plans.get(id);
    eq([p.name, p.periodStart, p.periodEnd, p.cellars, p.mode, p.totalOverride, p.targets],
      ['Plan du 5 déc. 2026', '2025-01-01', '2025-12-31', ['Cave A', 'Cave B'], 'replaceOutputs', null, []]);
    eq(p.createdAt, now.toISOString());
  } finally {
    await repos.deletePlan(id);
  }
});

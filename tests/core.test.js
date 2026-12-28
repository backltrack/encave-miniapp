// Tests du socle : normalisation, correspondance SDK → modèle Encave, stats, couleurs.

import { test, eq, ok } from './harness.js';
import { normalizeKey, parseApogee } from '../js/core/normalize.js';
import { loadFromSdk, loadDemo } from '../js/core/data.js';
import { StatsSelection, DateRange } from '../js/domain/stats-selection.js';
import { computeStats } from '../js/domain/stats-calculator.js';
import { computeColorStats, ColorCounts } from '../js/domain/color-split.js';
import { fakeSdk } from './fake-sdk.js';

test('normalizeKey : casse, accents, espaces', () => {
  eq(normalizeKey(' Brétagne  '), 'bretagne');
  eq(normalizeKey('Rosé'), 'rose');
  eq(normalizeKey('Cœur'), 'coeur');
});

test('parseApogee', () => {
  eq(parseApogee('2030'), [2030, 2030]);
  eq(parseApogee('2030/2026'), [2026, 2030]);
  eq(parseApogee(''), null);
});

test('loadFromSdk : vins, mouvements et emplacements', async () => {
  const d = await loadFromSdk(fakeSdk());
  eq(d.source, 'ploc');
  eq(d.wines.length, 3);
  const w = d.wines.find((x) => x.id === 'w1');
  eq([w.color, w.country, w.region, w.countryKey, w.regionKey, w.producer, w.format], ['Rouge', 'France', 'Bourgogne', 'france', 'bourgogne', 'Domaine A', 'Bouteille']);
  eq([w.apogeeStart, w.apogeeEnd], [2026, 2030]);
  const w2 = d.wines.find((x) => x.id === 'w2');
  eq([w2.country, w2.apogeeStart, w2.apogeeEnd], ['France', 2019, 2019], 'pays déduit de la région, apogée sans fin');
  eq(d.movements.length, 2, 'commande vide ignorée');
  eq(d.movements[0].qtyIn, 3);
  eq(d.slots.length, 3 + 4, 'rack avec emplacements + rack vide 2×2');
  const s = d.slots.find((x) => x.cellarName === 'Cave A' && x.row === 1 && x.col === 1);
  eq(s.wineId, 'w1', 'positions 1-based');
  eq(d.cellarNames, ['Cave A', 'Cave B']);
});

test('loadDemo : jeu de démonstration (vide) lisible', async () => {
  const d = await loadDemo();
  eq(d.source, 'demo');
  ok(Array.isArray(d.wines) && Array.isArray(d.movements) && Array.isArray(d.slots));
});

test('StatsSelection : périodes', () => {
  const now = new Date(2026, 11, 5);
  const r = new StatsSelection().range(now);
  eq([r.start.getFullYear(), r.start.getMonth(), r.start.getDate()], [2025, 11, 6]);
  const ly = new StatsSelection({ preset: 'lastYear' }).range(now);
  eq([ly.start.getMonth(), ly.end.getDate(), ly.end.getFullYear()], [0, 31, 2025]);
  const sel = StatsSelection.fromJSON(new StatsSelection({ preset: 'custom', customRange: new DateRange(new Date(2026, 0, 1), new Date(2026, 1, 1)), cellars: ['A'] }).toJSON());
  eq([sel.preset, [...sel.cellars], sel.range(now).end.getMonth()], ['custom', ['A'], 1]);
  eq([...sel.toggleCellar('B', ['A', 'B']).effectiveCellars(['A', 'B'])].length, 2);
  eq(sel.toggleCellar('B', ['A', 'B']).cellars, null, 'tout coché = toutes');
});

test('computeStats : entrées, sorties, places', async () => {
  const d = await loadFromSdk(fakeSdk());
  const st = computeStats({ data: d, range: new DateRange(new Date(2026, 0, 1), new Date(2026, 11, 31)), cellars: new Set(['Cave A']) });
  eq([st.totalIn, st.totalOut], [3, 1]);
  eq(st.cellars, [{ name: 'Cave A', slots: 3, occupied: 2, free: 1 }]);
  eq(st.totalInCellar, 2);
  eq(st.inByCountry[0].regions[0].region, 'Bourgogne');
  eq(st.balances[0].qtyOut, 1);
});

test('ColorCounts et computeColorStats', async () => {
  const c = new ColorCounts().add('rouge', 2).add('', 1).add('blanc', 1);
  eq([c.total, c.orderedKeys], [4, ['rouge', 'blanc', '']]);
  const d = await loadFromSdk(fakeSdk());
  const cs = computeColorStats({ data: d, range: new DateRange(new Date(2026, 0, 1), new Date(2026, 11, 31)), cellars: new Set(['Cave A']) });
  eq(cs.cellarTotal.total, 2);
  eq(cs.outputsTotal.get('blanc'), 1);
});

// Import des données de l'app Flutter (échantillon fictif produit par test/features/data_export_test.dart).

import { test, eq, ok } from './harness.js';
import { parseEncaveExport, applyEncaveImport } from '../js/core/encave-import.js';
import { clearStoreCache } from '../js/core/store.js';
import * as repos from '../js/core/repos.js';
import { loadStatsSelection } from '../js/shared/selection-bar.js';
import { decodeState } from '../js/features/history/domain/cellar-state.js';

const sample = () => fetch('./fixtures/encave-export.sample.json').then((r) => r.text());

test('import : refuse un texte qui n’est pas un export', () => {
  let msg = '';
  try { parseEncaveExport('{"a":1}'); } catch (e) { msg = e.message; }
  ok(msg.includes('export'), msg);
  try { parseEncaveExport('pas du json'); } catch (e) { msg = e.message; }
  ok(msg.includes('JSON'), msg);
});

test('import : conversion du format Flutter', async () => {
  const imp = parseEncaveExport(await sample());
  eq(imp.counts, { plans: 1, salons: 1, producers: 1, salonWines: 1, snapshots: 1, apogee: 1, settings: 2 });
  const p = imp.plans[0];
  eq([p.name, p.periodStart, p.periodEnd, p.cellars, p.mode], ['Plan fictif', '2025-12-06', '2026-12-05', ['Cave A'], 'manualRatios']);
  eq(p.targets[0], { countryKey: 'france', regionKey: 'alsace', country: 'France', region: 'Alsace', ratio: 40, computedMax: 4, adjustedMax: 5, colorSplit: { rouge: 2, blanc: 3 }, adjustedSplit: null });
  eq([imp.salons[0].date, imp.salons[0].planId], ['2026-11-28', 1]);
  eq([imp.producers[0].appellations, imp.producers[0].cultures, imp.producers[0].stand], [['Alsace Grand Cru'], ['Bio'], 'B12']);
  const w = imp.salonWines[0];
  eq([w.price, w.plannedQty, w.rating, w.favorite, w.purchased], [14.5, 6, 4, true, true]);
  eq(Object.keys(imp.apogee), ['salon:1']);
  eq(imp.settings['stats.chartMode'], 'donut');
  eq(imp.settings['stats.selection'].preset, 'lastYear');
});

test('import : enregistrement puis relecture par les features', async () => {
  const saved = Object.keys(localStorage).filter((k) => k.startsWith('encave.')).map((k) => [k, localStorage.getItem(k)]);
  try {
    await applyEncaveImport(parseEncaveExport(await sample()));
    clearStoreCache();
    eq((await repos.plans.all()).length, 1);
    eq((await repos.salons.get(1)).planId, 1);
    eq((await repos.salonWines.where((x) => x.purchased)).length, 1);
    const snap = (await repos.snapshots.all())[0];
    eq([snap.name, snap.salonId], ['Avant salon', 1]);
    const st = decodeState(await repos.getSnapshotPayload(snap.id));
    eq([st.wines.length, st.slots.length, st.slots[0].wineId], [1, 2, 'w1']);
    eq((await repos.getApogeeOverrides())['salon:1'].endYear, 2032);
    eq((await loadStatsSelection()).preset, 'lastYear');
    eq(await repos.plans.insert({ name: 'suivant' }), 2, 'les ids continuent après l’import');
  } finally {
    Object.keys(localStorage).filter((k) => k.startsWith('encave.')).forEach((k) => localStorage.removeItem(k));
    for (const [k, v] of saved) localStorage.setItem(k, v);
    clearStoreCache();
  }
});

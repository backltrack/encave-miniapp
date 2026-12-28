// Tests de la feature historique (port de history_test.dart).

import { test, eq, ok } from './harness.js';
import { normalizeKey } from '../js/core/normalize.js';
import * as repos from '../js/core/repos.js';
import { stateFromData, encodeState, decodeState, cellarNamesOf, compareCellarStates, deltaText } from '../js/features/history/domain/cellar-state.js';
import { createSnapshot, listSnapshots, updateSnapshot, deleteSnapshot } from '../js/features/history/data/history-repo.js';
import { compareLocation, currentStateId } from '../js/features/history/links.js';

const wine = (id, color, region, stock = 1) => ({
  id, name: `Vin ${id}`, vintage: null, color, stock, producer: '', country: 'France', region,
  countryKey: 'france', regionKey: normalizeKey(region), appellation: '', grapes: '', format: '', comments: '', cuvee: '', classification: '',
});
const slot = (cellarName, col, wineId = null) => ({ cellarName, row: 1, col, wineId });

const before = {
  wines: [wine('a', 'Rouge', 'Bordeaux', 2), wine('b', 'Blanc', 'Alsace'), wine('z', 'Rouge', 'Jura', 0) /* ni en stock ni rangé : ignoré */],
  movements: [],
  slots: [slot('Cave', 1, 'a'), slot('Cave', 2, 'a'), slot('Cave', 3, 'b'), slot('Cave', 4), slot('Commun', 1)],
};
const after = {
  wines: [wine('a', 'Rouge', 'Bordeaux'), wine('c', 'Blanc', 'Alsace', 2) /* nouveau */, wine('d', 'Effervescent', 'Champagne') /* autre cave */],
  movements: [],
  slots: [slot('Cave', 1, 'a'), slot('Cave', 2, 'c'), slot('Cave', 3, 'c'), slot('Cave', 4), slot('Commun', 1, 'd')],
};

test('historique : JSON aller-retour, vins en stock ou rangés seulement', () => {
  const s = stateFromData(before);
  eq(s.wines.map((w) => w.id), ['a', 'b']);
  for (const payload of [encodeState(s), JSON.stringify(encodeState(s))]) {
    const back = decodeState(payload);
    eq(back.wines.map((w) => [w.id, w.color, w.region, w.stock]), [['a', 'Rouge', 'Bordeaux', 2], ['b', 'Blanc', 'Alsace', 1]]);
    eq(back.slots.map((x) => [x.cellar, x.col, x.wineId]), [['Cave', 1, 'a'], ['Cave', 2, 'a'], ['Cave', 3, 'b'], ['Cave', 4, null], ['Commun', 1, null]]);
    eq(cellarNamesOf(back), ['Cave', 'Commun']);
  }
  eq(encodeState(s).wines[1], { id: 'b', name: 'Vin b', color: 'Blanc', country: 'France', region: 'Alsace', stock: 1 }, 'champs vides omis');
  eq(decodeState('pas du json'), { wines: [], slots: [] });
});

test('historique : comparaison (totaux, places, couleurs, régions, vins)', () => {
  const cmp = compareCellarStates(stateFromData(before), stateFromData(after), new Set(['Cave', 'Commun']));
  eq([cmp.before, cmp.after, cmp.delta], [3, 4, 1]);
  eq(cmp.cellars.map((c) => [c.name, c.freeBefore, c.freeAfter]), [['Cave', 1, 1], ['Commun', 1, 0]]);
  eq(cmp.byColor.map((r) => [r.label, r.before, r.after]), [['Blanc', 1, 2], ['Rouge', 2, 1], ['Effervescent', 0, 1]]);
  eq(cmp.byRegion.find((r) => r.label === 'Alsace').delta, 1);
  eq(cmp.byRegion.find((r) => r.label === 'Alsace').secondary, 'France');
  eq(cmp.entered.map((c) => [c.wine.id, c.before, c.after]), [['c', 0, 2], ['d', 0, 1]]);
  eq(cmp.left.map((c) => [c.wine.id, c.before, c.after]), [['a', 2, 1], ['b', 1, 0]]);
  eq(cmp.left[cmp.left.length - 1].wine.region, 'Alsace', 'le vin absent après garde ses infos d’avant');
});

test('historique : comparaison limitée aux caves choisies', () => {
  const cmp = compareCellarStates(stateFromData(before), stateFromData(after), new Set(['Cave']));
  eq([cmp.before, cmp.after], [3, 3]);
  eq(cmp.entered.map((c) => c.wine.id), ['c']);
});

test('historique : écart et liens', () => {
  eq([deltaText(3), deltaText(-2), deltaText(0)], ['+3', '−2', '=']);
  eq(compareLocation('4', currentStateId), '/historique/comparer?avant=4&apres=actuel');
});

test('historique : enregistrer, renommer, lien salon (perdu si le salon disparaît), supprimer', async () => {
  const salonId = await repos.salons.insert({ name: 'Salon des Vignerons', date: '2026-11-27', location: '', planId: null });
  let id = null;
  try {
    id = await createSnapshot({ name: 'Avant salon', state: stateFromData(before), salonId, importedAt: new Date(2026, 10, 20) });
    let mine = (await listSnapshots()).filter((s) => s.row.id === id);
    eq(mine.length, 1);
    eq([mine[0].row.name, mine[0].salonName, mine[0].bottles], ['Avant salon', 'Salon des Vignerons', 3]);
    ok(typeof mine[0].row.importedAt === 'string');

    await updateSnapshot(id, { name: 'Avant le salon' });
    await repos.deleteSalon(salonId);
    mine = (await listSnapshots()).filter((s) => s.row.id === id);
    eq([mine[0].row.name, mine[0].row.salonId, mine[0].salonName, mine[0].state.wines.length], ['Avant le salon', null, null, 2]);

    await deleteSnapshot(id);
    eq((await listSnapshots()).filter((s) => s.row.id === id).length, 0);
    eq(await repos.getSnapshotPayload(id), null, 'contenu supprimé');
    id = null;
  } finally {
    if (id != null) await deleteSnapshot(id);
    await repos.deleteSalon(salonId);
  }
});

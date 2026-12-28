// Tests de la feature salon (port de test/features/salon_test.dart et de la
// logique testable de salon_screens_test.dart).

import { test, eq, ok } from './harness.js';
import { normalizeKey } from '../js/core/normalize.js';
import * as repos from '../js/core/repos.js';
import {
  ProducerFilter, filterAndSortProducers, naturalCompare, appellationOptions, regionOptions, cultureOptions,
  uniqueTags, decodeTags, tagsOf,
} from '../js/features/salon/domain/producer-list.js';
import { computeSalonDashboard } from '../js/features/salon/domain/salon-dashboard.js';
import { computeShoppingList } from '../js/features/salon/domain/shopping-list.js';
import {
  loadSalonData, loadSalonList, createSalon, createProducer, createWine, setWinePurchased, deleteSalon,
} from '../js/features/salon/salon-repository.js';
import { parseFrDouble, salonKnownCultures } from '../js/features/salon/salon-providers.js';
import { routes } from '../js/features/salon/index.js';

const target = (region, computed, { adjusted = null, split = null } = {}) => ({
  countryKey: 'france', regionKey: region.toLowerCase(), country: 'France', region,
  ratio: null, computedMax: computed, adjustedMax: adjusted, colorSplit: split, adjustedSplit: null,
});

const producer = (id, region, { name = '', stand = '', tags = [], cultures = [] } = {}) => ({
  id, salonId: 1, producerName: name || `P${id}`, stand,
  country: region ? 'France' : '', region, countryKey: region ? 'france' : '', regionKey: normalizeKey(region),
  notes: '', appellations: tags, cultures,
});

let wid = 0;
const wine = (producerId, { qty = null, price = null, color = '', name = 'Vin', purchased = false } = {}) => ({
  id: wid++, producerId, name, color, plannedQty: qty, price, vintage: null, rating: null, favorite: false, notes: '', purchased,
});

test('salon : tableau de bord, vins notés et quantités par rapport au plan', () => {
  const d = computeSalonDashboard({
    targets: [target('Alsace', 6), target('Jura', 3, { adjusted: 2 }), target('Loire', 0)],
    producers: [producer(1, 'Alsace'), producer(2, 'Jura'), producer(3, 'Corse')],
    wines: [wine(1, { qty: 3, price: 12 }), wine(1, { qty: 2 }), wine(1), wine(2, { qty: 3, price: 20 }), wine(3, { qty: 1, price: 30 })],
  });
  eq(d.rows.map((r) => [r.region, r.max, r.wines, r.plannedQty]), [['Alsace', 6, 3, 5], ['Jura', 2, 1, 3], ['Corse', null, 1, 1]]);
  ok(d.rows[1].isOver, 'Jura en dépassement');
  eq(d.rows[0].budget, 36);
  eq([d.wines, d.plannedQty, d.planMax, d.budget, d.overRegions], [5, 9, 8, 36 + 60 + 30, 1]);
});

test('salon : tableau de bord, suivi par couleur', () => {
  const d = computeSalonDashboard({
    targets: [target('Alsace', 6, { split: { rouge: 1, blanc: 5 } })],
    producers: [producer(1, 'Alsace')],
    wines: [wine(1, { qty: 2, color: 'Rouge' }), wine(1, { qty: 3, color: 'Blanc' }), wine(1, { qty: 1, color: 'Rosé' })],
  });
  eq(d.rows.length, 1);
  const r = d.rows[0];
  const t = (k) => [r.color(k).qty, r.color(k).max, r.color(k).isOver];
  eq(t('rouge'), [2, 1, true]);
  eq(t('blanc'), [3, 5, false]);
  eq(t('rose'), [1, 0, true], 'couleur non prévue : 0');
  eq([...r.colors.keys()], ['rouge', 'blanc', 'rose']);
  ok(!r.isOver, '6 / 6 au total');
  eq(d.overRegions, 1, 'dépassement par couleur');
});

test('salon : région hors plan sans découpage, région sans libellé', () => {
  const d = computeSalonDashboard({
    targets: [], hasPlan: false,
    producers: [producer(1, '')],
    wines: [wine(1, { qty: 2, color: 'Rouge' })],
  });
  eq([d.rows[0].country, d.rows[0].region, d.rows[0].max, d.rows[0].color('rouge').max], ['—', 'Région non précisée', null, null]);
  eq([d.hasPlan, d.overRegions], [false, 0]);
});

test('salon : modes de culture, filtre et ordre des choix', () => {
  const list = [
    producer(1, 'Jura', { name: 'A', cultures: ['Bio', 'Biodynamie'] }),
    producer(2, 'Jura', { name: 'B', cultures: ['HVE'] }),
    producer(3, 'Jura', { name: 'C', cultures: ['Nature'] }),
    producer(4, 'Jura', { name: 'D' }),
  ];
  eq(cultureOptions(list).map((o) => o.label), ['HVE', 'Bio', 'Biodynamie', 'Nature']);
  const bio = filterAndSortProducers(list, 'name', new ProducerFilter({ cultureKeys: [normalizeKey('bio'), normalizeKey('HVE')] }));
  eq(bio.map((p) => p.producerName), ['A', 'B']);
  eq(salonKnownCultures({ producers: list }), ['HVE', 'Bio', 'Biodynamie', 'Nature']);
});

test('salon : liste d’achats par stand, seulement les bouteilles envisagées', () => {
  const producers = [
    producer(1, 'Jura', { name: 'Tissot', stand: 'C4' }),
    producer(2, 'Alsace', { name: 'Zind', stand: 'B12' }),
    producer(3, 'Alsace', { name: 'Agapé', stand: 'B2' }),
    producer(4, 'Loire', { name: 'Sans stand' }),
    producer(5, 'Loire', { name: 'Rien à acheter', stand: 'A1' }),
  ];
  const list = computeShoppingList({
    producers,
    wines: [
      wine(1, { name: 'Vin jaune', qty: 2, price: 45, purchased: true }),
      wine(2, { name: 'Riesling', qty: 3, price: 20 }),
      wine(2, { name: 'Pinot gris', qty: 1 }),
      wine(2, { name: 'Gewurz', qty: 0 }),
      wine(3, { name: 'Crémant', qty: 6, price: 12 }),
      wine(4, { name: 'Muscadet', qty: 1, price: 9 }),
      wine(5, { name: 'Noté seulement' }),
    ],
  });
  eq(list.stands.map((x) => x.producer.producerName), ['Agapé', 'Zind', 'Tissot', 'Sans stand']);
  eq(list.stands[1].wines.map((w) => w.name), ['Pinot gris', 'Riesling']);
  eq([list.bottles, list.boughtBottles], [13, 2]);
  eq([list.cost, list.boughtCost], [90 + 60 + 72 + 9, 90]);
  ok(list.stands[1].hasMissingPrice);
  ok(list.stands[2].done);
  eq(list.doneStands, 1);
});

const sample = [
  producer(1, 'Jura', { name: 'Tissot', stand: 'C4', tags: ['Vin jaune'] }),
  producer(2, 'Alsace', { name: 'Zind', stand: 'B12', tags: ['Riesling Grand Cru', 'Gewurztraminer'] }),
  producer(3, 'Alsace', { name: 'Agapé', stand: 'B2', tags: ['riesling grand cru'] }),
  producer(4, '', { name: 'Inconnu' }),
];
const names = (sort, f = new ProducerFilter()) => filterAndSortProducers(sample, sort, f).map((p) => p.producerName);

test('salon : tri par nom, région (vide en dernier), stand (ordre naturel)', () => {
  eq(names('name'), ['Agapé', 'Inconnu', 'Tissot', 'Zind']);
  eq(names('region'), ['Agapé', 'Zind', 'Tissot', 'Inconnu']);
  eq(names('stand'), ['Agapé', 'Zind', 'Tissot', 'Inconnu']);
  ok(naturalCompare('B2', 'B12') < 0);
  ok(naturalCompare('9', '10') < 0);
});

test('salon : filtres, « ou » dans un filtre, « et » entre filtres', () => {
  const riesling = normalizeKey('Riesling Grand Cru');
  eq(names('name', new ProducerFilter({ appellationKeys: [riesling] })), ['Agapé', 'Zind']);
  eq(names('name', new ProducerFilter({ regionKeys: ['jura', ''] })), ['Inconnu', 'Tissot']);
  eq(names('name', new ProducerFilter({ regionKeys: ['jura'], appellationKeys: [riesling] })), []);
  const f = new ProducerFilter({ regionKeys: ['jura'] });
  eq([f.count, f.isEmpty, new ProducerFilter().isEmpty], [1, false, true]);
});

test('salon : choix de filtres avec nombres, tags sans doublons', () => {
  eq(appellationOptions(sample).map((o) => [o.label, o.count]), [['Gewurztraminer', 1], ['Riesling Grand Cru', 2], ['Vin jaune', 1]]);
  eq(regionOptions(sample).map((o) => [o.label, o.count]), [['Alsace', 2], ['Jura', 1], ['Région non précisée', 1]]);
  eq(uniqueTags([' Côte Rôtie ', 'cote rotie', 'Cornas']), ['Côte Rôtie', 'Cornas']);
  eq(decodeTags('pas du json'), []);
  eq(tagsOf('["Bio"," HVE "]'), ['Bio', 'HVE']);
});

test('salon : prix saisi à la française', () => {
  eq([parseFrDouble('18,5'), parseFrDouble(' 1 200,50 '), parseFrDouble(''), parseFrDouble('abc')], [18.5, 1200.5, null, null]);
});

// --- Stockage et écrans (données de test dans le stockage local, nettoyées) ---

async function seed() {
  const planId = await repos.plans.insert({
    name: 'Plan salon (test)', periodStart: '2025-01-01', periodEnd: '2025-12-31', cellars: ['Cave'],
    mode: 'replaceOutputs', totalOverride: null, createdAt: new Date().toISOString(),
    targets: [target('Alsace', 6), target('Jura', 2), target('Loire', 4)],
  });
  const salonId = await createSalon({ name: 'Salon des Vignerons', date: '2026-11-27', location: 'Paris', planId });
  const p = (name, region, stand, tags = []) => createProducer(salonId, { name, stand, country: 'France', region, notes: '', appellations: tags, cultures: [] });
  const alsace = await p('Domaine Zind', 'Alsace', 'B12', ['Riesling Grand Cru']);
  const jura = await p('Domaine Tissot', 'Jura', 'C4', ['Vin jaune']);
  await p('Agapé', 'Alsace', 'B2', ['Riesling Grand Cru']);
  await createWine(alsace, { name: 'Riesling Grand Cru', vintage: 2022, color: 'Blanc', price: 24.5, plannedQty: 3, rating: 4, favorite: true, notes: '' });
  const vj = await createWine(jura, { name: 'Vin jaune', vintage: null, color: '', price: 45, plannedQty: 3, rating: null, favorite: false, notes: '' });
  return { planId, salonId, alsace, jura, vj };
}

async function cleanup(s) {
  await deleteSalon(s.salonId);
  await repos.deletePlan(s.planId);
}

function fakeCtx(path, params, state = {}) {
  const ctx = { params, query: {}, data: { wines: [], movements: [], slots: [], cellarNames: [] }, state, path, refreshed: 0, navigated: null };
  ctx.refresh = () => { ctx.refreshed++; };
  ctx.navigate = (p) => { ctx.navigated = p; };
  ctx.replace = ctx.navigate;
  ctx.back = () => {};
  return ctx;
}
const render = (path, ctx) => routes.find((r) => r.path === path).render(ctx);
const texts = (node) => node.textContent;

test('salon : stockage, liste, données du salon et suppression en cascade', async () => {
  const s = await seed();
  try {
    const data = await loadSalonData(s.salonId);
    eq([data.plan.name, data.targets.length, data.producers.length, data.winesOf(s.alsace).length], ['Plan salon (test)', 3, 3, 1]);
    eq(data.producers.map((p) => p.producerName), ['Agapé', 'Domaine Tissot', 'Domaine Zind']);
    eq(data.producer(s.alsace).regionKey, 'alsace');
    const item = (await loadSalonList()).find((i) => i.salon.id === s.salonId);
    eq([item.planName, item.wines], ['Plan salon (test)', 2]);
    await setWinePurchased(s.vj, true);
    eq((await repos.salonWines.get(s.vj)).purchased, true);
  } finally {
    await cleanup(s);
  }
  eq(await loadSalonData(s.salonId), null);
  eq((await repos.producers.where((p) => p.salonId === s.salonId)).length, 0);
  eq((await repos.salonWines.where((w) => w.producerId === s.alsace || w.producerId === s.jura)).length, 0);
});

test('salon : supprimer le plan garde le salon', async () => {
  const planId = await repos.plans.insert({ name: 'Plan (test)', targets: [], createdAt: new Date().toISOString() });
  const salonId = await createSalon({ name: 'Salon', date: '2026-01-01', location: '', planId });
  await repos.deletePlan(planId);
  const d = await loadSalonData(salonId);
  eq([d.salon.planId, d.plan], [null, null]);
  await deleteSalon(salonId);
});

test('salon : écran de suivi par région', async () => {
  const s = await seed();
  try {
    const node = await render('/salons/:id', fakeCtx(`/salons/${s.salonId}`, { id: String(s.salonId) }));
    const t = texts(node);
    for (const want of ['Salon des Vignerons', 'Vins notés', '6 / 12', '3 / 6', '3 / 2', '1 de trop', 'au-delà du maximum', 'Plan : Plan salon (test)', '27 novembre 2026', 'Régions du plan']) {
      ok(t.includes(want), `« ${want} » absent`);
    }
  } finally {
    await cleanup(s);
  }
});

test('salon : onglet producteurs, tri par stand et filtre par appellation', async () => {
  const s = await seed();
  try {
    const state = { tab: 'producteurs' };
    let node = await render('/salons/:id', fakeCtx(`/salons/${s.salonId}`, { id: String(s.salonId) }, state));
    let t = texts(node);
    ok(t.includes('Domaine Zind') && t.includes('Stand B12') && t.includes('Recherché : Riesling Grand Cru'), 'liste des producteurs');
    state.producerSort = 'stand';
    node = await render('/salons/:id', fakeCtx(`/salons/${s.salonId}`, { id: String(s.salonId) }, state));
    t = texts(node);
    ok(t.indexOf('Agapé') < t.indexOf('Domaine Zind') && t.indexOf('Domaine Zind') < t.indexOf('Domaine Tissot'), 'B2 < B12 < C4');
    state.producerFilter = new ProducerFilter({ appellationKeys: [normalizeKey('Vin jaune')] });
    node = await render('/salons/:id', fakeCtx(`/salons/${s.salonId}`, { id: String(s.salonId) }, state));
    t = texts(node);
    ok(t.includes('1 / 3 producteurs') && t.includes('Domaine Tissot') && !t.includes('Domaine Zind'), 'filtre Vin jaune');
    ok(t.includes('Appellation (1)') && t.includes('Effacer les filtres'));
  } finally {
    await cleanup(s);
  }
});

test('salon : onglet achats, tournée par stand et case « acheté »', async () => {
  const s = await seed();
  try {
    const state = { tab: 'achats' };
    const ctx = fakeCtx(`/salons/${s.salonId}`, { id: String(s.salonId) }, state);
    let node = await render('/salons/:id', ctx);
    let t = texts(node);
    ok(!t.includes('Agapé'), 'aucun vin à acheter chez Agapé');
    ok(t.indexOf('Domaine Zind') < t.indexOf('Domaine Tissot'), 'B12 < C4');
    ok(t.includes('0 / 6 bouteilles achetées'));
    await setWinePurchased(s.vj, true);
    node = await render('/salons/:id', ctx);
    t = texts(node);
    ok(t.includes('3 / 6 bouteilles achetées') && t.includes('Terminé'));
    state.hideDoneStands = true;
    node = await render('/salons/:id', ctx);
    t = texts(node);
    ok(!t.includes('Domaine Tissot') && t.includes('Domaine Zind'), 'stand terminé masqué');
  } finally {
    await cleanup(s);
  }
});

test('salon : fiche producteur et liste des salons', async () => {
  const s = await seed();
  try {
    const node = await render('/salons/:id/producteurs/:pid', fakeCtx('', { id: String(s.salonId), pid: String(s.alsace) }));
    const t = texts(node);
    ok(t.includes('Domaine Zind') && t.includes('Riesling Grand Cru') && t.includes('×3') && t.includes('Vins notés (1)'));
    ok(t.includes('2022 · Blanc · 24,50'), 'détails du vin');
    const list = texts(await render('/salons', fakeCtx('/salons', {})));
    ok(list.includes('Salon des Vignerons') && list.includes('Paris · Plan salon (test) · 2 vins notés'), 'liste des salons');
    const gone = texts(await render('/salons/:id/producteurs/:pid', fakeCtx('', { id: String(s.salonId), pid: '999999' })));
    ok(gone.includes('Producteur supprimé'));
  } finally {
    await cleanup(s);
  }
});

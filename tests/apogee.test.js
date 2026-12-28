// Tests de la feature apogee (port de test/features/apogee_test.dart) + service.

import { test, eq, ok } from './harness.js';
import { normalizeKey, parseApogee } from '../js/core/normalize.js';
import {
  ApogeeSource, WineFacts, decodeRules, encodeRules, estimateApogee, learnHabits, Habits, offsetsLabel,
} from '../js/features/apogee/domain/apogee-estimator.js';
import { defaultApogeeRules } from '../js/features/apogee/domain/default-rules.js';
import { apogeeItems, estimateSalonWineApogee, loadApogeeTools, purchaseYearsOf } from '../js/features/apogee/apogee-service.js';

const wine = (id, color, region, { vintage = null, from = null, to = null, name = '' } = {}) => ({
  id, name: name || `Vin ${id}`, vintage, color, stock: 1, producer: '', country: 'France', region,
  countryKey: 'france', regionKey: normalizeKey(region), appellation: '', grapes: '', format: '', comments: '',
  apogeeStart: from, apogeeEnd: to, cuvee: '', classification: '',
});

const estimate = (f, habits = new Habits()) =>
  estimateApogee(f, { rules: defaultApogeeRules(), habits, currentYear: 2026 });

const facts = (o) => new WineFacts(o);

test('apogée PLOC : formats lus', () => {
  eq(parseApogee('2026/2030'), [2026, 2030]);
  eq(parseApogee('2030'), [2030, 2030]);
  eq(parseApogee('2031-2027'), [2027, 2031]);
  eq(parseApogee(''), null);
  eq(parseApogee('bientôt'), null);
});

test('règle à mots-clés prioritaire (Grand Cru d’Alsace)', () => {
  const e = estimate(facts({ name: 'Zind Riesling', color: 'Blanc', region: 'Alsace', classification: 'Grand Cru', vintage: 2022 }));
  eq([e.start, e.end], [2026, 2037]);
  ok(e.reason.includes('Alsace Grand Cru'), e.reason);
  eq(e.baseNote, 'millésime 2022');
});

test('règle de région, puis de couleur', () => {
  eq(estimate(facts({ name: 'X', color: 'Rouge', region: 'Beaujolais', vintage: 2023 })).window, '2024 – 2028');
  const generic = estimate(facts({ name: 'X', color: 'Rouge', region: 'Inconnue', vintage: 2020 }));
  eq(generic.window, '2022 – 2028');
  ok(generic.reason.includes('Rouge'));
});

test('crus du Beaujolais repérés dans le nom', () => {
  const e = estimate(facts({ name: 'Domaine Fictif Morgon', color: 'Rouge', region: 'Beaujolais', vintage: 2023 }));
  eq([e.start, e.end], [2025, 2033]);
});

test('habitudes : apprises, prioritaires sur une règle de région', () => {
  const habits = learnHabits([
    wine('1', 'Blanc', 'Alsace', { vintage: 2020, from: 2021, to: 2023 }),
    wine('2', 'Blanc', 'Alsace', { vintage: 2019, from: 2020, to: 2024 }),
    wine('3', 'Blanc', 'Alsace', { vintage: 2021, from: 2022, to: 2024 }),
    wine('4', 'Rouge', 'Jura', { vintage: 2020, from: 2022, to: 2026 }),
    wine('5', 'Blanc', 'Alsace', { vintage: 2021 }), // sans apogée : ignoré
  ]);
  const h = habits.byRegionColor.get('alsace|blanc');
  eq([h.count, h.from, h.to], [3, 1, 3]);
  const e = estimate(facts({ name: 'Muscat', color: 'Blanc', region: 'Alsace', vintage: 2024 }), habits);
  eq([e.start, e.end], [2025, 2027]);
  eq(e.source, ApogeeSource.habit);
  ok(e.reason.includes('3 vins'));
  ok(e.alternatives.join('').includes('Alsace blanc'));
  // Jura rouge : 1 seul exemple, pas assez → règle.
  eq(habits.forRegionColor(facts({ name: 'x', color: 'Rouge', region: 'Jura', vintage: 2020 })), null);
});

test('habitudes : médiane paire arrondie, saisies aberrantes ignorées', () => {
  const habits = learnHabits([
    wine('1', 'Rouge', 'Jura', { vintage: 2020, from: 2021, to: 2025 }),
    wine('2', 'Rouge', 'Jura', { vintage: 2020, from: 2022, to: 2026 }),
    wine('3', 'Rouge', 'Jura', { vintage: 2020, from: 2017, to: 2026 }), // −3 : aberrant
  ]);
  const h = habits.byColor.get('rouge');
  eq([h.count, h.from, h.to], [2, 2, 6], 'médiane (1+2)/2 = 1,5 → 2');
  eq(habits.usable.length, 0);
});

test('sans millésime : base = année d’achat, sinon cette année', () => {
  const e = estimate(facts({ name: 'Crémant d’Alsace', color: 'Effervescent', region: 'Alsace', purchaseYear: 2025 }));
  eq([e.start, e.end], [2025, 2028]);
  ok(e.baseNote.includes('achat (2025)'));
  eq(e.plocText, '2025/2028');
  const none = estimate(facts({ name: 'x', color: '', region: '', purchaseYear: null }));
  eq(none.source, ApogeeSource.fallback);
  eq([none.start, none.end], [2026, 2030]);
});

test('règles : JSON aller-retour', () => {
  const rules = defaultApogeeRules();
  const back = decodeRules(JSON.parse(JSON.stringify(encodeRules(rules))));
  eq(back.length, rules.length);
  eq(back[0].toJSON(), rules[0].toJSON());
  eq(back.map((r) => r.toJSON()), rules.map((r) => r.toJSON()));
  eq(decodeRules('pas du json'), null);
  eq(decodeRules([{ id: 1 }]), null);
  eq(decodeRules(JSON.stringify(encodeRules(rules))).length, rules.length, 'texte JSON accepté');
});

test('mots-clés : mots entiers seulement', () => {
  // « Fleuriet » (producteur de Menetou-Salon) n'est pas un Fleurie.
  const e = estimate(facts({ name: 'Domaine Bernard Fleuriet Menetou-Salon', color: 'Rouge', region: 'Vallée de la Loire', vintage: 2018 }));
  ok(e.reason.includes('Loire rouge'), e.reason);
  // « Moulin-à-Vent » écrit avec accents et tirets est bien reconnu.
  const m = estimate(facts({ name: 'Moulin-à-Vent Les Thorins', color: 'Rouge', region: 'Beaujolais', vintage: 2020 }));
  ok(m.reason.includes('Crus du Beaujolais'), m.reason);
});

test('offsetsLabel', () => {
  eq(offsetsLabel(2, 6), '+2 à +6 ans');
  eq(offsetsLabel(3, 3), '+3 ans');
  eq(offsetsLabel(-1, 2), '-1 à +2 ans');
});

test('service : années d’achat, vins à estimer, apogée d’un vin du salon', async () => {
  const data = {
    wines: [
      wine('a', 'Rouge', 'Bordeaux', { vintage: 2020 }),
      { ...wine('b', 'Blanc', 'Alsace', { vintage: 2020, from: 2022, to: 2025 }) },
      { ...wine('c', 'Rouge', 'Jura'), stock: 0 },
      { ...wine('d', 'Effervescent', 'Champagne'), name: 'Brut' },
    ],
    movements: [
      { wineId: 'd', date: new Date(2024, 2, 1), qtyIn: 2, qtyOut: 0 },
      { wineId: 'd', date: new Date(2022, 2, 1), qtyIn: 1, qtyOut: 0 },
      { wineId: 'd', date: new Date(2020, 2, 1), qtyIn: 0, qtyOut: 1 },
    ],
  };
  eq(purchaseYearsOf(data).get('d'), 2022);
  const tools = await loadApogeeTools(data);
  const items = apogeeItems(data, tools);
  eq(items.map((i) => i.wine.id), ['d', 'a'], 'en stock sans apogée, par nom');
  eq(items[0].estimate.baseNote, 'sans millésime : prêt à boire dès l’achat (2022)');
  const r = await estimateSalonWineApogee(data, { id: 1, name: 'Riesling', color: 'Blanc', vintage: 2023 }, { region: 'Alsace', country: 'France', salonId: -1 });
  eq([r.start, r.end, r.window], [2024, 2029, '2024 – 2029']);
  ok(r.explanation.includes('Alsace blanc') && r.explanation.includes('millésime 2023'), r.explanation);
  eq(await estimateSalonWineApogee(data, null, null), null);
});

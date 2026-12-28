// Tests de la feature plan : port de test/features/plan_calculator_test.dart
// et de la logique de test/features/plan_editor_test.dart.

import { test, eq, ok } from './harness.js';
import { ColorCounts, computeRegionMix } from '../js/domain/color-split.js';
import { StatsSelection } from '../js/domain/stats-selection.js';
import { fixtureData } from './fixture-data.js';
import * as repos from '../js/core/repos.js';
import {
  largestRemainder, computePlan, splitColors, stableRegionOrder, regionInput,
  decodeSplit, encodeSplit, targetsFromRows, inputFromTarget, inputsFromPlan, modeLabel,
} from '../js/features/plan/domain/plan-calculator.js';
import {
  setAdjusted, setColor, setRatio, addRegion, clearRegion, planWithTargets, viewOfPlan, newPlanDoc,
} from '../js/features/plan/domain/plan-draft.js';
import { planEditorScreen, fmtPct, parseFrDouble, modeHint, totalText } from '../js/features/plan/plan-editor-screen.js';
import { routes } from '../js/features/plan/index.js';

const rid = (region) => `france|${region.toLowerCase()}`;
const bal = (region, { out = 0, stock = 0, qIn = 0 } = {}) =>
  ({ id: rid(region), country: 'France', region, qtyIn: qIn, qtyOut: out, stock });
const input = (region, { ratio = null, adjusted = null, adjustedSplit = null } = {}) =>
  regionInput({ id: rid(region), country: 'France', region, ratio, adjusted, adjustedSplit });

/** Données couleur (forme de computeColorStats). */
function colorStats({ outputs = new Map(), cellar = new Map(), cellarTotal = new ColorCounts(), outputsTotal = new ColorCounts() }) {
  const E = new ColorCounts();
  return { outputs, cellar, cellarTotal, outputsTotal, outputsOf: (id) => outputs.get(id) ?? E, cellarOf: (id) => cellar.get(id) ?? E };
}

// --- plus fort reste ---------------------------------------------------------

test('plan · plus fort reste : somme exacte', () => {
  const r = largestRemainder([3, 3, 3], 10);
  eq(r.reduce((a, b) => a + b), 10);
  eq(r, [4, 3, 3]);
});

test('plan · plus fort reste : proportions', () => {
  eq(largestRemainder([50, 30, 20], 10), [5, 3, 2]);
  eq(largestRemainder([2, 1], 7), [5, 2]);
});

test('plan · plus fort reste : poids nuls', () => {
  eq(largestRemainder([0, 0], 5), [0, 0]);
  eq(largestRemainder([1, 0], 5), [5, 0]);
  eq(largestRemainder([1, 1], 0), [0, 0]);
});

// --- calcul du plan ------------------------------------------------------------

const balances = [
  bal('Alsace', { out: 6, stock: 4 }),
  bal('Jura', { out: 3, stock: 1 }),
  bal('Bordeaux', { out: 1 }),
  bal('Loire', { stock: 2 }), // pas de sortie
  bal('Savoie', { qIn: 2 }), // ni sortie ni stock : pas de ligne
];

test('plan · remplacer les sorties', () => {
  const p = computePlan({ mode: 'replaceOutputs', total: 20, balances, inputs: [] });
  eq(p.rows.map((r) => [r.region, r.computed]), [['Alsace', 12], ['Jura', 6], ['Bordeaux', 2], ['Loire', 0]]);
  eq(p.planned, 20);
  eq(p.unallocated, 0);
});

test('plan · ajustement manuel prioritaire', () => {
  const p = computePlan({ mode: 'replaceOutputs', total: 20, balances, inputs: [input('Jura', { adjusted: 1 })] });
  const jura = p.rows.find((r) => r.region === 'Jura');
  eq([jura.computed, jura.finalMax], [6, 1]);
  eq(p.planned, 15);
  eq(p.remaining, 5);
});

test('plan · ratios manuels avec part non affectée et nouvelle région', () => {
  const p = computePlan({
    mode: 'manualRatios', total: 20, balances,
    inputs: [input('Alsace', { ratio: 50 }), input('Corse', { ratio: 25 })], // Corse absente des données
  });
  const byRegion = Object.fromEntries(p.rows.map((r) => [r.region, r.computed]));
  eq(byRegion.Alsace, 10);
  eq(byRegion.Corse, 5);
  eq(byRegion.Jura, 0);
  eq(p.unallocated, 5);
  eq(p.ratioSum, 75);
});

test('plan · ratios > 100 % ramenés à 100', () => {
  const p = computePlan({ mode: 'manualRatios', total: 10, balances, inputs: [input('Alsace', { ratio: 100 }), input('Jura', { ratio: 100 })] });
  eq(p.planned, 10);
  eq(p.unallocated, 0);
});

// --- couleurs -------------------------------------------------------------------

test('plan · répartition : première source avec une couleur du plan', () => {
  eq(splitColors(6, [
    new ColorCounts({ '': 4 }), // sorties de la région : couleur inconnue
    new ColorCounts({ rouge: 1, blanc: 2, effervescent: 3 }),
  ]), { rouge: 1, blanc: 2, effervescent: 3 });
  eq(splitColors(5, []), { rouge: 3, blanc: 2 });
  eq(splitColors(0, [new ColorCounts({ rouge: 3 })]), {});
});

const colors = colorStats({
  outputs: new Map([[rid('Alsace'), new ColorCounts({ rouge: 1, blanc: 4, effervescent: 1 })]]),
  cellar: new Map([[rid('Jura'), new ColorCounts({ rouge: 1, blanc: 1 })]]),
  cellarTotal: new ColorCounts({ rouge: 10, blanc: 5 }),
  outputsTotal: new ColorCounts({ rouge: 4, blanc: 6 }),
});

test('plan · couleurs par région, d’après les sorties puis la cave', () => {
  const p = computePlan({ mode: 'replaceOutputs', total: 20, balances, inputs: [], colors });
  const alsace = p.rows.find((r) => r.region === 'Alsace');
  eq(alsace.finalMax, 12);
  eq(alsace.split, { rouge: 2, blanc: 8, effervescent: 2 });
  const jura = p.rows.find((r) => r.region === 'Jura');
  eq(jura.split, { rouge: 3, blanc: 3 });
  eq(p.plannedByColor.total, p.planned);
});

test('plan · répartition manuelle conservée tant que la somme correspond', () => {
  const plan = (split, adjusted) => computePlan({
    mode: 'replaceOutputs', total: 20, balances, colors,
    inputs: [input('Alsace', { adjusted, adjustedSplit: split })],
  });
  const manual = plan({ rouge: 4, orange: 3 }, 7).rows.find((r) => r.region === 'Alsace');
  eq([manual.finalMax, manual.colorsAdjusted], [7, true]);
  eq(manual.split, { rouge: 4, orange: 3 });
  // Somme incohérente (ex. maximum changé) : répartition recalculée.
  const stale = plan({ rouge: 4, orange: 3 }, 9).rows.find((r) => r.region === 'Alsace');
  eq(stale.colorsAdjusted, false);
  eq(Object.values(stale.split).reduce((s, v) => s + v, 0), 9);
});

test('plan · JSON de répartition', () => {
  eq(decodeSplit(encodeSplit({ rouge: 2, mute: 1 })), { rouge: 2, mute: 1 });
  eq(decodeSplit('{"rouge":0,"blanc":3}'), { blanc: 3 });
  eq(decodeSplit(null), null);
  eq(decodeSplit('pas du json'), null);
});

test('plan · régions avant / après achat', () => {
  const alsace = rid('Alsace'), jura = rid('Jura'), corse = rid('Corse');
  const mix = computeRegionMix({
    cellar: new Map([[alsace, new ColorCounts({ rouge: 1, blanc: 4, '': 1 })], [jura, new ColorCounts({ blanc: 2 })]]),
    planned: new Map([[jura, 6], [corse, 1]]),
    labels: new Map([[alsace, ['France', 'Alsace']], [jura, ['France', 'Jura']], [corse, ['France', 'Corse']]]),
  });
  eq(mix.map((m) => [m.region, m.today, m.after]), [['Jura', 2, 8], ['Alsace', 6, 6], ['Corse', 0, 1]]);
});

test('plan · ordre et couleurs des régions : fixes quand on ajoute des bouteilles', () => {
  const alsace = rid('Alsace'), jura = rid('Jura'), corse = rid('Corse');
  const cs = colorStats({
    cellar: new Map([[jura, new ColorCounts({ blanc: 1 })], [alsace, new ColorCounts({ blanc: 3 })]]),
    cellarTotal: new ColorCounts({ blanc: 4 }),
  });
  const stats = { balances: [bal('Alsace', { stock: 4 }), bal('Jura', { stock: 1 }), bal('Corse')] };
  const orderFor = (inputs) => stableRegionOrder(cs, stats,
    computePlan({ mode: 'replaceOutputs', total: 10, balances: stats.balances, inputs, colors: cs }));
  const before = orderFor([]);
  // Corse passe à 9 bouteilles prévues : l'ordre ne dépend que de la cave.
  const after = orderFor([input('Corse', { adjusted: 9 })]);
  eq(before.slice(0, 2), [alsace, jura]);
  eq(after.slice(0, 2), [alsace, jura]);
  eq(after.indexOf(corse), before.includes(corse) ? before.indexOf(corse) : after.length - 1);
});

// --- enregistrement et éditions ------------------------------------------------------

test('plan · targets : schéma enregistré et saisies relues', () => {
  const p = computePlan({
    mode: 'replaceOutputs', total: 20, balances, colors,
    inputs: [input('Alsace', { adjusted: 7, adjustedSplit: { rouge: 4, orange: 3 } }), input('Corse', { ratio: 0 })],
  });
  const targets = targetsFromRows(p.rows);
  const alsace = targets.find((t) => t.regionKey === 'alsace');
  eq(Object.keys(alsace), ['countryKey', 'regionKey', 'country', 'region', 'ratio', 'computedMax', 'adjustedMax', 'colorSplit', 'adjustedSplit']);
  eq([alsace.countryKey, alsace.computedMax, alsace.adjustedMax, alsace.colorSplit, alsace.adjustedSplit], ['france', 12, 7, { rouge: 4, orange: 3 }, { rouge: 4, orange: 3 }]);
  const jura = targets.find((t) => t.regionKey === 'jura');
  eq([jura.ratio, jura.adjustedMax, jura.adjustedSplit], [null, null, null]);
  eq(inputFromTarget(jura), null, 'ligne sans saisie');
  const corse = inputFromTarget(targets.find((t) => t.regionKey === 'corse'));
  eq([corse.id, corse.ratio], ['france|corse', 0], 'région ajoutée gardée par son ratio 0');
  eq(inputsFromPlan({ targets }).size, 2);
});

test('plan · éditions : maximum, couleurs, ratio, ajout et retrait', () => {
  const rows = (inputs) => computePlan({ mode: 'replaceOutputs', total: 20, balances, inputs: [...inputs.values()], colors }).rows;
  const row = (inputs, region) => rows(inputs).find((r) => r.region === region);
  let inputs = new Map();
  inputs = setAdjusted(inputs, row(inputs, 'Alsace'), 13);
  eq(row(inputs, 'Alsace').finalMax, 13);
  eq(row(inputs, 'Alsace').colorsAdjusted, false, 'couleurs recalculées');
  inputs = setAdjusted(inputs, row(inputs, 'Alsace'), -3);
  eq(row(inputs, 'Alsace').finalMax, 0, 'jamais négatif');
  inputs = setAdjusted(inputs, row(inputs, 'Alsace'), null);
  eq(inputs.size, 0, 'saisie vide retirée');
  // Rouge + 1 : le maximum suit la somme des couleurs.
  const before = row(inputs, 'Alsace');
  inputs = setColor(inputs, before, 'rouge', before.split.rouge + 1);
  const after = row(inputs, 'Alsace');
  eq([after.finalMax, after.split.rouge, after.colorsAdjusted], [before.finalMax + 1, before.split.rouge + 1, true]);
  inputs = setColor(inputs, after, 'effervescent', 1);
  eq(row(inputs, 'Alsace').split.effervescent, 1);
  inputs = setColor(inputs, row(inputs, 'Alsace'), 'effervescent', 0);
  ok(!('effervescent' in row(inputs, 'Alsace').split), 'couleur à 0 retirée');
  inputs = setRatio(inputs, row(inputs, 'Jura'), 60);
  eq(inputs.get(rid('Jura')).ratio, 60);
  inputs = setRatio(inputs, row(inputs, 'Jura'), null);
  ok(!inputs.has(rid('Jura')));
  inputs = addRegion(inputs, input('Corse'));
  eq([inputs.get(rid('Corse')).ratio, row(inputs, 'Corse').finalMax], [0, 0]);
  eq(addRegion(inputs, input('Corse', { ratio: 5 })).get(rid('Corse')).ratio, 0, 'déjà présente : inchangée');
  inputs = clearRegion(inputs, row(inputs, 'Corse'));
  ok(!rows(inputs).some((r) => r.region === 'Corse'));
});

test('plan · textes de l’éditeur', () => {
  eq([fmtPct(0), fmtPct(60), fmtPct(12.5)], ['0 %', '60 %', '12,5 %']);
  eq([parseFrDouble(' 12,5 '), parseFrDouble(''), parseFrDouble('abc'), parseFrDouble('1 000')], [12.5, null, null, 1000]);
  eq(totalText({ planned: 5, total: 8 }), 'Prévu : 5 / 8 · reste 3');
  eq(totalText({ planned: 8, total: 8 }), 'Prévu : 8 / 8');
  eq(totalText({ planned: 10, total: 8 }), 'Prévu : 10 / 8 · 2 de trop');
  const manual = computePlan({ mode: 'manualRatios', total: 20, balances, inputs: [input('Alsace', { ratio: 60 })] });
  eq(modeHint(manual, { totalOut: 10 }), 'Ratios saisis : 60 % · 8 bouteille(s) non affectée(s). Touchez un % pour le modifier.');
  eq(modeHint({ mode: 'replaceOutputs' }, { totalOut: 0 }).startsWith('Aucune sortie'), true);
  eq(modeLabel('manualRatios'), 'Ratios manuels');
  eq(routes.map((r) => r.path), ['/plans', '/plans/:id']);
});

test('plan · nouveau plan depuis la sélection des stats', () => {
  const sel = new StatsSelection({ preset: 'lastYear', cellars: ['B', 'A', 'Z'] });
  const doc = newPlanDoc({ selection: sel, cellarNames: ['A', 'B', 'C'], now: new Date(2026, 11, 5) });
  eq([doc.periodStart, doc.periodEnd, doc.cellars, doc.mode, doc.totalOverride, doc.targets], ['2025-01-01', '2025-12-31', ['A', 'B'], 'replaceOutputs', null, []]);
  ok(doc.name.startsWith('Plan du 5 déc'), doc.name);
});

// --- scénario de l'éditeur (comme plan_editor_test.dart) -------------------------

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, msg, tries = 100) {
  for (let i = 0; i < tries; i++) {
    const v = await cond();
    if (v) return v;
    await wait(20);
  }
  throw new Error('délai dépassé : ' + msg);
}
const text = (el) => el.textContent;
const byLabel = (root, label) => [...root.querySelectorAll(`[aria-label="${label}"]`)];
const byText = (root, sel, t) => [...root.querySelectorAll(sel)].filter((e) => e.textContent.trim() === t);

test('plan · éditeur : affichage, enregistrement, ajustements, ratios', async () => {
  const data = fixtureData();
  const id = await repos.plans.insert({
    name: 'Salon test', periodStart: '2020-01-01', periodEnd: '2030-01-01', cellars: [...data.cellarNames],
    mode: 'replaceOutputs', totalOverride: null, createdAt: new Date().toISOString(), targets: [],
  });
  const box = document.createElement('div');
  document.body.appendChild(box);
  const ctx = {
    params: { id: String(id) }, query: {}, data, state: {}, path: `/plans/${id}`,
    navigate() {}, replace() {}, back() {},
    async refresh() { box.replaceChildren(await planEditorScreen(ctx)); },
  };
  try {
    await ctx.refresh();
    eq(text(box.querySelector('.appbar h1')), 'Salon test');
    ok(text(box).includes('Prévu :'));
    ok(text(box).includes('= places libres actuelles'));
    ok(text(box).includes('Couleurs dans les caves du plan'));
    ok(text(box).includes('Régions dans les caves du plan'));
    // Légendes repliées : rien de visible avec « → » ; on ouvre celle des régions.
    const legends = [...box.querySelectorAll('.plan-legend')];
    eq(legends.length, 2);
    ok(legends.every((l) => l.hidden));
    const toggles = [...box.querySelectorAll('.plan-legend-btn')];
    ok(text(toggles[1]).includes('Légende ('));
    toggles[1].click();
    ok(!legends[1].hidden && text(legends[1]).includes('→'));

    // Plan neuf (targets: []) : les maximums calculés sont enregistrés.
    let plan = await until(async () => { const p = await repos.plans.get(id); return p.targets.length ? p : null; }, 'targets');
    const total = plan.targets.reduce((s, t) => s + t.computedMax, 0);
    eq(plan.totalOverride, null);

    // + sur la première région : ajustement enregistré.
    byLabel(box, 'Plus')[0].click();
    plan = await until(async () => { const p = await repos.plans.get(id); return p.targets.some((t) => t.adjustedMax != null) ? p : null; }, 'ajustement');
    await until(() => text(box).includes('Ajusté (calcul'), 'texte Ajusté');
    eq(plan.targets.filter((t) => t.adjustedMax != null).length, 1);
    eq(plan.targets.reduce((s, t) => s + t.computedMax, 0), total);
    for (const t of plan.targets) eq(Object.values(t.colorSplit).reduce((s, v) => s + v, 0), t.adjustedMax ?? t.computedMax);

    // Rouge + 1 : le maximum de la région suit.
    const before = plan.targets.find((t) => t.adjustedMax != null);
    byLabel(box.querySelector('.plan-region'), 'Rouge : plus')[0].click();
    const after = await until(async () => {
      const t = (await repos.plans.get(id)).targets.find((x) => x.regionKey === before.regionKey);
      return t.adjustedMax === before.adjustedMax + 1 ? t : null;
    }, 'rouge + 1');
    eq(after.adjustedSplit.rouge, (before.colorSplit.rouge ?? 0) + 1);

    // « + couleur » → Effervescent : la couleur apparaît avec 1 bouteille.
    await until(() => byLabel(box, 'Ajouter une couleur').length, 'bouton couleur');
    byLabel(box, 'Ajouter une couleur')[0].click();
    const eff = await until(() => byText(document, '.sheet .tile-title', 'Effervescent')[0], 'menu couleurs');
    eff.closest('button').click();
    await until(() => byLabel(box, 'Effervescent : plus').length, 'Effervescent affiché');

    // Ratios manuels.
    byText(box, '.plan-mode .chip', 'Ratios manuels')[0].click();
    await until(() => text(box).includes('Ratios saisis : 0 %'), 'mode ratios');
    eq((await repos.plans.get(id)).mode, 'manualRatios');
    byText(box, '.plan-ratio', '0 %')[0].click();
    const inp = await until(() => document.querySelector('.sheet input'), 'saisie du %');
    inp.value = '60';
    document.querySelector('.sheet .btn-primary').click();
    await until(() => text(box).includes('Ratios saisis : 60 %'), 'ratio 60');
    ok(text(box).includes('non affectée'));
    const saved = await repos.plans.get(id);
    eq(saved.targets.filter((t) => t.ratio === 60).length, 1);
    // Vue relue depuis l'enregistrement : mêmes saisies.
    eq(viewOfPlan(saved, data).computation.ratioSum, 60);
    eq(planWithTargets(saved, inputsFromPlan(saved), data).targets, saved.targets, 'enregistrement stable');
  } finally {
    box.remove();
    document.querySelectorAll('.sheet-overlay').forEach((e) => e.remove());
    await repos.deletePlan(id);
  }
});

test('plan · éditeur : plan introuvable', async () => {
  const node = await planEditorScreen({ params: { id: '999999' }, data: null, state: {}, back() {} });
  ok(node.textContent.includes('Plan introuvable'));
});

// Tests de la feature filling (port de test/features/fill_plan_test.dart et
// de la partie domaine de test/features/filling_test.dart).

import { test, eq, ok } from './harness.js';
import { hungarian } from '../js/features/filling/domain/hungarian.js';
import {
  computeFillPlan, FillBottle, FillSlot, FillStrategy, FILL_STRATEGIES, NotEnoughSlots, rankByUrgency, slotKey, slotLabel,
} from '../js/features/filling/domain/fill-plan.js';
import { CellarGeometry, CellarLayout, CellarStructure, ShelfArrangement, describeSlot } from '../js/features/filling/domain/cellar-layout.js';
import { computeFillInputs, computeFillResult } from '../js/features/filling/filling-service.js';
import { WineFacts, estimateApogee, Habits } from '../js/features/apogee/domain/apogee-estimator.js';
import { defaultApogeeRules } from '../js/features/apogee/domain/default-rules.js';

// Générateur pseudo-aléatoire reproductible (mulberry32 ; remplace Random(seed) de Dart).
function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    nextInt: (n) => Math.floor(next() * n),
    nextBool: () => next() < 0.5,
    shuffle(list) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    },
  };
}

const s = (row, col, cellar = 'Cave') => ({ cellar, row, col });
const b = (id, { region = 'alsace', start = 2026, end = 2030, at = null } = {}) =>
  new FillBottle({ id, name: `Vin ${id}`, regionKey: region, regionLabel: region, apogeeStart: start, apogeeEnd: end, current: at });

/** État (Map clé → id) → objet trié, pour comparer. */
const asObj = (m) => Object.fromEntries([...m].sort((x, y) => (x[0] < y[0] ? -1 : 1)));
const planState = (plan) => asObj(new Map([...plan.target].map(([k, x]) => [k, x.id])));

/**
 * Rejoue les étapes et vérifie qu'elles sont réalisables ; renvoie l'état
 * final (Map clé d'emplacement → id de bouteille).
 * Avec slots : on ne sort pas une bouteille qui en porte une autre, et on ne
 * pose une bouteille que sur des appuis occupés.
 */
function replay(bottles, steps, { slots = [] } = {}) {
  const supports = new Map(slots.map((x) => [slotKey(x.ref), x.supports.map(slotKey)]));
  const occ = new Map(bottles.filter((x) => x.current).map((x) => [slotKey(x.current), x.id]));
  const inHand = new Set();
  const take = (st) => {
    const k = slotKey(st.from);
    eq(occ.get(k), st.bottle.id, st.text);
    occ.delete(k);
    for (const [sk, list] of supports) {
      if (list.includes(k) && occ.has(sk)) throw new Error(`${st.text} : ${sk} repose dessus`);
    }
  };
  const put = (st) => {
    const k = slotKey(st.to);
    ok(!occ.has(k), `occupé : ${st.text}`);
    for (const u of supports.get(k) ?? []) ok(occ.has(u), `sans appui : ${st.text}`);
    occ.set(k, st.bottle.id);
  };
  for (const st of steps) {
    const id = st.bottle.id;
    switch (st.kind) {
      case 'takeOut': take(st); break;
      case 'setAside': take(st); inHand.add(id); break;
      case 'move': take(st); put(st); break;
      case 'placeAside': ok(inHand.delete(id), st.text); put(st); break;
      case 'placeNew': put(st); break;
      default: throw new Error(st.kind);
    }
  }
  eq(inHand.size, 0, 'bouteilles restées en main');
  return occ;
}

/** Toute place occupée a ses appuis occupés. occ : Map clé → … */
function expectStable(occ, slots) {
  for (const x of slots) {
    if (!occ.has(slotKey(x.ref))) continue;
    for (const u of x.supports) ok(occ.has(slotKey(u)), `${slotLabel(x.ref)} en l’air`);
  }
}

/**
 * Cave empilée : shelves clayettes de layers couches, cols colonnes, en
 * quinconce (appuis c±1) ou en rangées droites (appui c). Ligne 1 en haut.
 */
function stacked({ shelves, layers, cols, staggered, cellar = 'Cave' }) {
  const out = [];
  for (let sh = 0; sh < shelves; sh++) {
    for (let l = 0; l < layers; l++) {
      const r = sh * layers + l + 1;
      const bottom = l === layers - 1;
      for (let c = 1; c <= cols; c++) {
        out.push(new FillSlot(s(r, c, cellar), 2.0 * (1 - l / layers), {
          supports: bottom ? []
            : staggered ? [c - 1, c + 1].filter((cc) => cc >= 1 && cc <= cols).map((cc) => s(r + 1, cc, cellar))
              : [s(r + 1, c, cellar)],
        }));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// fill_plan_test.dart
// ---------------------------------------------------------------------------

test('hongroise = recherche exhaustive (petites matrices)', () => {
  const rnd = rng(7);
  for (let t = 0; t < 200; t++) {
    const n = 1 + rnd.nextInt(5), m = n + rnd.nextInt(3);
    const c = Array.from({ length: n }, () => Array.from({ length: m }, () => rnd.nextInt(20)));
    const a = hungarian(c);
    eq(new Set(a).size, n, 'colonnes distinctes');
    const got = a.reduce((acc, j, i) => acc + c[i][j], 0);
    let best = Infinity;
    const used = new Set();
    const search = (i, acc) => {
      if (i === n) { best = Math.min(best, acc); return; }
      for (let j = 0; j < m; j++) {
        if (used.has(j)) continue;
        used.add(j);
        search(i + 1, acc + c[i][j]);
        used.delete(j);
      }
    };
    search(0, 0);
    eq(got, best);
  }
});

test('urgence : prêtes le plus tôt, puis fenêtre qui se ferme', () => {
  const r = rankByUrgency([
    b('garde', { start: 2032, end: 2040 }),
    b('maintenant', { start: 2020, end: 2027 }),
    b('maintenant-long', { start: 2022, end: 2035 }),
    b('bientot', { start: 2027, end: 2029 }),
  ], 2026);
  eq(r.map((x) => x.id), ['maintenant', 'maintenant-long', 'bientot', 'garde']);
});

test('régions groupées, urgentes aux places faciles', () => {
  const slots = [
    ...[1, 2, 3, 4].map((c) => new FillSlot(s(1, c), 2)), // facile
    ...[1, 2, 3, 4].map((c) => new FillSlot(s(2, c), 0)), // difficile
  ];
  const bottles = [
    ...[0, 1, 2, 3].map((i) => b(`a${i}`, { region: 'alsace', start: 2025 })),
    ...[0, 1, 2, 3].map((i) => b(`j${i}`, { region: 'jura', start: 2035 })),
  ];
  const plan = computeFillPlan({ bottles, slots, year: 2026 });
  for (let c = 1; c <= 4; c++) {
    eq(plan.at(s(1, c)).regionKey, 'alsace');
    eq(plan.at(s(2, c)).regionKey, 'jura');
  }
  eq(plan.count('placeNew'), 8);
  replay(bottles, plan.steps);
});

test('peu de déplacements : une cave déjà bien rangée ne bouge pas', () => {
  const slots = [1, 2, 3, 4].map((c) => new FillSlot(s(1, c), 1));
  const bottles = [b('a', { at: s(1, 1) }), b('b', { at: s(1, 2) }), b('c', { at: s(1, 3) })];
  const plan = computeFillPlan({ bottles: [...bottles, b('n')], slots, year: 2026, strategy: FillStrategy.fewMoves });
  eq(plan.moves, 0);
  eq(plan.steps.length, 1);
  eq(plan.steps[0].kind, 'placeNew');
  eq(plan.steps[0].to, s(1, 4));
});

test('dehors : retirées, et erreur si pas assez de places', () => {
  const slots = [new FillSlot(s(1, 1), 1), new FillSlot(s(1, 2), 1)];
  const bottles = [b('x', { at: s(1, 1) }), b('y', { at: s(1, 2) }), b('new')];
  let err = null;
  try { computeFillPlan({ bottles, slots, year: 2026 }); } catch (e) { err = e; }
  ok(err instanceof NotEnoughSlots, 'NotEnoughSlots attendu');
  eq(err.missing, 1);
  const plan = computeFillPlan({ bottles, slots, outside: new Set(['x']), year: 2026 });
  eq(plan.steps[0].kind, 'takeOut');
  const end = replay(bottles, plan.steps);
  eq([...end.values()].sort(), ['new', 'y']);
});

test('échange (cycle) : une bouteille mise de côté', () => {
  // Deux bouteilles chacune dans la zone de l'autre : il faut les échanger.
  const slots = [new FillSlot(s(1, 1), 2), new FillSlot(s(1, 2), 0)];
  const bottles = [
    b('tard', { region: 'jura', start: 2035, at: s(1, 1) }),
    b('tot', { region: 'alsace', start: 2024, at: s(1, 2) }),
  ];
  const plan = computeFillPlan({ bottles, slots, year: 2026, strategy: FillStrategy.ideal });
  eq(plan.at(s(1, 1)).id, 'tot');
  eq(plan.count('setAside'), 1);
  const end = replay(bottles, plan.steps);
  eq(asObj(end), asObj(new Map([[slotKey(s(1, 1)), 'tot'], [slotKey(s(1, 2)), 'tard']])));
});

// Simulateurs aléatoires : 300 caves chacun, comme en Flutter.
const RANDOM_CAVES = 300;

test(`aléatoire : étapes toujours réalisables, état final = plan (${RANDOM_CAVES} caves)`, () => {
  const rnd = rng(42);
  const regions = ['alsace', 'jura', 'loire', 'bordeaux', 'rhone'];
  for (let t = 0; t < RANDOM_CAVES; t++) {
    const cols = 2 + rnd.nextInt(5), rows = 1 + rnd.nextInt(4);
    const slots = [];
    for (let r = 1; r <= rows; r++) for (let c = 1; c <= cols; c++) slots.push(new FillSlot(s(r, c, rnd.nextBool() ? 'A' : 'B'), rnd.nextInt(3)));
    // Emplacements uniques (deux caves peuvent avoir la même position).
    const unique = [...new Map(slots.map((x) => [slotKey(x.ref), x])).values()];
    const occupied = rnd.shuffle([...unique]);
    const nIn = rnd.nextInt(unique.length + 1);
    const bottles = [];
    for (let i = 0; i < nIn; i++) {
      bottles.push(b(`in${i}`, { region: regions[rnd.nextInt(regions.length)], start: 2020 + rnd.nextInt(15), end: 2040, at: occupied[i].ref }));
    }
    for (let i = 0; i < rnd.nextInt(5); i++) {
      bottles.push(b(`new${i}`, { region: regions[rnd.nextInt(regions.length)], start: 2020 + rnd.nextInt(15), end: 2040 }));
    }
    const excess = bottles.length - unique.length;
    const outside = new Set(excess > 0 ? bottles.slice(0, excess).map((x) => x.id) : []);
    const strategy = FILL_STRATEGIES[rnd.nextInt(3)];
    const plan = computeFillPlan({ bottles, slots: unique, outside, year: 2026, strategy });
    const end = replay(bottles, plan.steps);
    eq(asObj(end), planState(plan), `cave ${t}`);
    ok([...end.values()].every((id) => !outside.has(id)), 'bouteille dehors rangée');
  }
});

test('piles : places vides en haut, bouteille du bas libérée d’abord', () => {
  // Une clayette, 2 couches, 3 colonnes en quinconce : L1 sur L2.
  const slots = stacked({ shelves: 1, layers: 2, cols: 3, staggered: true });
  // L1·C2 repose sur L2·C1 et L2·C3 : la bouteille à boire tout de suite est dessous, elle doit monter.
  const bottles = [
    b('haut', { region: 'alsace', start: 2035, at: s(1, 2) }),
    b('g', { region: 'alsace', start: 2024, at: s(2, 1) }),
    b('d', { region: 'alsace', start: 2035, at: s(2, 3) }),
  ];
  const plan = computeFillPlan({ bottles, slots, year: 2026, strategy: FillStrategy.ideal });
  expectStable(plan.target, slots);
  const end = replay(bottles, plan.steps, { slots });
  eq(asObj(end), planState(plan));
});

test('piles : peu de bouteilles → jamais en l’air', () => {
  const slots = stacked({ shelves: 2, layers: 2, cols: 4, staggered: true });
  // Accès inversé : la couche du bas paraît plus facile, mais les places du dessus ne peuvent pas être remplies seules.
  const flipped = slots.map((x) => new FillSlot(x.ref, 2 - x.access, { supports: x.supports }));
  const bottles = [0, 1, 2, 3, 4].map((i) => b(`n${i}`, { start: 2020 + i }));
  for (const st of FILL_STRATEGIES) {
    const plan = computeFillPlan({ bottles, slots: flipped, year: 2026, strategy: st });
    expectStable(plan.target, flipped);
    replay(bottles, plan.steps, { slots: flipped });
  }
});

test(`aléatoire, caves empilées : étapes réalisables, plan stable (${RANDOM_CAVES} caves)`, () => {
  const rnd = rng(3);
  const regions = ['alsace', 'jura', 'loire', 'bordeaux'];
  for (let t = 0; t < RANDOM_CAVES; t++) {
    const slots = stacked({ shelves: 1 + rnd.nextInt(3), layers: 1 + rnd.nextInt(3), cols: 2 + rnd.nextInt(5), staggered: rnd.nextBool(), cellar: 'A' });
    if (rnd.nextBool()) slots.push(...stacked({ shelves: 1, layers: 2, cols: 3, staggered: rnd.nextBool(), cellar: 'B' }));
    // Occupation de départ stable : on remplit de bas en haut au hasard.
    const occ = new Map();
    const wanted = rnd.nextInt(slots.length + 1);
    while (occ.size < wanted) {
      const free = slots.filter((x) => !occ.has(slotKey(x.ref)) && x.supports.every((u) => occ.has(slotKey(u))));
      const f = free[rnd.nextInt(free.length)];
      occ.set(slotKey(f.ref), f.ref);
    }
    const occList = [...occ.values()];
    const bottles = occList.map((ref, i) => b(`in${i}`, { region: regions[rnd.nextInt(regions.length)], start: 2020 + rnd.nextInt(15), end: 2040, at: ref }));
    for (let i = 0; i < rnd.nextInt(5); i++) {
      bottles.push(b(`new${i}`, { region: regions[rnd.nextInt(regions.length)], start: 2020 + rnd.nextInt(15), end: 2040 }));
    }
    const excess = bottles.length - slots.length;
    const outside = new Set(excess > 0 ? bottles.slice(0, excess).map((x) => x.id) : []);
    if (bottles.length > 2 && rnd.nextInt(4) === 0) outside.add(bottles[bottles.length - 1].id);
    const plan = computeFillPlan({ bottles, slots, outside, year: 2026, strategy: FILL_STRATEGIES[rnd.nextInt(3)] });
    expectStable(plan.target, slots);
    const end = replay(bottles, plan.steps, { slots });
    eq(asObj(end), planState(plan), `cave ${t}`);
  }
});

// ---------------------------------------------------------------------------
// filling_test.dart (réglages de cave)
// ---------------------------------------------------------------------------

test('réglages : JSON aller-retour ; anciens niveaux ignorés', () => {
  const l = new CellarLayout({ cellar: 'Cave' })
    .withJoined(1, true, 4)
    .withArrangement(1, ShelfArrangement.staggeredOddFront)
    .withArrangement(3, ShelfArrangement.neckOut)
    .copyWith({ rowOneAtTop: false });
  const back = CellarLayout.decode('Cave', JSON.parse(JSON.stringify(l.encode())));
  eq(back.rowOneAtTop, false);
  eq(back.colOneAtLeft, true);
  eq([...back.joined], [1]);
  eq([...back.arrangements], [[1, 'staggeredOddFront'], [3, 'neckOut']]);
  eq(CellarLayout.decode('Cave', JSON.stringify(l.encode())).rowOneAtTop, false, 'texte JSON accepté');
  const old = CellarLayout.decode('Cave', '{"rowOneAtTop":true,"colOneAtLeft":true,"levels":[[1,1,"easy"]]}');
  eq(old.joined.size, 0);
  eq(old.arrangements.size, 0);
  eq(CellarLayout.decode('Cave', 'illisible').joined.size, 0);
  eq(CellarLayout.decode('Cave', { arrangements: { 1: 'inconnu' } }).arrangements.size, 0);
  eq(CellarLayout.decode('Cave', null).rowOneAtTop, true);
});

test('clayettes : regrouper et séparer garde la disposition', () => {
  let l = new CellarLayout({ cellar: 'Cave' }).withArrangement(1, ShelfArrangement.staggeredOddFront);
  eq(l.shelves(3).map((x) => x.label), ['L1', 'L2', 'L3']);
  l = l.withJoined(1, true, 3).withJoined(2, true, 3);
  eq(l.shelves(3).length, 1);
  eq(l.shelves(3)[0].label, 'L1–L3');
  eq(l.shelves(3)[0].arrangement, 'staggeredOddFront');
  l = l.withJoined(1, false, 3);
  eq(l.shelves(3).map((x) => [x.label, x.arrangement]), [['L1', 'staggeredOddFront'], ['L2–L3', 'staggeredOddFront']]);
});

test('géométrie : dimensions et trous', () => {
  const g = new CellarGeometry([[1, 1], [1, 3], [2, 2]]);
  eq([g.rows, g.cols], [2, 3]);
  eq([g.has(1, 3), g.has(1, 2)], [true, false]);
});

// Cave test : 3 clayettes de 2 couches en quinconce (impaires devant), pas de
// bouteille en L1·C3 et L1·C5, puis un casier L7–L8 d'une bouteille de
// profondeur, bouchon vers la porte.
function caveTest() {
  const pos = [];
  for (const c of [1, 2, 4, 6, 7]) pos.push([1, c]);
  for (let r = 2; r <= 6; r++) for (let c = 1; c <= 7; c++) pos.push([r, c]);
  for (const c of [2, 3, 5]) pos.push([7, c]);
  for (let c = 2; c <= 6; c++) pos.push([8, c]);
  let l = new CellarLayout({ cellar: 'Cave test' });
  for (const r of [1, 3, 5, 7]) l = l.withJoined(r, true, 8);
  for (const r of [1, 3, 5]) l = l.withArrangement(r, ShelfArrangement.staggeredOddFront);
  l = l.withArrangement(7, ShelfArrangement.neckOut);
  return new CellarStructure(new CellarGeometry(pos), l);
}

test('structure Cave test : appuis', () => {
  const st = caveTest();
  eq([...st.shelfEnds], [2, 4, 6]);
  eq(st.at(1, 2).supports, [[2, 1], [2, 3]]);
  eq(st.at(1, 1).supports, [[2, 2]], 'contre la paroi');
  eq(st.at(1, 7).supports, [[2, 6]]);
  eq(st.at(2, 3).restingOn, [[1, 2], [1, 4]]);
  eq(st.at(2, 4).restingOn, [], 'rien en L1·C3 ni L1·C5');
  eq(st.at(2, 1).supports, [], 'sur la clayette');
  eq(st.at(7, 3).supports, [[8, 3]], 'casier : juste en dessous');
  eq(st.at(8, 4).restingOn, []);
});

test('structure Cave test : accès', () => {
  const st = caveTest();
  const a = (r, c) => st.at(r, c).access;
  // Sur la clayette (L2) : impaires devant ; au-dessus (L1) : inversé.
  eq([st.at(2, 2).back, st.at(2, 1).back], [true, false]);
  eq([st.at(1, 2).back, st.at(1, 1).back], [false, true]);
  eq(st.at(7, 2).back, false, 'pas de quinconce');
  eq(a(1, 2), 2.0, 'devant, en haut, clayette du haut');
  ok(a(1, 1) < a(1, 2), 'derrière');
  ok(a(2, 1) < a(1, 1), 'sur la clayette, porte L1·C2');
  ok(a(2, 3) < a(2, 1), 'porte deux bouteilles');
  ok(a(3, 1) < a(1, 1), 'clayette plus basse');
  ok(a(3, 1) > a(2, 1), 'faible coefficient');
  ok(a(8, 2) < a(7, 2));
  for (const i of st.slots.values()) ok(i.access >= 0 && i.access <= 2, `accès ${i.access}`);
  ok(describeSlot(st.at(2, 3)).includes('porte L1·C2 et L1·C4'));
});

test('ligne 1 en bas : la pile est retournée', () => {
  const pos = [];
  for (let r = 1; r <= 2; r++) for (let c = 1; c <= 3; c++) pos.push([r, c]);
  const l = new CellarLayout({ cellar: 'Cave', rowOneAtTop: false }).withJoined(1, true, 2);
  const st = new CellarStructure(new CellarGeometry(pos), l);
  eq(st.at(2, 2).supports, [[1, 2]]);
  eq(st.at(1, 2).supports, []);
});

// ---------------------------------------------------------------------------
// Entrées du calcul (filling_providers.dart)
// ---------------------------------------------------------------------------

test('entrées : bouteilles en cave, achats du salon, apogées', () => {
  const rules = defaultApogeeRules();
  const tools = {
    overrides: { 'ploc:w2': { startYear: 2030, endYear: 2032 } },
    estimate: (f) => estimateApogee(f, { rules, habits: new Habits(), currentYear: 2026 }),
    factsFromWine: (w) => WineFacts.fromWine(w),
    factsFromSalonWine: (sw, p) => new WineFacts({ name: sw.name, color: sw.color, region: p?.region ?? '', vintage: sw.vintage, purchaseYear: 2026 }),
  };
  const w = (id, region, extra = {}) => ({ id, name: `Vin ${id}`, vintage: 2020, color: 'Rouge', region, apogeeStart: null, apogeeEnd: null, ...extra });
  const data = {
    cellarNames: ['A', 'B'],
    wines: [w('w1', 'Bordeaux', { apogeeStart: 2025, apogeeEnd: 2028 }), w('w2', ''), w('w3', 'Bourgogne')],
    slots: [
      { cellarName: 'A', row: 1, col: 1, wineId: 'w1' },
      { cellarName: 'A', row: 1, col: 2, wineId: 'w2' },
      { cellarName: 'A', row: 2, col: 1, wineId: null },
      { cellarName: 'B', row: 1, col: 1, wineId: 'w3' },
    ],
  };
  const salon = {
    wines: [
      { id: 7, producerId: 1, name: 'Riesling', color: 'Blanc', vintage: 2023, purchased: true, plannedQty: 2 },
      { id: 8, producerId: 1, name: 'Pas acheté', color: 'Blanc', vintage: 2023, purchased: false, plannedQty: 3 },
    ],
    producer: () => ({ producerName: 'Domaine X', region: 'Alsace', country: 'France' }),
  };
  const settings = { cellars: new Set(['A']), strategy: FillStrategy.balanced, outside: new Set(['achat:7:2', 'inconnue']) };
  const inputs = computeFillInputs({ data, settings, tools, layouts: new Map(), salon });
  eq(inputs.cellars, ['A']);
  eq([inputs.inCellar, inputs.purchased, inputs.slots.length, inputs.excess], [2, 2, 3, 1]);
  const byId = new Map(inputs.bottles.map((x) => [x.id, x]));
  eq([byId.get('cave:A:1:1').apogeeStart, byId.get('cave:A:1:1').apogeeEnd], [2025, 2028], 'apogée PLOC');
  eq([byId.get('cave:A:1:2').apogeeStart, byId.get('cave:A:1:2').regionLabel], [2030, 'Non renseigné'], 'apogée validée');
  const achat = byId.get('achat:7:1');
  eq([achat.name, achat.regionKey, achat.apogeeStart, achat.apogeeEnd, achat.isNew], ['Domaine X · Riesling', 'alsace', 2024, 2029, true]);
  const res = computeFillResult(inputs, settings, 2026);
  ok(res.plan, 'plan calculé (une bouteille dehors suffit)');
  eq(res.plan.target.size, 3);
  eq(computeFillResult(inputs, { ...settings, outside: new Set() }, 2026).missing, 1);
});

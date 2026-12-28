// Proposition de rangement (port de lib/features/filling/domain/fill_plan.dart).
//
// Un emplacement est un objet SlotRef { cellar, row, col } ; slotKey(ref) en
// donne la clé (égalité par valeur, comme les records Dart) pour les Map / Set.

import { hungarian } from './hungarian.js';

/** Comparaison de textes par unités de code (String.compareTo de Dart). */
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const cmpNum = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const slotRef = (cellar, row, col) => ({ cellar, row, col });
export const slotKey = (s) => `${s.cellar}\u0000${s.row}\u0000${s.col}`;
export const sameSlot = (a, b) => (a == null || b == null ? a == b : a.cellar === b.cellar && a.row === b.row && a.col === b.col);
export const slotLabel = (s) => `${s.cellar} L${s.row}·C${s.col}`;

/** Une bouteille à ranger (déjà en cave ou achetée au salon). */
export class FillBottle {
  /**
   * id : unique par bouteille (ex. `cave:Cave:2:3`, `achat:12:1`) ;
   * apogeeStart / apogeeEnd : fenêtre « à boire » (années incluses) ;
   * current : emplacement actuel (SlotRef) ; null = achat pas encore rangé.
   */
  constructor({ id, name, regionKey, regionLabel, apogeeStart, apogeeEnd, colorKey = '', vintage = null, current = null }) {
    Object.assign(this, { id, name, vintage: vintage ?? null, colorKey, regionKey, regionLabel, apogeeStart, apogeeEnd, current: current ?? null });
  }
  get isNew() { return this.current == null; }
  get label() { return this.vintage == null ? this.name : `${this.name} ${this.vintage}`; }
}

/**
 * Emplacement disponible, sa facilité d'accès (0 difficile → 2 facile) et les
 * emplacements sur lesquels repose sa bouteille (vide : sur la clayette).
 */
export class FillSlot {
  constructor(ref, access, { supports = [] } = {}) {
    this.ref = ref;
    this.access = access;
    this.supports = supports;
  }
}

/** Stratégies : moveWeight = coût d'un déplacement d'une bouteille déjà rangée. */
export const FillStrategy = Object.freeze({
  fewMoves: Object.freeze({ id: 'fewMoves', label: 'Peu de déplacements', moveWeight: 3.5 }),
  balanced: Object.freeze({ id: 'balanced', label: 'Équilibré', moveWeight: 1.5 }),
  ideal: Object.freeze({ id: 'ideal', label: 'Rangement idéal', moveWeight: 0.3 }),
});
export const FILL_STRATEGIES = [FillStrategy.fewMoves, FillStrategy.balanced, FillStrategy.ideal];

/** Bouteilles de la plus urgente à boire à la moins urgente. */
export function rankByUrgency(bottles, year) {
  const ready = (b) => (b.apogeeStart > year ? b.apogeeStart : year);
  return [...bottles].sort((a, b) => {
    // D'abord celles qui sont (ou seront) prêtes le plus tôt, puis celles
    // dont la fenêtre se ferme le plus tôt.
    let c = cmpNum(ready(a), ready(b));
    if (c === 0) c = cmpNum(a.apogeeEnd, b.apogeeEnd);
    if (c === 0) c = cmpStr(a.name, b.name);
    return c !== 0 ? c : cmpStr(a.id, b.id);
  });
}

export const FillStepKind = Object.freeze({
  /** Sortir une bouteille qui reste dehors. */
  takeOut: 'takeOut',
  /** Déplacer une bouteille d'un emplacement à un autre. */
  move: 'move',
  /** Mettre une bouteille de côté (cycle de déplacements). */
  setAside: 'setAside',
  /** Ranger une bouteille mise de côté. */
  placeAside: 'placeAside',
  /** Ranger un achat. */
  placeNew: 'placeNew',
});

export class FillStep {
  constructor(kind, bottle, { from = null, to = null } = {}) {
    this.kind = kind;
    this.bottle = bottle;
    this.from = from;
    this.to = to;
  }

  get text() {
    const b = this.bottle;
    switch (this.kind) {
      case 'takeOut': return `Sortir ${b.label} de ${slotLabel(this.from)} (reste dehors)`;
      case 'move': return `Déplacer ${b.label} : ${slotLabel(this.from)} → ${slotLabel(this.to)}`;
      case 'setAside': return `Mettre de côté ${b.label} (de ${slotLabel(this.from)})`;
      case 'placeAside': return `Ranger ${b.label} (mise de côté) en ${slotLabel(this.to)}`;
      case 'placeNew': return `Ranger ${b.label} (achat) en ${slotLabel(this.to)}`;
      default: return '';
    }
  }
}

export class FillPlan {
  /**
   * target : Map slotKey → FillBottle (emplacement → bouteille après rangement) ;
   * refs : Map slotKey → SlotRef ; steps : [FillStep] ;
   * zones : Map régionKey → [SlotRef] (pour l'affichage).
   */
  constructor({ target, refs, steps, zones = new Map() }) {
    this.target = target;
    this.refs = refs;
    this.steps = steps;
    this.zones = zones;
  }

  /** Bouteille prévue à cet emplacement (ou null). */
  at(ref) { return this.target.get(slotKey(ref)) ?? null; }

  /** [[SlotRef, FillBottle]…] */
  get entries() { return [...this.target].map(([k, b]) => [this.refs.get(k), b]); }

  count(kind) { return this.steps.filter((s) => s.kind === kind).length; }
  get moves() { return this.count('move') + this.count('setAside'); }
}

/** Pas assez de places pour toutes les bouteilles gardées. */
export class NotEnoughSlots extends Error {
  constructor(missing) {
    super(`Il manque ${missing} place(s)`);
    this.name = 'NotEnoughSlots';
    this.missing = missing;
  }
}

const ZONE_WEIGHT = 3.0;
const ACCESS_WEIGHT = 2.0;

/**
 * Calcule le rangement. outside : Set des ids de bouteilles choisies pour rester dehors.
 * strategy : un élément de FillStrategy.
 */
export function computeFillPlan({ bottles, slots, outside = new Set(), year, strategy = FillStrategy.balanced }) {
  const kept = bottles.filter((b) => !outside.has(b.id));
  if (kept.length > slots.length) throw new NotEnoughSlots(kept.length - slots.length);

  // Urgence normalisée : 1 = la plus urgente, 0 = la moins urgente.
  const ranked = rankByUrgency(kept, year);
  const urgency = new Map(ranked.map((b, i) => [b.id, ranked.length === 1 ? 1 : 1 - i / (ranked.length - 1)]));

  // Chemin des emplacements : du plus facile au plus difficile, puis cave,
  // ligne, colonne (plages contiguës par région).
  const path = [...slots].sort((a, b) => {
    let c = cmpNum(b.access, a.access);
    if (c === 0) c = cmpStr(a.ref.cellar, b.ref.cellar);
    if (c === 0) c = cmpNum(a.ref.row, b.ref.row);
    return c !== 0 ? c : cmpNum(a.ref.col, b.ref.col);
  });
  const refs = new Map(path.map((s) => [slotKey(s.ref), s.ref]));

  // Zones par région : plages contiguës du chemin.
  // - Rangement idéal : régions les plus urgentes d'abord (places faciles).
  // - Sinon : chaque zone est calée sur l'endroit où la région se trouve
  //   déjà, et les places libres servent de marge entre zones (moins de
  //   déplacements).
  const byRegion = new Map();
  for (const b of kept) {
    if (!byRegion.has(b.regionKey)) byRegion.set(b.regionKey, []);
    byRegion.get(b.regionKey).push(b);
  }
  const pathIndex = new Map(path.map((s, i) => [slotKey(s.ref), i]));
  const meanUrgency = (l) => l.reduce((s, b) => s + urgency.get(b.id), 0) / l.length;
  const firstIndex = (l) => {
    const idx = l
      .filter((b) => b.current != null && pathIndex.has(slotKey(b.current)))
      .map((b) => pathIndex.get(slotKey(b.current)))
      .sort((a, b) => a - b);
    return idx.length ? idx[0] : null;
  };

  const byPosition = strategy.id !== 'ideal';
  const first = new Map([...byRegion].map(([k, l]) => [k, firstIndex(l)]));
  const mean = new Map([...byRegion].map(([k, l]) => [k, meanUrgency(l)]));
  const regionOrder = [...byRegion.keys()].sort((a, b) => {
    if (byPosition) {
      const fa = first.get(a), fb = first.get(b);
      // Régions déjà en cave, dans l'ordre où on les trouve ; les régions
      // nouvelles (achats seulement) à la suite.
      if (fa != null && fb != null && fa !== fb) return cmpNum(fa, fb);
      if ((fa == null) !== (fb == null)) return fa == null ? 1 : -1;
    }
    let c = cmpNum(mean.get(b), mean.get(a));
    if (c === 0) c = cmpNum(byRegion.get(b).length, byRegion.get(a).length);
    return c !== 0 ? c : cmpStr(a, b);
  });
  const zoneOf = new Map();
  const zones = new Map();
  let pos = 0;
  let slack = path.length - kept.length;
  for (const r of regionOrder) {
    const n = byRegion.get(r).length;
    let start = pos;
    if (byPosition) {
      const desired = first.get(r);
      if (desired != null && desired > pos) start = desired < pos + slack ? desired : pos + slack;
    }
    slack -= start - pos;
    for (let i = start; i < start + n; i++) {
      zoneOf.set(slotKey(path[i].ref), r);
      if (!zones.has(r)) zones.set(r, []);
      zones.get(r).push(path[i].ref);
    }
    pos = start + n;
  }

  // Appuis (limités aux emplacements connus) : Map clé → [clés].
  const supports = new Map(slots.map((x) => [slotKey(x.ref), x.supports.map(slotKey).filter((k) => refs.has(k))]));

  // Coûts bouteille × emplacement.
  const pathKeys = path.map((s) => slotKey(s.ref));
  const cost = kept.map((b) => {
    const u = urgency.get(b.id);
    const cur = b.current == null ? null : slotKey(b.current);
    return path.map((s, j) =>
      (zoneOf.get(pathKeys[j]) === b.regionKey ? 0.0 : ZONE_WEIGHT)
      + ACCESS_WEIGHT * (Math.abs(2 * u - s.access) / 2)
      + (cur != null && cur !== pathKeys[j] ? strategy.moveWeight : 0.0));
  });
  const assign = stableAssignment(cost, path, pathKeys, supports, kept);
  const target = new Map();
  for (let i = 0; i < kept.length; i++) target.set(pathKeys[assign[i]], kept[i]);

  return new FillPlan({ target, refs, steps: buildSteps(bottles, outside, target, supports, refs), zones });
}

const FORBIDDEN = 1e6;

/**
 * Affectation de coût minimal sans bouteille « en l'air » : toute place
 * remplie a ses appuis remplis, donc les places vides sont en haut des piles.
 *
 * Les places vides sont des bouteilles fictives (coût nul). Tant qu'une place
 * vide porte une bouteille, elle devient obligatoire et on recommence. Si cela
 * ne suffit pas, on choisit les places vides en dépilant par le haut.
 */
function stableAssignment(cost, path, pathKeys, supports, kept) {
  const empties = path.length - kept.length;
  if ([...supports.values()].every((l) => l.length === 0)) return hungarian(cost);

  const solve = (mustFill) => {
    const dummy = pathKeys.map((k) => (mustFill.has(k) ? FORBIDDEN : 0.0));
    const rows = [...cost];
    for (let e = 0; e < empties; e++) rows.push(dummy);
    return hungarian(rows).slice(0, kept.length);
  };

  const mustFill = new Set();
  while (true) {
    const assign = solve(mustFill);
    const filled = new Set(assign.map((j) => pathKeys[j]));
    const missing = new Set();
    for (const s of filled) for (const u of supports.get(s)) if (!filled.has(u)) missing.add(u);
    if (missing.size === 0) return assign;
    for (const m of missing) mustFill.add(m);
    if (path.length - mustFill.size < empties) break;
  }

  // Secours : dépiler par le haut, en vidant d'abord les places déjà vides
  // puis les moins faciles.
  const current = new Set(kept.filter((b) => b.current != null).map((b) => slotKey(b.current)));
  const resting = new Map();
  for (const [k, list] of supports) {
    for (const u of list) {
      if (!resting.has(u)) resting.set(u, new Set());
      resting.get(u).add(k);
    }
  }
  const remaining = new Set(pathKeys);
  const access = new Map(path.map((s, i) => [pathKeys[i], s.access]));
  const order = new Map(pathKeys.map((k, i) => [k, i]));
  for (let e = 0; e < empties; e++) {
    const tops = [...remaining].filter((s) => [...(resting.get(s) ?? [])].every((t) => !remaining.has(t)));
    const pick = tops.reduce((a, b) => {
      const ca = current.has(a), cb = current.has(b);
      if (ca !== cb) return ca ? b : a;
      if (access.get(a) !== access.get(b)) return access.get(a) < access.get(b) ? a : b;
      return order.get(a) > order.get(b) ? a : b;
    });
    remaining.delete(pick);
  }
  return solve(new Set(pathKeys.filter((k) => remaining.has(k))));
}

/**
 * Étapes concrètes, dans un ordre réalisable :
 * - on ne sort une bouteille que si rien n'est posé dessus ;
 * - on ne pose une bouteille que si sa place est libre et que ses appuis
 *   sont déjà à leur place définitive ;
 * - une bouteille posée sur une place qui doit changer est mise de côté
 *   puis remise (cycles et piles).
 *
 * Une place est « réglée » quand elle contient sa bouteille finale et que ses
 * appuis sont réglés : on n'y touche plus. Chaque bouteille est donc sortie au
 * plus une fois et posée au plus une fois.
 */
function buildSteps(bottles, outside, target, supports, refs) {
  const steps = [];
  const refOf = (k) => refs.get(k);
  const occupied = new Map();
  for (const b of bottles) {
    if (b.current == null) continue;
    const k = slotKey(b.current);
    if (!refs.has(k)) refs.set(k, b.current);
    occupied.set(k, b);
  }
  const resting = new Map();
  for (const [k, list] of supports) {
    for (const u of list) {
      if (!resting.has(u)) resting.set(u, []);
      resting.get(u).push(k);
    }
  }
  const under = (s) => supports.get(s) ?? [];
  const destination = new Map([...target].map(([k, b]) => [b.id, k]));

  const settled = (s) => occupied.get(s) != null && target.get(s)?.id === occupied.get(s).id && under(s).every(settled);
  const removable = (s) => (resting.get(s) ?? []).every((t) => !occupied.has(t));
  const placeable = (t) => !occupied.has(t) && under(t).every(settled);

  const aside = [];
  // Achats, dans l'ordre des emplacements.
  const news = [...target.values()].filter((b) => b.isNew)
    .sort((a, b) => cmpStr(slotLabel(refOf(destination.get(a.id))), slotLabel(refOf(destination.get(b.id)))));
  const removeFrom = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };

  const takeOuts = () => {
    let again = true;
    while (again) {
      again = false;
      for (const [k, b] of [...occupied]) {
        if (outside.has(b.id) && removable(k)) {
          steps.push(new FillStep('takeOut', b, { from: refOf(k) }));
          occupied.delete(k);
          again = true;
        }
      }
    }
  };

  const step = () => {
    takeOuts();
    // Déplacement direct.
    for (const [k, b] of occupied) {
      const to = destination.get(b.id);
      if (to == null || to === k) continue;
      if (removable(k) && placeable(to)) {
        steps.push(new FillStep('move', b, { from: refOf(k), to: refOf(to) }));
        occupied.delete(k);
        occupied.set(to, b);
        return true;
      }
    }
    // Remettre une bouteille mise de côté.
    for (const a of aside) {
      const to = destination.get(a.id);
      if (placeable(to)) {
        steps.push(new FillStep('placeAside', a, { to: refOf(to) }));
        occupied.set(to, a);
        removeFrom(aside, a);
        return true;
      }
    }
    // Achat qui sert d'appui à une autre bouteille.
    for (const n of news) {
      const to = destination.get(n.id);
      if ((resting.get(to) ?? []).length && placeable(to)) {
        steps.push(new FillStep('placeNew', n, { to: refOf(to) }));
        occupied.set(to, n);
        removeFrom(news, n);
        return true;
      }
    }
    // Bloqué : mettre de côté une bouteille à déplacer (ou qui en recouvre
    // une), d'abord celles qui ne sont pas à leur place finale.
    let pick = null;
    for (const [k, b] of occupied) {
      if (settled(k) || !removable(k)) continue;
      if (destination.get(b.id) !== k) {
        pick = k;
        break;
      }
      pick ??= k;
    }
    if (pick != null) {
      const b = occupied.get(pick);
      occupied.delete(pick);
      steps.push(new FillStep('setAside', b, { from: refOf(pick) }));
      aside.push(b);
      return true;
    }
    // Les autres achats.
    for (const n of news) {
      const to = destination.get(n.id);
      if (placeable(to)) {
        steps.push(new FillStep('placeNew', n, { to: refOf(to) }));
        occupied.set(to, n);
        removeFrom(news, n);
        return true;
      }
    }
    return false;
  };

  while (step()) { /* étape suivante */ }
  if (aside.length || news.length) console.warn('étapes incomplètes');
  return steps;
}

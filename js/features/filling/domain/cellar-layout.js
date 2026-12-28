// Structure d'une cave : clayettes, disposition des bouteilles, appuis et accès
// calculé (port de lib/features/filling/domain/cellar_layout.dart).
//
// Une position est un tableau [ligne, colonne] (à partir de 1, comme PLOC) ;
// posKey(r, c) en donne la clé « r,c » pour les Map / Set.

export const posKey = (r, c) => `${r},${c}`;
export const keyPos = (k) => k.split(',').map(Number);

/**
 * Disposition des bouteilles sur une clayette.
 *
 * En quinconce (tête-bêche sur deux rangs de profondeur), les bouteilles de
 * devant ont le cul vers la porte et celles de derrière le bouchon. Une
 * bouteille repose sur les deux bouteilles voisines de la couche du dessous
 * (colonnes c−1 et c+1), ou sur une seule contre la paroi. Le réglage
 * (impaires ou paires devant) vaut pour la couche posée sur la clayette ;
 * il s'inverse à chaque couche au-dessus.
 *
 * Rangées droites (cul ou bouchon vers la porte), une bouteille repose sur
 * celle juste en dessous (même colonne).
 */
export const ShelfArrangement = Object.freeze({
  baseOut: 'baseOut',
  neckOut: 'neckOut',
  staggeredOddFront: 'staggeredOddFront',
  staggeredEvenFront: 'staggeredEvenFront',
});

export const SHELF_ARRANGEMENTS = ['baseOut', 'neckOut', 'staggeredOddFront', 'staggeredEvenFront'];

export const arrangementLabel = (a) => ({
  baseOut: 'Cul vers moi',
  neckOut: 'Bouchon vers moi',
  staggeredOddFront: 'Quinconce, impaires devant',
  staggeredEvenFront: 'Quinconce, paires devant',
})[a];

export const isStaggered = (a) => a === 'staggeredOddFront' || a === 'staggeredEvenFront';

const isEven = (n) => n % 2 === 0;
const isOdd = (n) => Math.abs(n % 2) === 1;

/**
 * La bouteille de cette colonne est-elle derrière (bouchon vers la porte, en
 * quinconce) ? levelFromShelf : 0 = couche posée sur la clayette ; le sens
 * s'inverse à chaque couche.
 */
export function isBack(a, col, levelFromShelf = 0) {
  if (a === 'staggeredOddFront') return isEven(col) !== isOdd(levelFromShelf);
  if (a === 'staggeredEvenFront') return isOdd(col) !== isOdd(levelFromShelf);
  return false;
}

/** Une clayette : des lignes PLOC consécutives qui forment une pile. */
export class Shelf {
  constructor(first, last, arrangement) {
    this.first = first;
    this.last = last;
    this.arrangement = arrangement;
  }
  contains(row) { return row >= this.first && row <= this.last; }
  get rowCount() { return this.last - this.first + 1; }
  get label() { return this.first === this.last ? `L${this.first}` : `L${this.first}–L${this.last}`; }
}

/**
 * Réglages d'une cave : sens d'affichage et structure (clayettes, disposition
 * des bouteilles). L'accès à chaque emplacement en est déduit (CellarStructure).
 *
 * - rowOneAtTop / colOneAtLeft : affichage ; le sens des lignes dit aussi ce qui est dessus / dessous.
 * - joined : lignes r posées sur la même clayette que la ligne r+1 (Set). Par défaut, une clayette par ligne.
 * - arrangements : disposition de chaque clayette, repérée par sa première ligne (Map). Absente : cul vers moi.
 */
export class CellarLayout {
  constructor({ cellar, rowOneAtTop = true, colOneAtLeft = true, joined = new Set(), arrangements = new Map() }) {
    this.cellar = cellar;
    this.rowOneAtTop = rowOneAtTop;
    this.colOneAtLeft = colOneAtLeft;
    this.joined = new Set(joined);
    this.arrangements = new Map(arrangements);
  }

  /** Clayettes d'une cave de `rows` lignes, dans l'ordre des lignes PLOC. */
  shelves(rows) {
    const out = [];
    let start = 1;
    for (let r = 1; r <= rows; r++) {
      if (r === rows || !this.joined.has(r)) {
        out.push(new Shelf(start, r, this.arrangements.get(start) ?? 'baseOut'));
        start = r + 1;
      }
    }
    return out;
  }

  /**
   * Pose (ou sépare) les lignes `row` et `row`+1 sur une même clayette.
   * Chaque clayette obtenue garde la disposition de la clayette qui contenait sa première ligne.
   */
  withJoined(row, join, rows) {
    const before = this.shelves(rows);
    const next = new Set(this.joined);
    join ? next.add(row) : next.delete(row);
    const after = this.copyWith({ joined: next, arrangements: new Map() });
    const arrangements = new Map();
    for (const s of after.shelves(rows)) {
      const a = before.find((b) => b.contains(s.first)).arrangement;
      if (a !== 'baseOut') arrangements.set(s.first, a);
    }
    return after.copyWith({ arrangements });
  }

  withArrangement(shelfFirst, a) {
    const next = new Map(this.arrangements);
    a === 'baseOut' ? next.delete(shelfFirst) : next.set(shelfFirst, a);
    return this.copyWith({ arrangements: next });
  }

  copyWith({ rowOneAtTop, colOneAtLeft, joined, arrangements } = {}) {
    return new CellarLayout({
      cellar: this.cellar,
      rowOneAtTop: rowOneAtTop ?? this.rowOneAtTop,
      colOneAtLeft: colOneAtLeft ?? this.colOneAtLeft,
      joined: joined ?? this.joined,
      arrangements: arrangements ?? this.arrangements,
    });
  }

  /** Valeur JSON (rangée dans le réglage `cellar.layout.<cave>`). */
  encode() {
    return {
      rowOneAtTop: this.rowOneAtTop,
      colOneAtLeft: this.colOneAtLeft,
      joined: [...this.joined].sort((a, b) => a - b),
      arrangements: Object.fromEntries([...this.arrangements].map(([k, v]) => [String(k), v])),
    };
  }

  /**
   * Réglages par défaut si absents ou illisibles (objet ou texte JSON). Les anciens
   * niveaux d'accès saisis à la main (`levels`) sont ignorés : l'accès est calculé.
   */
  static decode(cellar, json) {
    if (json == null) return new CellarLayout({ cellar });
    try {
      const m = typeof json === 'string' ? JSON.parse(json) : json;
      if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('illisible');
      const bool = (v, def) => {
        if (v == null) return def;
        if (typeof v !== 'boolean') throw new Error('illisible');
        return v;
      };
      const joined = new Set();
      for (const r of m.joined ?? []) {
        if (typeof r !== 'number') throw new Error('illisible');
        joined.add(Math.trunc(r));
      }
      const arrangements = new Map();
      for (const [k, v] of Object.entries(m.arrangements ?? {})) {
        if (!/^-?\d+$/.test(k) || !SHELF_ARRANGEMENTS.includes(v)) throw new Error('illisible');
        arrangements.set(Number(k), v);
      }
      return new CellarLayout({
        cellar,
        rowOneAtTop: bool(m.rowOneAtTop, true),
        colOneAtLeft: bool(m.colOneAtLeft, true),
        joined,
        arrangements,
      });
    } catch {
      return new CellarLayout({ cellar });
    }
  }
}

/** Clé de réglage d'une cave. */
export const cellarLayoutSettingKey = (cellar) => `cellar.layout.${cellar}`;

/** Dimensions et emplacements existants d'une cave (d'après PLOC). positions : [[r, c]…]. */
export class CellarGeometry {
  constructor(positions) {
    const list = [...positions];
    /** Emplacements existants (une grille PLOC peut avoir des trous) : Map clé → [r, c], dans l'ordre reçu. */
    this.slots = new Map();
    for (const [r, c] of list) if (!this.slots.has(posKey(r, c))) this.slots.set(posKey(r, c), [r, c]);
    this.rows = list.length ? Math.max(...list.map((p) => p[0])) : 0;
    this.cols = list.length ? Math.max(...list.map((p) => p[1])) : 0;
  }
  has(row, col) { return this.slots.has(posKey(row, col)); }
}

// ---------------------------------------------------------------------------
// Accès calculé
// ---------------------------------------------------------------------------

/** Poids des critères d'accès (leur somme vaut 1). */
const W_LAYER = 0.4; // couche dans la pile (au contact de la clayette)
const W_ABOVE = 0.2; // bouteilles posées dessus
const W_BACK = 0.25; // derrière, bouchon vers la porte (quinconce)
const W_SHELF = 0.15; // hauteur de la clayette (faible)

/**
 * Ce qu'on sait d'un emplacement, d'après la structure de la cave :
 * pos, shelf, shelfIndex (0 = clayette du haut), shelfCount, layer (0 = couche du haut
 * de la pile ; rowCount − 1 = sur la clayette), back (derrière, en quinconce),
 * supports (positions sur lesquelles repose la bouteille ; vide = sur la clayette),
 * restingOn (positions posées directement dessus), above (nombre d'emplacements
 * au-dessus), access (0 difficile → 2 facile).
 */
export class SlotInfo {
  constructor(o) { Object.assign(this, o); }
  get onShelf() { return this.layer === this.shelf.rowCount - 1; }
}

/** Structure d'une cave : clayettes, appuis et accès de chaque emplacement. */
export class CellarStructure {
  constructor(g, l) {
    const shelves = l.shelves(g.rows);
    // Ordre physique, de haut en bas.
    const physical = l.rowOneAtTop ? shelves : [...shelves].reverse();
    const supports = new Map(); // clé → [[r, c]…]
    const where = new Map(); // clé → [clayette, index, couche]
    for (let si = 0; si < physical.length; si++) {
      const sh = physical[si];
      const rows = [];
      for (let r = sh.first; r <= sh.last; r++) rows.push(r);
      const topDown = l.rowOneAtTop ? rows : [...rows].reverse();
      for (let li = 0; li < topDown.length; li++) {
        const r = topDown[li];
        const below = li + 1 < topDown.length ? topDown[li + 1] : null;
        for (let c = 1; c <= g.cols; c++) {
          if (!g.has(r, c)) continue;
          const k = posKey(r, c);
          where.set(k, [sh, si, li]);
          if (below == null) {
            supports.set(k, []);
          } else if (isStaggered(sh.arrangement)) {
            const side = [c - 1, c + 1].filter((cc) => g.has(below, cc)).map((cc) => [below, cc]);
            supports.set(k, side.length ? side : g.has(below, c) ? [[below, c]] : []);
          } else {
            supports.set(k, g.has(below, c) ? [[below, c]] : []);
          }
        }
      }
    }

    const resting = new Map();
    for (const [k, list] of supports) {
      for (const s of list) {
        const sk = posKey(...s);
        if (!resting.has(sk)) resting.set(sk, []);
        resting.get(sk).push(keyPos(k));
      }
    }
    const aboveOf = (k) => {
      const seen = new Set();
      const todo = (resting.get(k) ?? []).map((p) => posKey(...p));
      while (todo.length) {
        const x = todo.pop();
        if (!seen.has(x)) {
          seen.add(x);
          for (const p of resting.get(x) ?? []) todo.push(posKey(...p));
        }
      }
      return seen;
    };

    const infos = new Map();
    for (const [k, p] of g.slots) {
      const [sh, si, li] = where.get(k);
      const back = isBack(sh.arrangement, p[1], sh.rowCount - 1 - li);
      const above = aboveOf(k).size;
      const layerPart = sh.rowCount > 1 ? li / (sh.rowCount - 1) : 0.0;
      const shelfPart = physical.length > 1 ? si / (physical.length - 1) : 0.0;
      const penalty = W_LAYER * layerPart + W_ABOVE * (above / (above + 1)) + W_BACK * (back ? 1 : 0) + W_SHELF * shelfPart;
      infos.set(k, new SlotInfo({
        pos: p,
        shelf: sh,
        shelfIndex: si,
        shelfCount: physical.length,
        layer: li,
        back,
        supports: supports.get(k),
        restingOn: resting.get(k) ?? [],
        above,
        access: 2 * (1 - penalty),
      }));
    }
    /** Clayettes, dans l'ordre des lignes PLOC. */
    this.shelves = shelves;
    /** Map clé « r,c » → SlotInfo. */
    this.slots = infos;
  }

  /** SlotInfo de la position [r, c] (ou null). */
  at(r, c) { return this.slots.get(posKey(r, c)) ?? null; }

  /** Lignes PLOC après lesquelles commence une autre clayette. */
  get shelfEnds() {
    return new Set(this.shelves.slice(0, -1).map((s) => s.last));
  }
}

/** Explication de l'accès d'un emplacement, en une phrase. */
export function describeSlot(i) {
  const pos = (p) => `L${p[0]}·C${p[1]}`;
  const parts = [
    i.shelfCount === 1
      ? `clayette ${i.shelf.label}`
      : i.shelfIndex === 0
        ? `clayette du haut (${i.shelf.label})`
        : i.shelfIndex === i.shelfCount - 1
          ? `clayette du bas (${i.shelf.label})`
          : `clayette ${i.shelfIndex + 1}/${i.shelfCount} (${i.shelf.label})`,
  ];
  if (i.shelf.rowCount > 1) {
    parts.push(i.layer === 0 ? 'en haut de la pile' : i.onShelf ? 'sur la clayette' : `couche ${i.layer + 1}/${i.shelf.rowCount}`);
  }
  if (isStaggered(i.shelf.arrangement)) parts.push(i.back ? 'derrière (bouchon vers toi)' : 'devant (cul vers toi)');
  if (i.supports.length) parts.push(`repose sur ${i.supports.map(pos).join(' et ')}`);
  if (i.restingOn.length) parts.push(`porte ${i.restingOn.map(pos).join(' et ')}`);
  if (i.above > i.restingOn.length) parts.push(`${i.above} bouteilles à enlever avant`);
  return parts.join(' · ');
}

/** Accès « 1,4 » (une décimale, virgule). */
export const formatAccess = (a) => a.toFixed(1).replace('.', ',');

// Estimation de l'apogée (port de lib/features/apogee/domain/apogee_estimator.dart).
// Hors ligne, sans IA : règles modifiables + habitudes apprises des apogées
// déjà saisies dans PLOC (voir ARCHITECTURE.md § 12.1).

import { normalizeKey } from '../../../core/normalize.js';

// ---------------------------------------------------------------------------
// Utilitaires (sémantique Dart)
// ---------------------------------------------------------------------------

/** Comparaison de textes par unités de code (String.compareTo de Dart). */
export const compareCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** num.round() de Dart : moitié arrondie en s'éloignant de zéro. */
const roundHalfAway = (x) => (x < 0 ? -Math.round(-x) : Math.round(x));

// ---------------------------------------------------------------------------
// Règles
// ---------------------------------------------------------------------------

/**
 * Règle d'apogée : critères + fenêtre en années après le millésime.
 * Critères vides = « peu importe ». Une règle s'applique si tous ses critères
 * non vides correspondent (au moins une valeur par critère).
 */
export class ApogeeRule {
  constructor({ id, label = '', colors = [], regions = [], keywords = [], from, to }) {
    this.id = id;
    this.label = label;
    /** Clés de couleur normalisées (`rouge`, `blanc`…). */
    this.colors = new Set(colors);
    /** Clés de région normalisées (`alsace`, `vallee du rhone`…). */
    this.regions = new Set(regions);
    /** Mots-clés cherchés dans le nom, l'appellation, le classement, la cuvée. */
    this.keywords = [...keywords];
    /** Années après le millésime : début et fin de la fenêtre. */
    this.from = from;
    this.to = to;
  }

  /** Plus une règle est précise, plus elle a la priorité. */
  get specificity() {
    return (this.colors.size ? 1 : 0) + (this.regions.size ? 1 : 0) + (this.keywords.length ? 2 : 0);
  }

  get hasKeywords() {
    return this.keywords.length > 0;
  }

  matches(f) {
    // Libellés ou clés acceptés : comparaison après normalisation.
    if (this.colors.size && ![...this.colors].map(normalizeKey).includes(f.colorKey)) return false;
    if (this.regions.size && ![...this.regions].map(normalizeKey).includes(f.regionKey)) return false;
    // Mots entiers seulement : « Fleurie » ne doit pas trouver « Fleuriet ».
    if (this.keywords.length && !this.keywords.some((k) => f.searchText.includes(` ${wordsKey(k)} `))) return false;
    return true;
  }

  copyWith(patch = {}) {
    return new ApogeeRule({
      id: this.id,
      label: patch.label ?? this.label,
      colors: patch.colors ?? this.colors,
      regions: patch.regions ?? this.regions,
      keywords: patch.keywords ?? this.keywords,
      from: patch.from ?? this.from,
      to: patch.to ?? this.to,
    });
  }

  toJSON() {
    const m = { id: this.id, label: this.label };
    if (this.colors.size) m.colors = [...this.colors];
    if (this.regions.size) m.regions = [...this.regions];
    if (this.keywords.length) m.keywords = [...this.keywords];
    m.from = this.from;
    m.to = this.to;
    return m;
  }

  static fromJSON(m) {
    if (typeof m.id !== 'string' || typeof m.from !== 'number' || typeof m.to !== 'number') throw new Error('règle illisible');
    const strings = (v) => {
      if (v == null) return [];
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new Error('règle illisible');
      return v;
    };
    return new ApogeeRule({
      id: m.id,
      label: typeof m.label === 'string' ? m.label : '',
      colors: strings(m.colors),
      regions: strings(m.regions),
      keywords: strings(m.keywords),
      from: Math.trunc(m.from),
      to: Math.trunc(m.to),
    });
  }

  /** Ex. « +2 à +6 ans ». */
  get windowLabel() {
    return offsetsLabel(this.from, this.to);
  }
}

export function offsetsLabel(from, to) {
  const y = (n) => (n >= 0 ? `+${n}` : `${n}`);
  return from === to ? `${y(from)} ans` : `${y(from)} à ${y(to)} ans`;
}

/** Règles → valeur JSON (rangée telle quelle dans le réglage `apogee.rules`). */
export const encodeRules = (rules) => rules.map((r) => r.toJSON());

/** `null` si illisible (on revient alors aux règles par défaut). Accepte un tableau ou un texte JSON. */
export function decodeRules(json) {
  if (json == null) return null;
  try {
    const list = typeof json === 'string' ? JSON.parse(json) : json;
    if (!Array.isArray(list)) return null;
    return list.map((m) => ApogeeRule.fromJSON(m));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Vin à estimer
// ---------------------------------------------------------------------------

/** Texte réduit à ses mots : minuscules, sans accents ni ponctuation (« Moulin-à-Vent » → « moulin a vent »). */
export const wordsKey = (s) => normalizeKey(s).replace(/[^a-z0-9]+/g, ' ').trim();

/** Ce qu'il faut savoir d'un vin pour estimer son apogée (vin PLOC ou vin noté au salon). */
export class WineFacts {
  constructor({ name = '', color = '', region = '', country = '', appellation = '', classification = '', cuvee = '', vintage = null, purchaseYear = null }) {
    this.name = name;
    this.color = color;
    this.region = region;
    this.country = country;
    this.appellation = appellation;
    this.classification = classification;
    this.cuvee = cuvee;
    this.vintage = vintage ?? null;
    this.purchaseYear = purchaseYear ?? null;
    this.colorKey = normalizeKey(color);
    this.regionKey = normalizeKey(region);
    /** Mots normalisés séparés par des espaces, encadrés d'espaces. */
    this.searchText = ` ${wordsKey(`${name} ${appellation} ${classification} ${cuvee}`)} `;
  }

  /** Vin PLOC (forme de core/data.js). */
  static fromWine(w, { purchaseYear = null } = {}) {
    return new WineFacts({
      name: w.name, color: w.color, region: w.region, country: w.country,
      appellation: w.appellation, classification: w.classification, cuvee: w.cuvee,
      vintage: w.vintage, purchaseYear,
    });
  }
}

// ---------------------------------------------------------------------------
// Habitudes (apprises des apogées déjà saisies dans PLOC)
// ---------------------------------------------------------------------------

/** { label (ex. « Alsace blanc » ou « blanc »), count, from, to (écarts médians apogée − millésime) } */
export class HabitStat {
  constructor({ label, count, from, to }) {
    Object.assign(this, { label, count, from, to });
  }
}

export class Habits {
  /** byRegionColor : clé `<région>|<couleur>` ; byColor : clé `<couleur>`. */
  constructor({ byRegionColor = new Map(), byColor = new Map() } = {}) {
    this.byRegionColor = byRegionColor;
    this.byColor = byColor;
  }

  static minSamples = 3;

  forRegionColor(f) {
    const h = this.byRegionColor.get(`${f.regionKey}|${f.colorKey}`);
    return h && h.count >= Habits.minSamples && f.regionKey !== '' ? h : null;
  }

  forColor(f) {
    const h = this.byColor.get(f.colorKey);
    return h && h.count >= Habits.minSamples ? h : null;
  }

  /** Groupes suffisamment fournis, du plus au moins d'exemples. */
  get usable() {
    return [
      ...[...this.byRegionColor.values()].filter((h) => h.count >= Habits.minSamples),
      ...[...this.byColor.values()].filter((h) => h.count >= Habits.minSamples),
    ].sort((a, b) => b.count - a.count);
  }
}

function median(v) {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : roundHalfAway((s[m - 1] + s[m]) / 2);
}

/** Écarts médians sur les vins dont l'apogée et le millésime sont connus. */
export function learnHabits(wines) {
  const rc = new Map();
  const c = new Map();
  for (const w of wines) {
    if (w.vintage == null || w.apogeeStart == null || w.apogeeEnd == null) continue;
    const color = normalizeKey(w.color);
    if (color === '') continue;
    const from = w.apogeeStart - w.vintage, to = w.apogeeEnd - w.vintage;
    if (from < -1 || to > 60) continue; // saisie aberrante
    const colorLabel = w.color.toLowerCase();
    const regionKey = w.regionKey ?? normalizeKey(w.region);
    if (regionKey !== '') {
      const k = `${regionKey}|${color}`;
      if (!rc.has(k)) rc.set(k, [`${w.region} ${colorLabel}`, [], []]);
      const e = rc.get(k);
      e[1].push(from);
      e[2].push(to);
    }
    if (!c.has(color)) c.set(color, [colorLabel, [], []]);
    const e = c.get(color);
    e[1].push(from);
    e[2].push(to);
  }
  const stat = (e) => new HabitStat({ label: e[0], count: e[1].length, from: median(e[1]), to: median(e[2]) });
  return new Habits({
    byRegionColor: new Map([...rc].map(([k, v]) => [k, stat(v)])),
    byColor: new Map([...c].map(([k, v]) => [k, stat(v)])),
  });
}

// ---------------------------------------------------------------------------
// Estimation
// ---------------------------------------------------------------------------

export const ApogeeSource = Object.freeze({ rule: 'rule', habit: 'habit', fallback: 'fallback' });

/**
 * Résultat d'une estimation.
 * start, end : années incluses ; source ; reason (ce qui a été retenu, ex. « tes Alsace blancs (5 vins) : +1 à +4 ans ») ;
 * baseNote (point de départ, ex. « millésime 2022 ») ; alternatives (autres pistes non retenues).
 */
export class ApogeeEstimate {
  constructor({ start, end, source, reason, baseNote, alternatives = [] }) {
    Object.assign(this, { start, end, source, reason, baseNote, alternatives });
  }

  get window() {
    return this.start === this.end ? `${this.start}` : `${this.start} – ${this.end}`;
  }

  /** Format PLOC : « 2026/2031 » (ou « 2030 »). */
  get plocText() {
    return this.start === this.end ? `${this.start}` : `${this.start}/${this.end}`;
  }
}

/** Fenêtre par défaut quand rien ne correspond. */
const FALLBACK_FROM = 1, FALLBACK_TO = 5;

export function estimateApogee(f, { rules, habits, currentYear }) {
  const base = f.vintage ?? f.purchaseYear ?? currentYear;
  const baseNote = f.vintage != null
    ? `millésime ${f.vintage}`
    : f.purchaseYear != null
      ? `sans millésime : prêt à boire dès l’achat (${f.purchaseYear})`
      : 'sans millésime : prêt à boire dès cette année';

  const matching = rules.filter((r) => r.matches(f)).sort((a, b) => b.specificity - a.specificity);
  const rule = matching[0] ?? null;
  const habitRC = habits.forRegionColor(f);
  const habitC = habits.forColor(f);

  const ruleText = (r) => `règle « ${r.label} » : ${r.windowLabel}`;
  const habitText = (h) => `tes ${h.label} (${h.count} vins) : ${offsetsLabel(h.from, h.to)}`;

  // Ordre de priorité (voir ARCHITECTURE.md § 12.1).
  const candidates = [];
  if (rule && rule.hasKeywords) candidates.push([rule.from, rule.to, ApogeeSource.rule, ruleText(rule)]);
  if (habitRC) candidates.push([habitRC.from, habitRC.to, ApogeeSource.habit, habitText(habitRC)]);
  if (rule && !rule.hasKeywords && rule.regions.size) candidates.push([rule.from, rule.to, ApogeeSource.rule, ruleText(rule)]);
  if (habitC) candidates.push([habitC.from, habitC.to, ApogeeSource.habit, habitText(habitC)]);
  if (rule && !rule.hasKeywords && !rule.regions.size) candidates.push([rule.from, rule.to, ApogeeSource.rule, ruleText(rule)]);
  const pick = candidates[0] ?? [
    FALLBACK_FROM, FALLBACK_TO, ApogeeSource.fallback,
    `aucune règle : ${offsetsLabel(FALLBACK_FROM, FALLBACK_TO)} par défaut`,
  ];
  const alternatives = [...new Set(candidates.slice(1).map((c) => c[3]))].filter((t) => t !== pick[3]);

  // Sans millésime : vin vendu prêt à boire, la fenêtre part de l'achat (même durée que la règle).
  const width = Math.min(100, Math.max(0, pick[1] - pick[0]));
  const start = f.vintage == null ? base : base + pick[0];
  let end = f.vintage == null ? base + width : base + pick[1];
  if (end < start) end = start;
  return new ApogeeEstimate({ start, end, source: pick[2], reason: pick[3], baseNote, alternatives });
}

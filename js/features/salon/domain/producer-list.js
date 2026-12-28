// Liste des producteurs d'un salon : tags, tri, filtres
// (port de lib/features/salon/domain/producer_list.dart).

import { cleanLabel, normalizeKey } from '../../../core/normalize.js';

// ---------------------------------------------------------------------------
// Appellations recherchées et modes de culture (tags)
// ---------------------------------------------------------------------------

/** Liste JSON enregistrée → libellés (vide si absent ou illisible). */
export function decodeTags(json) {
  if (json == null || json === '') return [];
  try {
    const list = JSON.parse(json);
    return Array.isArray(list) ? cleanTags(list) : [];
  } catch {
    return [];
  }
}

const cleanTags = (list) => list.filter((t) => typeof t === 'string').map(cleanLabel).filter((t) => t !== '');

/** Tags enregistrés (tableau, ou ancien JSON) → libellés. */
export function tagsOf(value) {
  if (Array.isArray(value)) return cleanTags(value);
  if (typeof value === 'string') return decodeTags(value);
  return [];
}

/** Libellés sans doublons (insensible à la casse et aux accents), premier gardé. */
export function uniqueTags(tags) {
  const seen = new Set();
  const out = [];
  for (const raw of tags) {
    const t = cleanLabel(raw);
    if (t === '' || seen.has(normalizeKey(t))) continue;
    seen.add(normalizeKey(t));
    out.push(t);
  }
  return out;
}

/** Modes de culture proposés d'office (on peut en saisir d'autres). */
export const defaultCultures = ['HVE', 'Bio', 'Biodynamie'];

export const appellationTags = (p) => tagsOf(p.appellations);
export const cultureTags = (p) => tagsOf(p.cultures);

// ---------------------------------------------------------------------------
// Tri
// ---------------------------------------------------------------------------

export const PRODUCER_SORTS = [
  { value: 'name', label: 'Nom' },
  { value: 'region', label: 'Région' },
  { value: 'stand', label: 'Stand' },
];

const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);

/** Comparaison « naturelle » : B2 < B12, 9 < 10 ; casse et accents ignorés. */
export function naturalCompare(a, b) {
  const pa = normalizeKey(a).match(/\d+|\D+/g) ?? [];
  const pb = normalizeKey(b).match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < pa.length && i < pb.length; i++) {
    const x = pa[i], y = pb[i];
    const digits = /^\d+$/.test(x) && /^\d+$/.test(y);
    const c = digits ? cmp(Number(x), Number(y)) : cmp(x, y);
    if (c !== 0) return c;
  }
  return cmp(pa.length, pb.length);
}

/** Valeurs vides en dernier, puis ordre naturel. */
function emptyLast(a, b) {
  if ((a === '') !== (b === '')) return a === '' ? 1 : -1;
  return naturalCompare(a, b);
}

// ---------------------------------------------------------------------------
// Filtres
// ---------------------------------------------------------------------------

/**
 * Filtres de la liste des producteurs. Dans un même filtre, plusieurs choix
 * = « l'un ou l'autre » ; entre région, appellation et culture = « et ».
 * Clés normalisées ('' = région non précisée).
 */
export class ProducerFilter {
  constructor({ regionKeys = [], appellationKeys = [], cultureKeys = [] } = {}) {
    this.regionKeys = new Set(regionKeys);
    this.appellationKeys = new Set(appellationKeys);
    this.cultureKeys = new Set(cultureKeys);
  }

  get isEmpty() {
    return this.count === 0;
  }

  get count() {
    return this.regionKeys.size + this.appellationKeys.size + this.cultureKeys.size;
  }

  matches(p) {
    if (this.regionKeys.size && !this.regionKeys.has(p.regionKey ?? '')) return false;
    if (this.appellationKeys.size && !appellationTags(p).some((t) => this.appellationKeys.has(normalizeKey(t)))) return false;
    if (this.cultureKeys.size && !cultureTags(p).some((t) => this.cultureKeys.has(normalizeKey(t)))) return false;
    return true;
  }

  copyWith(patch) {
    return new ProducerFilter({
      regionKeys: patch.regionKeys ?? this.regionKeys,
      appellationKeys: patch.appellationKeys ?? this.appellationKeys,
      cultureKeys: patch.cultureKeys ?? this.cultureKeys,
    });
  }
}

/** Producteurs filtrés puis triés (le nom départage toujours). sort : 'name' | 'region' | 'stand'. */
export function filterAndSortProducers(producers, sort = 'name', filter = new ProducerFilter()) {
  const out = producers.filter((p) => filter.matches(p));
  out.sort((a, b) => {
    const c = sort === 'region' ? emptyLast(a.region ?? '', b.region ?? '')
      : sort === 'stand' ? emptyLast(a.stand ?? '', b.stand ?? '')
        : 0;
    return c !== 0 ? c : naturalCompare(a.producerName, b.producerName);
  });
  return out;
}

/** Choix d'un filtre : [{ key, label, count }] par libellé. */
export function regionOptions(producers) {
  const acc = new Map();
  for (const p of producers) {
    const label = p.region ? p.region : 'Région non précisée';
    const key = p.regionKey ?? '';
    const [l, n] = acc.get(key) ?? [label, 0];
    acc.set(key, [l, n + 1]);
  }
  return sorted(acc);
}

function tagOptions(producers, tagsFn) {
  const acc = new Map();
  for (const p of producers) {
    for (const t of tagsFn(p)) {
      const k = normalizeKey(t);
      const [l, n] = acc.get(k) ?? [t, 0];
      acc.set(k, [l, n + 1]);
    }
  }
  return sorted(acc);
}

export const appellationOptions = (producers) => tagOptions(producers, appellationTags);

/** Modes de culture : d'abord HVE, Bio, Biodynamie, puis les autres. */
export function cultureOptions(producers) {
  return tagOptions(producers, cultureTags).sort((a, b) => cultureRank(a.label) - cultureRank(b.label) || naturalCompare(a.label, b.label));
}

/** Position d'un mode de culture : HVE, Bio, Biodynamie, puis les autres. */
export function cultureRank(label) {
  const i = defaultCultures.findIndex((d) => normalizeKey(d) === normalizeKey(label));
  return i < 0 ? defaultCultures.length : i;
}

const sorted = (acc) => [...acc].map(([key, [label, count]]) => ({ key, label, count })).sort((a, b) => naturalCompare(a.label, b.label));

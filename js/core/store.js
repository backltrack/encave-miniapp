// Stockage des données Encave (plans, salons, historique, réglages…).
//
// Dans PLOC : sdk.storage (clé/valeur JSON, synchronisé avec la cave, partagé
// entre toutes les mini-apps : toutes les clés sont préfixées par « encave. »).
// Hors PLOC : localStorage (démo).

import { hasSdk } from './data.js';

const PREFIX = 'encave.';

const local = {
  async get(key, def) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? def : JSON.parse(raw);
    } catch {
      return def;
    }
  },
  async set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage indisponible */ }
  },
  async remove(key) {
    try { localStorage.removeItem(key); } catch { /* idem */ }
  },
};

const backend = () => (hasSdk() ? sdk.storage : local);
const cache = new Map();

/** Valeur brute (copie profonde, pour qu'une modification locale ne touche pas le cache). */
export async function kvGet(key, def = null) {
  const k = PREFIX + key;
  if (!cache.has(k)) cache.set(k, await backend().get(k, null));
  const v = cache.get(k);
  return v == null ? def : structuredClone(v);
}

export async function kvSet(key, value) {
  const k = PREFIX + key;
  if (value == null) {
    cache.delete(k);
    await backend().remove(k);
    return;
  }
  cache.set(k, structuredClone(value));
  await backend().set(k, value);
}

export const kvRemove = (key) => kvSet(key, null);

/** Vide le cache mémoire (ex. au retour au premier plan, si un autre appareil a synchronisé). */
export const clearStoreCache = () => cache.clear();

/**
 * Collection de documents { id, ... } rangée sous une seule clé (peu d'appels au pont natif).
 * Les ids sont des entiers croissants.
 */
export function collection(name) {
  const key = `col.${name}`;
  const read = async () => (await kvGet(key, null)) ?? { next: 1, items: [] };
  return {
    async all() {
      return (await read()).items;
    },
    async get(id) {
      return (await read()).items.find((d) => d.id === id) ?? null;
    },
    async where(fn) {
      return (await read()).items.filter(fn);
    },
    /** Ajoute un document, renvoie son id. */
    async insert(doc) {
      const c = await read();
      const id = c.next;
      c.items.push({ ...doc, id });
      c.next = id + 1;
      await kvSet(key, c);
      return id;
    },
    /** Remplace (ou fusionne avec `patch`) le document d'id `doc.id`. */
    async update(doc, { merge = false } = {}) {
      const c = await read();
      const i = c.items.findIndex((d) => d.id === doc.id);
      if (i < 0) return false;
      c.items[i] = merge ? { ...c.items[i], ...doc } : doc;
      await kvSet(key, c);
      return true;
    },
    /** Supprime les documents qui vérifient `fn`. Renvoie les supprimés. */
    async removeWhere(fn) {
      const c = await read();
      const removed = c.items.filter(fn);
      if (removed.length === 0) return [];
      c.items = c.items.filter((d) => !fn(d));
      await kvSet(key, c);
      return removed;
    },
    async remove(id) {
      return (await this.removeWhere((d) => d.id === id)).length > 0;
    },
    /** Modifie plusieurs documents en une écriture. `fn` renvoie le document modifié ou undefined. */
    async updateWhere(pred, fn) {
      const c = await read();
      let n = 0;
      c.items = c.items.map((d) => {
        if (!pred(d)) return d;
        n++;
        return fn({ ...d }) ?? d;
      });
      if (n) await kvSet(key, c);
      return n;
    },
  };
}

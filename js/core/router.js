// Navigation par hash (#/stats, #/plans/3?x=1) : reste sur le domaine de la mini-app.
//
// Une route : { path: '/plans/:id', render: async (ctx) => Node }.
// ctx = { params, query, data, state, refresh(), navigate(path), replace(path), back() }
//   - data  : données PLOC courantes (core/data.js)
//   - state : objet conservé entre deux refresh() de la même URL (onglet ouvert, sections dépliées…)
//   - refresh() : redessine la page courante (garde le défilement).

import { getData } from './data.js';
import { errorBox, loading, page } from './ui.js';

const routes = [];
const states = new Map();
let root = null;
let renderToken = 0;

export function registerRoutes(list) {
  for (const r of list) {
    const keys = [];
    const re = new RegExp('^' + r.path.replace(/:([a-zA-Z]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
    routes.push({ ...r, re, keys });
  }
}

export const currentPath = () => decodeURI(location.hash.replace(/^#/, '') || '/');
export const navigate = (path) => { location.hash = path; };
export const replace = (path) => { history.replaceState(null, '', '#' + path); render(); };
export const back = (fallback = '/') => (history.length > 1 ? history.back() : navigate(fallback));

/** Redessine la page courante en gardant la position de défilement. */
export function refresh() {
  return render({ keepScroll: true });
}

export function startRouter(container) {
  root = container;
  window.addEventListener('hashchange', () => render());
  return render();
}

async function render({ keepScroll = false } = {}) {
  const token = ++renderToken;
  const full = currentPath();
  const [path, qs] = full.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs ?? ''));
  const scroll = keepScroll ? window.scrollY : 0;
  let match = null, params = {};
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) {
      match = r;
      params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      break;
    }
  }
  if (!match) {
    root.replaceChildren(page({ title: 'Page introuvable', back: () => navigate('/') }, errorBox(new Error(path))));
    return;
  }
  if (!states.has(full)) states.set(full, {});
  const ctx = { params, query, data: getData(), state: states.get(full), refresh, navigate, replace, back, path: full };
  if (!keepScroll) root.replaceChildren(loading());
  let node;
  try {
    node = await match.render(ctx);
  } catch (e) {
    console.error(e);
    node = page({ title: 'Erreur', back: () => back() }, errorBox(e));
  }
  if (token !== renderToken) return; // une navigation plus récente a eu lieu
  root.replaceChildren(node);
  window.scrollTo(0, scroll);
}

// Composants d'interface partagés (DOM natif, aucune dépendance).
//
// Règle de sécurité : les textes passent toujours par des nœuds texte
// (h(..., 'texte')), jamais par innerHTML. Seuls les SVG statiques d'icônes
// sont construits en balisage.

import { hasSdk } from './data.js';
import { cycled, other } from './palette.js';

// ---------------------------------------------------------------------------
// Construction du DOM
// ---------------------------------------------------------------------------

/**
 * h('div', { class: 'card', on: { click: fn }, style: { color: 'red' }, dataset: {...} }, enfants...)
 * Enfants : nœuds, textes, nombres, tableaux (aplatis) ; null/undefined/false ignorés.
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** Élément SVG (graphiques). */
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const c of children.flat(Infinity)) if (c) el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

export const frag = (...children) => {
  const f = document.createDocumentFragment();
  append(f, children);
  return f;
};

// ---------------------------------------------------------------------------
// Formats (français)
// ---------------------------------------------------------------------------

const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const dShort = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const dLong = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const dTime = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const asDate = (d) => (d instanceof Date ? d : d ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T00:00:00' : d) : null);

export const fmt = {
  int: (n) => nf0.format(n ?? 0),
  num: (n) => (n == null ? '' : nf2.format(n)),
  eur: (n) => (n == null ? '' : eur.format(n)),
  /** 05/12/2026 */
  date: (d) => (asDate(d) ? dShort.format(asDate(d)) : ''),
  /** 5 décembre 2026 */
  dateLong: (d) => (asDate(d) ? dLong.format(asDate(d)) : ''),
  dateTime: (d) => (asDate(d) ? dTime.format(asDate(d)) : ''),
  /** « 12 % » (arrondi) ; '' si total nul. */
  pct: (v, total) => (total ? `${Math.round((v * 100) / total)} %` : ''),
  /** plural(3, 'bouteille') → « 3 bouteilles » ; plural(1, 'vin') → « 1 vin ». */
  plural: (n, one, many = one + 's') => `${nf0.format(n)} ${Math.abs(n) >= 2 ? many : one}`,
  /** Période « du 01/01/2026 au 31/12/2026 ». */
  range: (r) => `${dShort.format(r.start)} – ${dShort.format(r.end)}`,
};

// ---------------------------------------------------------------------------
// Icônes (SVG statiques)
// ---------------------------------------------------------------------------

const ICONS = {
  back: 'M15 18l-6-6 6-6',
  chevron: 'M9 18l6-6-6-6',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5L20 7',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  heart: 'M12 20s-7-4.4-9.2-8.6C1.2 8.3 3 5 6.3 5c2 0 3.2 1.1 3.7 2 .5-.9 1.7-2 3.7-2C17 5 18.8 8.3 17.2 11.4 15 15.6 12 20 12 20z',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  wine: 'M8 3h8l-1 6a3 3 0 0 1-6 0L8 3zM12 15v6M8 21h8',
  stats: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 3',
  cart: 'M3 4h2l2.4 11h11l2-8H6.2M9 20a1 1 0 1 0 0-.01M18 20a1 1 0 1 0 0-.01',
  tent: 'M12 3L2 21h20L12 3zM12 3v18M8 21l4-7 4 7',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9',
  info: 'M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  swap: 'M7 4v16M7 4L3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4',
  filter: 'M3 5h18l-7 8v6l-4-2v-4z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
};

export function icon(name, { size = 20, cls = '' } = {}) {
  const s = svg('svg', { viewBox: '0 0 24 24', width: size, height: size, class: `icon ${cls}`, 'aria-hidden': 'true',
    fill: name === 'star-filled' || name === 'heart-filled' ? 'currentColor' : 'none',
    stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  s.appendChild(svg('path', { d: ICONS[name.replace('-filled', '')] ?? ICONS.info }));
  return s;
}

// ---------------------------------------------------------------------------
// Mise en page
// ---------------------------------------------------------------------------

/**
 * Page complète : barre de titre (retour, titre, actions) + contenu.
 * actions : [{ icon, label, onClick }] (boutons icône) ou nœuds.
 */
export function page({ title, subtitle, back, actions = [], tabs } = {}, ...content) {
  const bar = h('header', { class: 'appbar' },
    back ? h('button', { class: 'icon-btn', 'aria-label': 'Retour', on: { click: () => (typeof back === 'function' ? back() : history.back()) } }, icon('back')) : null,
    h('div', { class: 'appbar-title' }, h('h1', title), subtitle ? h('div', { class: 'appbar-sub' }, subtitle) : null),
    h('div', { class: 'appbar-actions' }, actions.map((a) => (a instanceof Node ? a : iconButton(a.icon, a.label, a.onClick)))),
  );
  return h('div', { class: 'page' }, bar, tabs ?? null, h('main', { class: 'content' }, content));
}

export const card = (...children) => h('section', { class: 'card' }, children);

/** Carte avec titre (et action à droite facultative). */
export function section(title, ...children) {
  let action = null;
  if (children[0] && children[0].action) action = children.shift().action;
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', title), action),
    children);
}

export const muted = (...t) => h('p', { class: 'muted' }, t);
export const row = (...children) => h('div', { class: 'row' }, children);
export const spacer = () => h('div', { class: 'spacer' });

/** Ligne de liste cliquable : titre, sous-titre, élément de fin. */
export function tile({ title, subtitle, leading, trailing, onClick, cls } = {}) {
  const tag = onClick ? 'button' : 'div';
  return h(tag, { class: ['tile', onClick && 'tile-btn', cls], on: onClick ? { click: onClick } : null, type: onClick ? 'button' : null },
    leading ? h('div', { class: 'tile-lead' }, leading) : null,
    h('div', { class: 'tile-body' }, h('div', { class: 'tile-title' }, title), subtitle ? h('div', { class: 'tile-sub' }, subtitle) : null),
    trailing != null ? h('div', { class: 'tile-trail' }, trailing) : onClick ? h('div', { class: 'tile-trail' }, icon('chevron', { size: 18 })) : null,
  );
}

export const list = (...items) => h('div', { class: 'list' }, items);

/** Paire libellé / valeur (petites statistiques). */
export function kpis(items) {
  return h('div', { class: 'kpis' }, items.map(({ label, value, hint, color }) =>
    h('div', { class: 'kpi' }, h('div', { class: 'kpi-value', style: color ? { color } : null }, value), h('div', { class: 'kpi-label' }, label), hint ? h('div', { class: 'kpi-hint' }, hint) : null)));
}

export function empty(message, action) {
  return h('div', { class: 'empty' }, h('p', message), action ?? null);
}

export const loading = (text = 'Chargement…') => h('div', { class: 'loading' }, h('div', { class: 'spinner' }), h('span', text));

export function errorBox(e) {
  return h('div', { class: 'error-box' }, h('strong', 'Une erreur est survenue'), h('p', String(e?.message ?? e)));
}

export const badge = (text, cls = '') => h('span', { class: `badge ${cls}` }, text);

// ---------------------------------------------------------------------------
// Boutons et champs
// ---------------------------------------------------------------------------

/** variant : 'primary' | 'secondary' | 'text' | 'danger' | 'tonal' */
export function button(label, onClick, { variant = 'secondary', iconName, disabled = false, small = false, title } = {}) {
  const b = h('button', { type: 'button', class: ['btn', `btn-${variant}`, small && 'btn-small'], disabled, title },
    iconName ? icon(iconName, { size: 18 }) : null, label ? h('span', label) : null);
  if (onClick) b.addEventListener('click', async (ev) => {
    if (b.disabled) return;
    b.disabled = true;
    try { await onClick(ev); } finally { if (b.isConnected) b.disabled = false; }
  });
  return b;
}

export function iconButton(name, label, onClick, { cls = '' } = {}) {
  return h('button', { type: 'button', class: `icon-btn ${cls}`, 'aria-label': label, title: label, on: { click: onClick } }, icon(name));
}

/** Bouton flottant en bas à droite (ajout). */
export function fab(label, onClick, iconName = 'plus') {
  return h('button', { type: 'button', class: 'fab', on: { click: onClick } }, icon(iconName), h('span', label));
}

/**
 * Puces de choix. options : [{ value, label, color? }].
 * multi=false : selected = valeur ; multi=true : selected = Set.
 */
export function chips(options, selected, onChange, { multi = false, wrap = true } = {}) {
  const isOn = (v) => (multi ? selected.has(v) : selected === v);
  return h('div', { class: ['chips', !wrap && 'chips-scroll'] }, options.map((o) =>
    h('button', {
      type: 'button',
      class: ['chip', isOn(o.value) && 'chip-on'],
      'aria-pressed': isOn(o.value) ? 'true' : 'false',
      on: { click: () => onChange(o.value) },
    }, o.color ? swatch(o.color) : null, o.label, o.count != null ? h('span', { class: 'chip-count' }, o.count) : null)));
}

/** Onglets. tabs : [{ id, label }]. */
export function tabBar(tabs, active, onChange) {
  return h('nav', { class: 'tabs', role: 'tablist' }, tabs.map((t) =>
    h('button', { type: 'button', role: 'tab', class: ['tab', t.id === active && 'tab-on'], 'aria-selected': t.id === active ? 'true' : 'false', on: { click: () => onChange(t.id) } },
      t.label, t.count != null ? h('span', { class: 'tab-count' }, t.count) : null)));
}

/** Champ libellé + contrôle. */
export const field = (label, control, hint) =>
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'field-hint' }, hint) : null);

export function input({ value = '', type = 'text', placeholder, onInput, onChange, min, max, step, list, inputmode, autofocus } = {}) {
  const el = h('input', { class: 'input', type, value: value ?? '', placeholder, min, max, step, list, inputmode, autofocus });
  if (onInput) el.addEventListener('input', () => onInput(el.value));
  if (onChange) el.addEventListener('change', () => onChange(el.value));
  return el;
}

export function textarea({ value = '', placeholder, rows = 3, onInput } = {}) {
  const el = h('textarea', { class: 'input', placeholder, rows });
  el.value = value ?? '';
  if (onInput) el.addEventListener('input', () => onInput(el.value));
  return el;
}

/** options : [{ value, label }] */
export function select(options, value, onChange) {
  const el = h('select', { class: 'input' }, options.map((o) => h('option', { value: String(o.value ?? ''), selected: String(o.value ?? '') === String(value ?? '') }, o.label)));
  if (onChange) el.addEventListener('change', () => onChange(el.value));
  return el;
}

export function checkbox(label, checked, onChange) {
  const box = h('input', { type: 'checkbox', checked: !!checked });
  box.addEventListener('change', () => onChange(box.checked));
  return h('label', { class: 'check' }, box, h('span', label));
}

/** Interrupteur. */
export function toggle(label, checked, onChange) {
  const box = h('input', { type: 'checkbox', role: 'switch', checked: !!checked });
  box.addEventListener('change', () => onChange(box.checked));
  return h('label', { class: 'switch' }, h('span', label), box);
}

/** Note de 0 à 5 étoiles (value null = non noté). */
export function stars(value, onChange, { size = 22 } = {}) {
  return h('div', { class: 'stars', role: 'radiogroup', 'aria-label': 'Note' }, [1, 2, 3, 4, 5].map((n) =>
    h('button', { type: 'button', class: ['star', (value ?? 0) >= n && 'star-on'], 'aria-label': `${n} sur 5`, disabled: !onChange,
      on: onChange ? { click: () => onChange(value === n ? n - 1 : n) } : null },
    icon((value ?? 0) >= n ? 'star-filled' : 'star', { size }))));
}

/** Champ de saisie numérique avec − / +. */
export function stepper(value, onChange, { min = 0, max = 9999, step = 1 } = {}) {
  const val = h('input', { class: 'input stepper-input', type: 'number', inputmode: 'numeric', value: value ?? '', min, max });
  const set = (v) => {
    const n = v === '' || v == null ? null : Math.max(min, Math.min(max, Math.round(Number(v))));
    val.value = n ?? '';
    onChange(n);
  };
  val.addEventListener('change', () => set(val.value));
  return h('div', { class: 'stepper' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Moins', on: { click: () => set((Number(val.value) || 0) - step) } }, '−'),
    val,
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Plus', on: { click: () => set((Number(val.value) || 0) + step) } }, '+'));
}

/**
 * Liste de tags : puces supprimables + champ avec suggestions (datalist).
 * Doublons (casse et accents ignorés) écartés. Entrée ou virgule pour ajouter.
 */
export function tagField({ values = [], suggestions = [], placeholder = 'Ajouter…', onChange }) {
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  let current = [...values];
  const listId = 'dl-' + Math.random().toString(36).slice(2);
  const wrap = h('div', { class: 'tagfield' });
  const inp = h('input', { class: 'input', placeholder, list: listId });
  const dl = h('datalist', { id: listId });
  const render = () => {
    wrap.replaceChildren(
      h('div', { class: 'chips' }, current.map((t) => h('span', { class: 'chip chip-on' }, t,
        h('button', { type: 'button', class: 'chip-x', 'aria-label': `Retirer ${t}`, on: { click: () => { current = current.filter((x) => x !== t); onChange(current); render(); } } }, '×')))),
      inp, dl);
    dl.replaceChildren(...suggestions.filter((s) => !current.some((c) => norm(c) === norm(s))).map((s) => h('option', { value: s })));
  };
  const add = () => {
    const parts = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
    for (const p of parts) if (!current.some((c) => norm(c) === norm(p))) current.push(suggestions.find((s) => norm(s) === norm(p)) ?? p);
    inp.value = '';
    onChange(current);
    render();
    inp.focus();
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  inp.addEventListener('input', () => {
    if (inp.value.includes(',') || suggestions.some((s) => s === inp.value)) add();
  });
  inp.addEventListener('blur', () => { if (inp.value.trim()) add(); });
  render();
  return wrap;
}

/** Choix multiple parmi des puces + « Autre » (valeur libre). */
export function choiceTags({ options, values = [], onChange }) {
  let current = [...values];
  const wrap = h('div');
  const render = () => {
    const all = [...options, ...current.filter((v) => !options.includes(v))];
    wrap.replaceChildren(h('div', { class: 'chips' },
      all.map((o) => h('button', { type: 'button', class: ['chip', current.includes(o) && 'chip-on'], on: { click: () => {
        current = current.includes(o) ? current.filter((x) => x !== o) : [...current, o];
        onChange(current); render();
      } } }, o)),
      h('button', { type: 'button', class: 'chip chip-add', on: { click: async () => {
        const v = (await prompt('Autre valeur', '', { placeholder: 'Ex. Nature' }))?.trim();
        if (v && !current.includes(v)) { current = [...current, v]; onChange(current); render(); }
      } } }, '+ Autre')));
  };
  render();
  return wrap;
}

/**
 * Champs Région (suggestions) + Pays (rempli quand une région connue est choisie).
 * known : [{ country, region }] ; onChange({ country, region }).
 */
export function regionFields({ country = '', region = '', known = [], onChange }) {
  const id = 'dl-' + Math.random().toString(36).slice(2);
  const dl = h('datalist', { id }, known.map((k) => h('option', { value: k.region }, k.country)));
  const regionIn = input({ value: region, placeholder: 'Ex. Bourgogne', list: id });
  const countryIn = input({ value: country, placeholder: 'Ex. France' });
  const emit = () => onChange({ country: countryIn.value.trim(), region: regionIn.value.trim() });
  regionIn.addEventListener('input', () => {
    const k = known.find((x) => x.region.toLowerCase() === regionIn.value.trim().toLowerCase());
    if (k && !countryIn.value.trim()) countryIn.value = k.country;
    if (k && countryIn.value.trim() !== k.country && countryIn.dataset.auto === '1') countryIn.value = k.country;
    if (k) countryIn.dataset.auto = '1';
    emit();
  });
  countryIn.addEventListener('input', () => { countryIn.dataset.auto = '0'; emit(); });
  return h('div', { class: 'grid2' }, field('Région', regionIn), field('Pays', countryIn), dl);
}

/** Régions connues triées et dédoublonnées, à partir des vins PLOC. */
export function knownRegions(wines, extra = []) {
  const seen = new Map();
  for (const w of [...wines, ...extra]) {
    if (!w.region) continue;
    const k = (w.country + '|' + w.region).toLowerCase();
    if (!seen.has(k)) seen.set(k, { country: w.country, region: w.region });
  }
  return [...seen.values()].sort((a, b) => a.region.localeCompare(b.region, 'fr'));
}

// ---------------------------------------------------------------------------
// Graphiques
// ---------------------------------------------------------------------------

/** Pastille de couleur avec fin contour (teintes pâles visibles). */
export const swatch = (color) => h('span', { class: 'swatch', style: { background: color } });

/**
 * Barres horizontales triées, une série.
 * items : [{ label, sublabel?, value, color?, onClick? }] ; max : valeur d'une barre pleine.
 */
export function barList(items, { max, color = 'var(--accent)', format = fmt.int, total } = {}) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return h('div', { class: 'barlist' }, items.map((i) => {
    const pct = Math.max(0, Math.min(100, (i.value * 100) / m));
    return h(i.onClick ? 'button' : 'div', { class: ['bar-row', i.onClick && 'bar-row-btn'], type: i.onClick ? 'button' : null, on: i.onClick ? { click: i.onClick } : null },
      h('div', { class: 'bar-text' },
        h('span', { class: 'bar-label' }, i.label, i.sublabel ? h('span', { class: 'bar-sub' }, i.sublabel) : null),
        h('span', { class: 'bar-value' }, format(i.value), total ? h('span', { class: 'bar-sub' }, ' ' + fmt.pct(i.value, total)) : null)),
      h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: { width: pct + '%', background: i.color ?? color } })));
  }));
}

/** Barre fine découpée en segments. segments : [{ value, color, label }] */
export function segmentedBar(segments, { height = 10 } = {}) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return h('div', { class: 'segbar', style: { height: height + 'px' } }, segments.filter((s) => s.value > 0).map((s) =>
    h('div', { class: 'seg', title: s.label ? `${s.label} : ${fmt.int(s.value)}` : null, style: { flexGrow: String(s.value / total), background: s.color } })));
}

/**
 * Anneau + légende. slices : [{ label, value, color? }].
 * Toucher une part affiche son nom au centre. Légende repliable au-delà de compactMax parts.
 */
export function donut(slices, { unit = '', legendName = 'parts', compactMax = 8, size = 168 } = {}) {
  const data = slices.filter((s) => s.value > 0);
  const total = data.reduce((s, x) => s + x.value, 0);
  const colors = data.map((s, i) => s.color ?? cycled(i, data.length, { circular: true }));
  const wrap = h('div', { class: 'donut' });
  if (!total) return empty('Aucune donnée');
  let selected = -1;
  const r = 70, cx = 80, cy = 80, stroke = 22, gap = data.length > 1 ? 1.2 : 0;
  const circ = 2 * Math.PI * r;
  const ring = svg('svg', { viewBox: '0 0 160 160', width: size, height: size, class: 'donut-svg', role: 'img', 'aria-label': `Répartition : ${data.map((d) => `${d.label} ${d.value}`).join(', ')}` });
  const center = h('div', { class: 'donut-center' });
  const paint = () => {
    ring.replaceChildren();
    let acc = 0;
    data.forEach((s, i) => {
      const len = (s.value / total) * circ;
      const seg = svg('circle', {
        cx, cy, r, fill: 'none', stroke: colors[i], 'stroke-width': selected === i ? stroke + 6 : stroke,
        'stroke-dasharray': `${Math.max(0, len - gap)} ${circ}`, 'stroke-dashoffset': -acc, transform: `rotate(-90 ${cx} ${cy})`,
        class: 'donut-seg', opacity: selected >= 0 && selected !== i ? 0.45 : 1,
      });
      seg.addEventListener('click', (e) => { e.stopPropagation(); selected = selected === i ? -1 : i; paint(); });
      ring.appendChild(seg);
      acc += len;
    });
    const s = data[selected];
    center.replaceChildren(
      h('div', { class: 'donut-big' }, fmt.int(s ? s.value : total)),
      h('div', { class: 'donut-small' }, s ? `${s.label} · ${fmt.pct(s.value, total)}` : unit));
  };
  ring.addEventListener('click', () => { selected = -1; paint(); });
  paint();
  const legendRows = data.map((s, i) => h('button', { type: 'button', class: 'legend-row', on: { click: () => { selected = selected === i ? -1 : i; paint(); } } },
    swatch(colors[i]), h('span', { class: 'legend-label' }, s.label), h('span', { class: 'legend-value' }, fmt.int(s.value)), h('span', { class: 'legend-pct' }, fmt.pct(s.value, total))));
  let legend;
  if (data.length <= compactMax) legend = h('div', { class: 'legend' }, legendRows);
  else legend = h('details', { class: 'legend legend-fold' }, h('summary', `Légende (${data.length} ${legendName})`), legendRows);
  wrap.append(h('div', { class: 'donut-ring' }, ring, center), legend);
  return wrap;
}

/** Couleur d'une jauge quantité / maximum : vert, orange en approche (≥ 80 %), rouge en dépassement. */
export function gaugeColor(value, max) {
  if (!max) return value > 0 ? 'var(--danger)' : 'var(--muted)';
  if (value > max) return 'var(--danger)';
  if (value >= max * 0.8) return 'var(--warn)';
  return 'var(--ok)';
}

/** Jauge quantité / maximum. */
export function gauge(value, max) {
  const pct = max ? Math.min(100, (value * 100) / max) : value > 0 ? 100 : 0;
  return h('div', { class: 'gauge' }, h('div', { class: 'gauge-fill', style: { width: pct + '%', background: gaugeColor(value, max) } }));
}

export { cycled, other };

// ---------------------------------------------------------------------------
// Dialogues (natifs PLOC si disponibles, sinon en page)
// ---------------------------------------------------------------------------

/** Notification courte. */
export async function toast(text) {
  if (hasSdk()) {
    try { return await sdk.dialog.toast(text); } catch { /* repli en page */ }
  }
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('toast-out'), 2200);
  setTimeout(() => t.remove(), 2600);
}

export async function alert(message, { title } = {}) {
  if (hasSdk()) return sdk.dialog.alert(title ? { title, message } : message);
  await sheet({ title: title ?? 'Information', content: h('p', message), actions: [{ label: 'OK', value: true, variant: 'primary' }] });
}

/** Confirmation. `true` si confirmée. */
export async function confirm(message, { title = 'Confirmer', okLabel = 'Confirmer', cancelLabel = 'Annuler', danger = false } = {}) {
  if (hasSdk()) return !!(await sdk.dialog.confirm({ title, message, okLabel, cancelLabel }));
  const r = await sheet({ title, content: h('p', message), actions: [
    { label: cancelLabel, value: false },
    { label: okLabel, value: true, variant: danger ? 'danger' : 'primary' },
  ] });
  return r === true;
}

/** Saisie d'un texte. `null` si annulé. */
export async function prompt(title, defaultValue = '', { placeholder, type = 'text', okLabel = 'OK', message } = {}) {
  if (hasSdk() && type === 'text') {
    const r = await sdk.dialog.prompt({ title, message, placeholder, defaultValue });
    return r == null ? null : String(r);
  }
  const inp = input({ value: defaultValue, placeholder, type, autofocus: true });
  const content = h('div', message ? h('p', message) : null, inp);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') content.closest('.sheet')?.querySelector('.btn-primary')?.click(); });
  const r = await sheet({ title, content, actions: [{ label: 'Annuler', value: null }, { label: okLabel, value: () => inp.value, variant: 'primary' }], focus: inp });
  return r == null ? null : String(r);
}

/** Saisie d'un entier. `null` si annulé ou vide. */
export async function promptInt(title, initial) {
  const r = await prompt(title, initial == null ? '' : String(initial), { type: 'number' });
  if (r == null || r.trim() === '') return null;
  const n = Math.round(Number(r.replace(',', '.')));
  return Number.isFinite(n) ? n : null;
}

/** Choix dans une liste. items : [{ value, label, subtitle? }]. Renvoie la valeur ou null. */
export async function pick(title, items) {
  if (items.length === 0) return null;
  if (hasSdk()) {
    const r = await sdk.dialog.pick({
      title,
      items: items.map((i) => ({ id: String(i.value), text: i.subtitle ? `${i.label} — ${i.subtitle}` : i.label })),
    });
    if (!r) return null;
    return items.find((i) => String(i.value) === String(r.id))?.value ?? null;
  }
  return sheet({ title, content: (close) => list(...items.map((i) => tile({ title: i.label, subtitle: i.subtitle, onClick: () => close(i.value) }))), actions: [{ label: 'Annuler', value: null }] });
}

/**
 * Feuille modale en page (formulaires riches).
 * content : nœud ou fonction (close) => nœud.
 * actions : [{ label, value, variant }] ; value peut être une fonction (calculée au clic,
 * `undefined` = ne pas fermer, utile pour une validation).
 * Renvoie la valeur choisie (null si fermée).
 */
export function sheet({ title, content, actions = [{ label: 'Fermer', value: null }], focus, wide = false }) {
  return new Promise((resolve) => {
    let done = false;
    const close = (v) => {
      if (done) return;
      done = true;
      overlay.classList.add('sheet-out');
      setTimeout(() => overlay.remove(), 180);
      document.removeEventListener('keydown', onKey);
      resolve(v ?? null);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    const body = typeof content === 'function' ? content(close) : content;
    const panel = h('div', { class: ['sheet', wide && 'sheet-wide'], role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-head' }, h('h2', title), iconButton('close', 'Fermer', () => close(null))),
      h('div', { class: 'sheet-body' }, body),
      actions.length ? h('div', { class: 'sheet-actions' }, actions.map((a) => button(a.label, async () => {
        const v = typeof a.value === 'function' ? await a.value() : a.value;
        if (v !== undefined) close(v);
      }, { variant: a.variant ?? 'text' }))) : null);
    const overlay = h('div', { class: 'sheet-overlay', on: { click: (e) => { if (e.target === overlay) close(null); } } }, panel);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey);
    setTimeout(() => (focus ?? panel.querySelector('input, textarea, select'))?.focus?.(), 50);
  });
}

/**
 * Formulaire simple dans une feuille.
 * fields : [{ key, label, type: 'text'|'number'|'date'|'textarea'|'select'|'checkbox'|'stars'|'custom',
 *             value, options, placeholder, required, hint, render(state) }]
 * Renvoie l'objet des valeurs, ou null si annulé. Les nombres vides valent null.
 */
export function formSheet({ title, fields, submitLabel = 'Enregistrer', validate }) {
  const state = Object.fromEntries(fields.map((f) => [f.key, f.value ?? (f.type === 'checkbox' ? false : f.type === 'number' || f.type === 'stars' ? null : '')]));
  const errorEl = h('p', { class: 'form-error', hidden: true });
  const controls = fields.map((f) => {
    const set = (v) => (state[f.key] = v);
    let ctl;
    switch (f.type) {
      case 'textarea': ctl = textarea({ value: state[f.key], placeholder: f.placeholder, onInput: set }); break;
      case 'select': ctl = select(f.options, state[f.key], set); break;
      case 'checkbox': return checkbox(f.label, state[f.key], set);
      case 'stars': {
        const onStar = (v) => { set(v); const next = stars(v, onStar); ctl.replaceWith(next); ctl = next; };
        ctl = stars(state[f.key], onStar);
        break;
      }
      case 'custom': ctl = f.render(state, set); break;
      case 'number': ctl = input({ type: 'number', value: state[f.key] ?? '', placeholder: f.placeholder, inputmode: 'decimal', onInput: (v) => set(v === '' ? null : Number(v.replace(',', '.'))) }); break;
      default: ctl = input({ type: f.type ?? 'text', value: state[f.key], placeholder: f.placeholder, onInput: set });
    }
    return field(f.label + (f.required ? ' *' : ''), ctl, f.hint);
  });
  return sheet({
    title,
    content: h('form', { class: 'form', on: { submit: (e) => e.preventDefault() } }, controls, errorEl),
    actions: [
      { label: 'Annuler', value: null },
      { label: submitLabel, variant: 'primary', value: () => {
        for (const f of fields) {
          if (f.required && (state[f.key] == null || String(state[f.key]).trim() === '')) {
            errorEl.textContent = `« ${f.label} » est obligatoire.`;
            errorEl.hidden = false;
            return undefined;
          }
        }
        const msg = validate?.(state);
        if (msg) { errorEl.textContent = msg; errorEl.hidden = false; return undefined; }
        return { ...state };
      } },
    ],
  });
}

/** Ouvre la fiche d'un vin dans PLOC (sans effet hors PLOC). */
export async function openWineInPloc(id) {
  if (!hasSdk() || !id) return toast('Disponible dans PLOC');
  try { await sdk.ui.openWine({ id }); } catch (e) { toast(e.message); }
}

/** Retour haptique léger (PLOC uniquement). */
export function haptic(kind = 'selection') {
  if (!hasSdk()) return;
  try { (kind === 'success' ? sdk.haptics.success() : sdk.haptics.selection()).catch(() => {}); } catch { /* sans effet */ }
}

// Comparaison de deux états de la cave (ou d'un état et de la cave actuelle)
// (port de lib/features/history/presentation/compare_screen.dart).

import { h, page, field, select, chips } from '../../core/ui.js';
import { listSnapshots } from './data/history-repo.js';
import { stateFromData, cellarNamesOf, compareCellarStates, deltaText, colorLabelOf, regionLabelOf } from './domain/cellar-state.js';
import { currentStateId, formatSnapshotDate } from './links.js';
import { compareText } from '../../core/normalize.js';

function compareSection(title, ...children) {
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', title)), children);
}

function totals(cmp) {
  const t = (label, value) => h('div', { class: 'stat-tile' },
    h('div', { class: 'stat-tile-value' }, value), h('div', { class: 'stat-tile-label' }, label));
  return h('div', { class: 'stat-tiles' }, t('Avant', String(cmp.before)), t('Après', String(cmp.after)), t('Écart', deltaText(cmp.delta)));
}

function deltaLine({ label, secondary, before, after, unit }) {
  const d = after - before;
  return h('div', { class: 'delta-line' },
    h('div', { class: 'delta-label' }, h('div', label), secondary ? h('div', { class: 'muted' }, secondary) : null),
    h('span', { class: 'delta-values' }, `${before} → ${after}${unit ? ' ' + unit : ''}`),
    h('span', { class: ['delta-sign', d !== 0 && 'delta-sign-on'] }, deltaText(d)));
}

function rowsOf(rows) {
  if (rows.length === 0) return h('p', 'Aucune bouteille');
  return h('div', rows.map((r) => deltaLine(r)));
}

function changesOf(changes) {
  if (changes.length === 0) return h('p', 'Aucun');
  return h('div', changes.map((c) => deltaLine({
    label: c.wine.name,
    secondary: [c.wine.vintage != null ? String(c.wine.vintage) : null, colorLabelOf(c.wine), regionLabelOf(c.wine)].filter(Boolean).join(' · '),
    before: c.before,
    after: c.after,
  })));
}

export async function compareScreen(ctx) {
  const st = ctx.state;
  st.before ??= ctx.query.avant ?? currentStateId;
  st.after ??= ctx.query.apres ?? currentStateId;
  // st.cellars : null = toutes les caves.
  if (!('cellars' in st)) st.cellars = null;

  const snapshots = await listSnapshots();
  // Choix proposés : la cave actuelle puis les états, du plus récent au plus ancien.
  const choices = new Map([[currentStateId, { label: 'Cave actuelle', state: stateFromData(ctx.data) }]]);
  for (const s of snapshots) choices.set(String(s.row.id), { label: `${s.row.name} (${formatSnapshotDate(s.row.createdAt)})`, state: s.state });
  if (!choices.has(st.before)) st.before = currentStateId;
  if (!choices.has(st.after)) st.after = currentStateId;

  const a = choices.get(st.before).state, b = choices.get(st.after).state;
  const allCellars = [...new Set([...cellarNamesOf(a), ...cellarNamesOf(b)])].sort(compareText);
  const cellars = new Set((st.cellars ? [...st.cellars] : allCellars).filter((c) => allCellars.includes(c)));
  const cmp = compareCellarStates(a, b, cellars);

  const options = [...choices].map(([value, c]) => ({ value, label: c.label }));
  const picker = (label, key) => field(label, select(options, st[key], (v) => { st[key] = v; ctx.refresh(); }));

  return page({
    title: 'Comparer',
    back: () => ctx.back(),
    actions: [{ icon: 'swap', label: 'Inverser avant / après', onClick: () => {
      [st.before, st.after] = [st.after, st.before];
      ctx.refresh();
    } }],
  },
  h('section', { class: 'card compare-pickers' },
    picker('Avant', 'before'),
    picker('Après', 'after'),
    allCellars.length > 1
      ? chips(allCellars.map((c) => ({ value: c, label: c })), cellars, (c) => {
        const next = new Set(cellars);
        if (next.has(c)) next.delete(c); else next.add(c);
        st.cellars = [...next];
        ctx.refresh();
      }, { multi: true })
      : null),
  totals(cmp),
  compareSection('Places par cave', cmp.cellars.map((c) => deltaLine({
    label: c.name, secondary: `${c.slotsAfter} emplacements`, before: c.freeBefore, after: c.freeAfter, unit: 'libres',
  }))),
  compareSection('Par couleur', rowsOf(cmp.byColor)),
  compareSection('Par pays', rowsOf(cmp.byCountry)),
  compareSection('Par région', rowsOf(cmp.byRegion)),
  compareSection(`Vins entrés (${cmp.entered.length})`, changesOf(cmp.entered)),
  compareSection(`Vins sortis (${cmp.left.length})`, changesOf(cmp.left)));
}

// Filtres période + caves (port de lib/features/stats/presentation/selection_bar.dart).

import { h, chips, field, input, fmt, card } from '../core/ui.js';
import { PERIOD_PRESETS, StatsSelection, DateRange, dayString, parseDay } from '../domain/stats-selection.js';
import { getSetting, setSetting } from '../core/repos.js';

/** Dernière sélection mémorisée (réglage stats.selection). */
export async function loadStatsSelection() {
  return StatsSelection.fromJSON(await getSetting('stats.selection', null));
}

export const saveStatsSelection = (sel) => setSetting('stats.selection', sel.toJSON());

/**
 * Carte de filtres.
 * @param {StatsSelection} selection
 * @param {string[]} cellarNames  caves disponibles
 * @param {(s: StatsSelection) => void} onChange
 * @param {{ showCellars?: boolean, now?: Date }} opts
 */
export function selectionBar(selection, cellarNames, onChange, { showCellars = true, now = new Date() } = {}) {
  const range = selection.range(now);
  const custom = selection.preset === 'custom'
    ? h('div', { class: 'grid2' },
      field('Du', input({ type: 'date', value: dayString(range.start), onChange: (v) => {
        const d = parseDay(v);
        if (d) onChange(selection.copyWith({ customRange: new DateRange(d, d > range.end ? d : range.end) }));
      } })),
      field('Au', input({ type: 'date', value: dayString(range.end), onChange: (v) => {
        const d = parseDay(v);
        if (d) onChange(selection.copyWith({ customRange: new DateRange(d < range.start ? d : range.start, d) }));
      } })))
    : null;
  const effective = selection.effectiveCellars(cellarNames);
  return card(
    h('div', { class: 'selection-head' }, h('strong', 'Période'), h('span', { class: 'muted' }, fmt.range(range))),
    chips(PERIOD_PRESETS.map((p) => ({ value: p.id, label: p.label })), selection.preset, (id) =>
      onChange(id === 'custom' ? selection.copyWith({ preset: id, customRange: selection.customRange ?? range }) : selection.copyWith({ preset: id }))),
    custom,
    showCellars && cellarNames.length
      ? [h('div', { class: 'selection-head' }, h('strong', 'Caves'), h('span', { class: 'muted' }, effective.size === cellarNames.length ? 'toutes' : `${effective.size} / ${cellarNames.length}`)),
        chips(cellarNames.map((c) => ({ value: c, label: c })), effective, (name) => onChange(selection.toggleCellar(name, cellarNames)), { multi: true })]
      : null,
  );
}

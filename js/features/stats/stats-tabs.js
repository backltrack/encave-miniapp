// Onglets des statistiques (port de lib/features/stats/presentation/stats_tabs.dart).

import { h, svg, icon, list, tile, barList, donut, segmentedBar } from '../../core/ui.js';
import { isDark } from '../../core/palette.js';
import { regionLabel, countryLabel } from '../../domain/stats-calculator.js';
import { wineColorSlices, countrySlices, regionSlices } from './domain/chart-slices.js';

/** « 5 déc. 2026 » (format court français, comme DateFormat('d MMM yyyy', 'fr')). */
const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
export const formatDay = (d) => dayFmt.format(d);

const NO_BOTTLE = 'Aucune bouteille sur la période';

/** Carte titrée (titre, sous-titre facultatif). */
function statSection(title, subtitle, ...children) {
  return h('section', { class: 'card stats-section' },
    h('div', { class: 'stats-section-head' }, h('h2', title), subtitle ? h('div', { class: 'muted' }, subtitle) : null),
    children);
}

// ---------------------------------------------------------------------------
// Résumé
// ---------------------------------------------------------------------------

function statTile(label, value, emphasis = false) {
  return h('div', { class: ['stat-tile', emphasis && 'stat-tile-em'] },
    h('div', { class: 'stat-tile-value' }, String(value)),
    h('div', { class: 'stat-tile-label' }, label));
}

function cellarMeter(c) {
  return h('div', { class: 'cellar-meter' },
    h('div', { class: 'cellar-meter-head' }, h('strong', c.name), h('span', `${c.free} libres / ${c.slots}`)),
    segmentedBar([
      { value: c.occupied, color: 'var(--accent)', label: 'Occupées' },
      { value: c.free, color: 'var(--card-2)', label: 'Libres' },
    ], { height: 12 }),
    h('div', { class: 'muted' }, `${c.occupied} occupées`));
}

function balanceTable(balances) {
  const rows = balances.filter((b) => b.qtyIn > 0 || b.qtyOut > 0);
  if (rows.length === 0) return h('p', 'Aucun mouvement sur la période');
  const num = (v) => h('td', { class: 'num' }, v);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table balance-table' },
    h('thead', h('tr',
      h('th', 'Région'), h('th', { class: 'num' }, 'Entr.'), h('th', { class: 'num' }, 'Sort.'),
      h('th', { class: 'num' }, 'Net'), h('th', { class: 'num' }, 'Stock'))),
    h('tbody', rows.map((b) => h('tr',
      h('td', h('div', { class: 'balance-region' }, b.region), h('div', { class: 'muted' }, b.country)),
      num(String(b.qtyIn)), num(String(b.qtyOut)), num(b.net > 0 ? `+${b.net}` : String(b.net)), num(String(b.stock)))))));
}

export function summaryTab(result) {
  return h('div', { class: 'stats-tab' },
    h('div', { class: 'stat-tiles' },
      statTile('Entrées', result.totalIn),
      statTile('Sorties', result.totalOut),
      statTile('Places libres', result.totalFree, true)),
    statSection('Places par cave', null,
      result.cellars.length === 0 ? h('p', 'Aucune cave sélectionnée') : result.cellars.map(cellarMeter)),
    statSection('Bilan par région', 'Bouteilles sur la période · stock actuel', balanceTable(result.balances)));
}

// ---------------------------------------------------------------------------
// Entrées / Sorties / Cave
// ---------------------------------------------------------------------------

/** Icône anneau (absente des icônes partagées). */
function donutIcon() {
  const s = svg('svg', { viewBox: '0 0 24 24', width: 20, height: 20, class: 'icon', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 2 });
  s.appendChild(svg('circle', { cx: 12, cy: 12, r: 8 }));
  s.appendChild(svg('circle', { cx: 12, cy: 12, r: 3.5 }));
  return s;
}

/** Choix histogramme / camembert (SegmentedButton Flutter). */
function chartModeToggle(mode, onChange) {
  const seg = (value, label, ic) => h('button', {
    type: 'button', class: ['seg-btn', mode === value && 'seg-btn-on'], title: label, 'aria-label': label,
    'aria-pressed': mode === value ? 'true' : 'false', on: { click: () => mode !== value && onChange(value) },
  }, ic);
  return h('div', { class: 'seg-toggle', role: 'group', 'aria-label': 'Type de graphique' },
    seg('bars', 'Histogramme', icon('stats')), seg('donut', 'Camembert', donutIcon()));
}

/** Camembert avec le texte secondaire (pays d'une région…) sous le libellé de la légende. */
function donutChart(slices, legendName, compactMax = 6) {
  if (slices.reduce((s, x) => s + x.value, 0) === 0) return h('p', { class: 'muted' }, NO_BOTTLE);
  const node = donut(slices, { unit: 'bouteilles', legendName, compactMax });
  const rows = node.querySelectorAll('.legend-row .legend-label');
  slices.filter((s) => s.value > 0).forEach((s, i) => {
    if (s.secondary && rows[i]) rows[i].appendChild(h('span', { class: 'legend-sub' }, s.secondary));
  });
  if (slices.length > compactMax) node.insertBefore(h('p', { class: 'muted donut-hint' }, 'Touchez une part pour voir son nom.'), node.lastChild);
  return node;
}

function bars(items) {
  if (items.length === 0) return h('p', { class: 'muted' }, NO_BOTTLE);
  return barList(items);
}

function wineDetails(w) {
  return [w.vintage != null ? String(w.vintage) : null, w.color || null, `${regionLabel(w)}, ${countryLabel(w)}`].filter(Boolean).join(' · ');
}

function wineFlowTile(f, isEntry) {
  const dates = f.first.getTime() === f.last.getTime() ? formatDay(f.first) : `${formatDay(f.first)} → ${formatDay(f.last)}`;
  return tile({
    title: f.wine.name,
    subtitle: [h('div', wineDetails(f.wine)), h('div', dates)],
    trailing: h('span', { class: 'flow-qty' }, `${isEntry ? '+' : '−'}${f.qty}`),
  });
}

function cellarWineTile(c) {
  return tile({
    title: c.wine.name,
    subtitle: [h('div', wineDetails(c.wine)), h('div', c.cellars.join(', '))],
    trailing: h('span', { class: 'flow-qty' }, `×${c.qty}`),
  });
}

/**
 * @param {object} result  computeStats(...)
 * @param {'entries'|'exits'|'cellar'} kind
 * @param {'bars'|'donut'} mode
 * @param {(m: string) => void} onMode
 */
export function flowTab(result, kind, mode, onMode) {
  const dark = isDark();
  const [byCountry, byColor] = {
    entries: [result.inByCountry, result.inByColor],
    exits: [result.outByCountry, result.outByColor],
    cellar: [result.cellarByCountry, result.cellarByColor],
  }[kind];
  const flows = kind === 'entries' ? result.entries : kind === 'exits' ? result.exits : [];
  const wineCount = kind === 'cellar' ? result.cellarWines.length : flows.length;
  const total = kind === 'cellar' ? result.totalInCellar : flows.reduce((s, f) => s + f.qty, 0);
  const s = total > 1 ? 's' : '';
  const header = {
    entries: `${total} bouteille${s} entrée${s}`,
    exits: `${total} bouteille${s} sortie${s}`,
    cellar: `${total} bouteille${s} en cave`,
  }[kind];
  const regions = byCountry.flatMap((c) => c.regions).sort((a, b) => b.qty - a.qty);
  const isDonut = mode === 'donut';

  return h('div', { class: 'stats-tab' },
    h('div', { class: 'flow-head' },
      h('div', { class: 'flow-title' }, `${header} · ${wineCount} vin${wineCount > 1 ? 's' : ''}`),
      chartModeToggle(mode, onMode)),
    statSection('Par couleur', null, isDonut
      // Légende toujours visible : le champagne, pâle, a besoin de son nom à côté.
      ? donutChart(wineColorSlices(byColor, dark), 'couleurs', 8)
      : bars(byColor.map((c) => ({ label: c.label, value: c.qty })))),
    statSection('Par pays', null, isDonut
      ? donutChart(countrySlices(byCountry, dark), 'pays')
      : bars(byCountry.map((c) => ({ label: c.label, value: c.qty })))),
    statSection('Par région', null, isDonut
      ? donutChart(regionSlices(byCountry, dark), 'régions')
      : bars(regions.map((r) => ({ label: r.region, sublabel: r.country, value: r.qty })))),
    statSection(
      { entries: 'Vins entrés', exits: 'Vins sortis', cellar: 'Vins en cave' }[kind],
      kind === 'cellar' ? 'Bouteilles rangées dans les caves sélectionnées' : null,
      kind === 'cellar'
        ? (result.cellarWines.length ? list(...result.cellarWines.map(cellarWineTile)) : null)
        : (flows.length ? list(...flows.map((f) => wineFlowTile(f, kind === 'entries'))) : null)),
  );
}

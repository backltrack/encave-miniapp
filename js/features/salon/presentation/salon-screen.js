// Écran d'un salon : suivi par région, producteurs, achats
// (port de lib/features/salon/presentation/salon_screen.dart, sans billets).

import { h, page, tabBar, fab, kpis, card, empty, confirm, gauge, swatch, svg } from '../../../core/ui.js';
import { wineColorOrOther } from '../../../core/palette.js';
import { colorKeyLabel } from '../../../domain/color-split.js';
import { loadSalonData, updateSalon, deleteSalon } from '../salon-repository.js';
import { salonDashboard, salonDate, eurosRounded, s } from '../salon-providers.js';
import { showSalonForm } from './salons-screen.js';
import { createProducerFlow } from './producer-form.js';
import { producersTab } from './producers-tab.js';
import { shoppingTab } from './shopping-tab.js';

const TABS = [
  { id: 'suivi', label: 'Suivi' },
  { id: 'producteurs', label: 'Producteurs' },
  { id: 'achats', label: 'Achats' },
];

export async function salonScreen(ctx) {
  const salonId = Number(ctx.params.id);
  const data = await loadSalonData(salonId);
  if (!data) return page({ title: 'Salon', back: () => ctx.back('/salons') }, empty('Salon supprimé'));
  const salon = data.salon;
  const tab = ctx.state.tab ?? 'suivi';

  let body;
  if (tab === 'producteurs') body = producersTab(ctx, data);
  else if (tab === 'achats') body = shoppingTab(ctx, data);
  else body = await dashboardTab(ctx, data);

  const node = page({
    title: salon.name,
    back: () => ctx.back('/salons'),
    actions: [
      { icon: 'edit', label: 'Modifier', onClick: async () => {
        const v = await showSalonForm(salon);
        if (!v) return;
        await updateSalon(salon, v);
        ctx.refresh();
      } },
      { icon: 'trash', label: 'Supprimer', onClick: async () => {
        const ok = await confirm(`Les producteurs et vins de « ${salon.name} » seront supprimés.`,
          { title: 'Supprimer le salon ?', okLabel: 'Supprimer', danger: true });
        if (!ok) return;
        await deleteSalon(salon.id);
        ctx.replace('/salons');
      } },
    ],
    tabs: tabBar(TABS, tab, (id) => { ctx.state.tab = id; ctx.refresh(); }),
  },
  body,
  fab('Producteur', async () => {
    const id = await createProducerFlow(ctx, data);
    if (id != null) ctx.navigate(`/salons/${salon.id}/producteurs/${id}`);
  }, 'plus'));
  node.classList.add('salon-page');
  return node;
}

// ---------------------------------------------------------------------------
// Suivi par région
// ---------------------------------------------------------------------------

async function dashboardTab(ctx, data) {
  const dash = salonDashboard(data);
  const inPlan = dash.rows.filter((r) => r.inPlan);
  const outOfPlan = dash.rows.filter((r) => !r.inPlan);
  return h('div', { class: 'salon-tab' },
    h('p', { class: 'muted' }, [
      salonDate(data.salon.date),
      data.salon.location ? data.salon.location : null,
      data.plan == null ? 'Sans plan d’achat' : `Plan : ${data.plan.name}`,
    ].filter(Boolean).join(' · ')),
    await snapshotsSection(ctx, data.salon),
    card(kpis([
      { label: 'Vins notés', value: String(dash.wines) },
      { label: dash.hasPlan ? 'Envisagé / prévu' : 'Envisagé', value: dash.hasPlan ? `${dash.plannedQty} / ${dash.planMax}` : String(dash.plannedQty) },
      { label: 'Budget', value: eurosRounded(dash.budget) },
    ])),
    dash.overRegions > 0
      ? h('div', { class: 'salon-alert' }, warnIcon(18), h('span', `${dash.overRegions} région${s(dash.overRegions)} au-delà du maximum prévu`))
      : null,
    !dash.hasPlan
      ? h('div', { class: 'banner' }, h('div',
        h('strong', 'Aucun plan d’achat lié'),
        h('div', 'Liez un plan (bouton Modifier) pour comparer vos coups de cœur au maximum prévu par région.')))
      : null,
    inPlan.length ? h('section', { class: 'card' }, h('h2', 'Régions du plan'), inPlan.map(regionMeter)) : null,
    outOfPlan.length ? h('section', { class: 'card' }, h('h2', dash.hasPlan ? 'Hors plan' : 'Par région'), outOfPlan.map(regionMeter)) : null,
    dash.rows.length === 0 ? empty('Ajoutez un producteur et notez ses vins.') : null,
  );
}

/** Section « Historique » fournie par la feature history (masquée si absente). */
async function snapshotsSection(ctx, salon) {
  try {
    const mod = await import('../../history/salon-snapshots.js');
    if (typeof mod.salonSnapshotsSection !== 'function') return null;
    return (await mod.salonSnapshotsSection(ctx, salon)) ?? null;
  } catch (e) {
    console.warn('Historique du salon indisponible :', e);
    return null;
  }
}

/** Ligne de suivi : quantité envisagée par rapport au maximum prévu. */
export function regionMeter(row) {
  const max = row.max;
  const status = max == null ? null
    : row.isOver ? `${row.plannedQty - max} de trop`
      : row.remaining === 0 ? 'complet'
        : `reste ${row.remaining}`;
  return h('div', { class: 'salon-meter' },
    h('div', { class: 'salon-meter-head' },
      h('div', { class: 'salon-meter-title' },
        h('div', { class: 'salon-meter-region' }, row.region),
        h('div', { class: 'salon-meter-sub' },
          `${row.country} · ${row.wines} vin${s(row.wines)} noté${s(row.wines)}${row.budget > 0 ? ' · ' + eurosRounded(row.budget) : ''}`)),
      row.isOver ? warnIcon(16) : null,
      h('div', { class: 'salon-meter-value' }, max == null ? `${row.plannedQty} btl` : `${row.plannedQty} / ${max}`)),
    max != null ? gauge(row.plannedQty, max) : null,
    status ? h('div', { class: 'salon-meter-status' }, status) : null,
    row.colors.size
      ? h('div', { class: 'salon-tones' }, [...row.colors].map(([k, p]) => toneChip(colorKeyLabel(k), wineColorOrOther(k), p)))
      : null,
  );
}

/** « Rouge 2 / 3 » (+ alerte si dépassement). */
function toneChip(label, color, p) {
  const value = p.max == null ? `${p.qty}` : `${p.qty} / ${p.max}`;
  return h('span', { class: 'salon-tone' }, swatch(color), h('span', `${label} ${value}`),
    p.isOver ? [warnIcon(14), h('span', ` ${p.qty - p.max} de trop`)] : null);
}

/** Triangle d'alerte (icône absente du socle). */
function warnIcon(size) {
  const el = svg('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'icon salon-warn', 'aria-hidden': 'true',
    fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  el.appendChild(svg('path', { d: 'M12 3L2 20h20L12 3zM12 10v4M12 17h.01' }));
  return el;
}

// Proposition de rangement (port de presentation/fill_plan_screen.dart) :
// réglages, bouteilles qui restent dehors, grilles colorées par région,
// étapes numérotées à cocher.

import { h, page, card, muted, chips, field, select, button, iconButton, icon, sheet, swatch, cycled, toast } from '../../core/ui.js';
import { describeSlot, formatAccess } from './domain/cellar-layout.js';
import { FILL_STRATEGIES, rankByUrgency, sameSlot, slotKey, slotLabel, slotRef } from './domain/fill-plan.js';
import { cellarsInfo, computeFillResult, doneSteps, effectiveOutside, fillSettings, loadFillContext } from './filling-service.js';
import { cellarGrid } from './cellar-grid.js';

const windowText = (b) => (b.apogeeStart === b.apogeeEnd ? `${b.apogeeStart}` : `${b.apogeeStart} – ${b.apogeeEnd}`);
const plural = (n, s = 's') => (n > 1 ? s : '');

/** Dialogue « Enregistrer un état » de la feature history (absent : null). */
async function snapshotDialog() {
  try {
    const m = await import('../history/snapshot-dialog.js');
    return typeof m.openSnapshotDialog === 'function' ? m.openSnapshotDialog : null;
  } catch {
    return null;
  }
}

export async function fillPlanScreen(ctx) {
  const data = ctx.data;
  const [fc, openSnapshot] = await Promise.all([loadFillContext(data), snapshotDialog()]);
  const { inputs, salons, salonId, layouts } = fc;
  const result = computeFillResult(inputs, fillSettings);
  const outsideCount = effectiveOutside(fillSettings, inputs).size;

  const actions = openSnapshot
    ? [{ icon: 'history', label: 'Enregistrer l’état avant rangement', onClick: async () => {
      try {
        await openSnapshot(ctx, { defaultName: 'Avant rangement', salonId: salonId ?? undefined });
      } catch (e) {
        toast(String(e?.message ?? e));
      }
    } }]
    : [];

  return page({ title: 'Proposition de rangement', back: () => ctx.back(), actions },
    settingsCard(ctx, data, salons, salonId),
    h('div', { class: 'fill-title' },
      `${inputs.inCellar} bouteilles en cave`
      + `${inputs.purchased > 0 ? ` + ${inputs.purchased} achats` : ''}`
      + ` = ${inputs.bottles.length} pour ${inputs.slots.length} places`
      + `${outsideCount > 0 ? ` · ${outsideCount} restent dehors` : ''}`),
    outsideCard(ctx, inputs, inputs.excess),
    result.plan ? planView(ctx, result.plan, inputs, layouts) : null,
    muted('Le calcul regroupe les vins par région, met ceux à boire en premier aux places faciles (d’après la structure de chaque cave), et limite les déplacements selon la stratégie choisie. Une fois rangé, reporte les emplacements dans PLOC.'),
  );
}

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------

function settingsCard(ctx, data, salons, salonId) {
  const s = fillSettings;
  const all = data.cellarNames;
  const selected = s.cellars ?? new Set(all);
  return card(
    all.length > 1 ? chips(all.map((c) => ({ value: c, label: c })), selected, (c) => {
      const next = new Set(selected);
      next.has(c) ? next.delete(c) : next.add(c);
      s.cellars = next.size === all.length ? null : next;
      ctx.refresh();
    }, { multi: true }) : null,
    field('Achats à ranger (cochés au salon)', select(
      [{ value: '', label: 'Aucun' }, ...salons.map((x) => ({ value: x.id, label: x.name }))],
      salonId ?? '',
      (v) => {
        s.salonId = v === '' ? null : Number(v);
        s.salonChosen = true;
        ctx.refresh();
      })),
    h('div', { class: 'fill-segments', role: 'radiogroup', 'aria-label': 'Stratégie' }, FILL_STRATEGIES.map((st) =>
      h('button', {
        type: 'button',
        class: ['fill-segment', st.id === s.strategy.id && 'fill-segment-on'],
        role: 'radio',
        'aria-checked': st.id === s.strategy.id ? 'true' : 'false',
        on: { click: () => { s.strategy = st; ctx.refresh(); } },
      }, st.label))),
  );
}

// ---------------------------------------------------------------------------
// Bouteilles qui restent dehors
// ---------------------------------------------------------------------------

function outsideCard(ctx, inputs, needed) {
  const chosen = effectiveOutside(fillSettings, inputs).size;
  const ok = chosen >= needed;
  const title = needed > 0 ? `Il manque ${needed} place${plural(needed)}` : 'Bouteilles qui restent dehors';
  const subtitle = chosen === 0 && needed <= 0
    ? 'Aucune. Touche ici (ou une bouteille de la grille) pour en choisir.'
    : ok
      ? `${chosen} bouteille${plural(chosen)} reste${plural(chosen, 'nt')} dehors.`
      : `Choisis au moins ${needed} bouteille${plural(needed)} qui reste${plural(needed, 'nt')} dehors (${chosen} choisie${plural(chosen)}).`;
  return h('button', {
    type: 'button',
    class: ['card', 'fill-outside', !ok && 'fill-outside-warn'],
    on: { click: async () => { await outsidePicker(inputs, needed); ctx.refresh(); } },
  },
  h('span', { class: 'fill-outside-icon' }, icon(ok ? 'check' : 'info')),
  h('span', { class: 'tile-body' }, h('span', { class: 'tile-title' }, title), h('span', { class: 'tile-sub' }, subtitle)),
  icon('chevron', { size: 18 }));
}

/** Liste classée (la plus urgente à boire d'abord) ; l'utilisateur coche celles qui restent dehors. */
function outsidePicker(inputs, needed) {
  const ranked = rankByUrgency(inputs.bottles, new Date().getFullYear());
  const ids = new Set(ranked.map((b) => b.id));
  const countEl = h('div', { class: 'fill-title' });
  const paintCount = () => {
    const n = [...fillSettings.outside].filter((id) => ids.has(id)).length;
    countEl.textContent = needed > 0 ? `Qui reste dehors ? (${n} / ${needed})` : `Qui reste dehors ? (${n})`;
  };
  paintCount();
  const rows = ranked.map((b) => {
    const box = h('input', { type: 'checkbox', checked: fillSettings.outside.has(b.id) });
    box.addEventListener('change', () => {
      const next = new Set(fillSettings.outside);
      box.checked ? next.add(b.id) : next.delete(b.id);
      fillSettings.outside = next;
      paintCount();
    });
    return h('label', { class: 'check fill-check' }, box, h('span', { class: 'fill-check-body' },
      h('span', { class: 'fill-check-title' }, b.label),
      h('span', { class: 'muted fill-check-sub' }, `${b.regionLabel} · à boire ${windowText(b)} · ${b.current == null ? 'achat' : slotLabel(b.current)}`)));
  });
  return sheet({
    title: 'Bouteilles qui restent dehors',
    content: h('div', { class: 'fill-picker' },
      countEl,
      muted('Les plus urgentes à boire sont en haut : bues bientôt, elles peuvent rester à portée de main hors de la cave.'),
      h('div', { class: 'fill-picker-list' }, rows)),
    actions: [{ label: 'OK', value: true, variant: 'primary' }],
  });
}

// ---------------------------------------------------------------------------
// Plan : grilles, légende, étapes
// ---------------------------------------------------------------------------

function planView(ctx, plan, inputs, layouts) {
  // Couleurs des régions : par nombre de bouteilles rangées.
  const counts = new Map();
  for (const b of plan.target.values()) {
    const [l, n] = counts.get(b.regionKey) ?? [b.regionLabel, 0];
    counts.set(b.regionKey, [l, n + 1]);
  }
  const order = [...counts.keys()].sort((a, b) => counts.get(b)[1] - counts.get(a)[1]);
  const regionColor = (key) => cycled(order.indexOf(key), order.length);

  const changed = new Set(plan.entries.filter(([ref, b]) => !sameSlot(b.current, ref)).map(([ref]) => slotKey(ref)));
  const cellars = cellarsInfo(ctx.data);
  const sel = ctx.state.sel ?? null;

  const grids = inputs.cellars.map((c) => {
    const info = cellars.find((x) => x.name === c);
    if (!info) return null;
    const layout = layouts.get(c);
    const structure = info.structure(layout);
    const at = (p) => slotRef(c, p[0], p[1]);
    return card(
      h('h2', c),
      cellarGrid({
        geometry: info.geometry,
        layout,
        shelfEnds: structure.shelfEnds,
        marked: (p) => structure.at(p[0], p[1])?.back ?? false,
        selected: sel?.cellar === c ? [sel.row, sel.col] : null,
        onPaint: (slots) => {
          if (slots.length !== 1) return;
          const r = at(slots[0]);
          ctx.state.sel = sameSlot(sel, r) ? null : r;
          ctx.refresh();
        },
        cellColor: (p) => {
          const b = plan.at(at(p));
          return b == null ? 'var(--card)' : regionColor(b.regionKey);
        },
        dotColor: (p) => (changed.has(slotKey(at(p))) ? '#ffffff' : null),
      }),
      sel && sel.cellar === c ? slotDetail(ctx, sel, structure.at(sel.row, sel.col), plan, inputs) : null,
    );
  });

  // Étapes : cochées pendant la session (par texte d'étape).
  const texts = plan.steps.map((s) => s.text);
  const stepsTitle = h('h2');
  const paintTitle = () => { stepsTitle.textContent = `Étapes (${texts.filter((t) => doneSteps.has(t)).length} / ${plan.steps.length})`; };
  paintTitle();
  const stepRows = plan.steps.map((st, i) => {
    const text = st.text;
    const label = h('span', { class: ['fill-step-text', doneSteps.has(text) && 'fill-step-done'] }, `${i + 1}. ${text}`);
    const box = h('input', { type: 'checkbox', checked: doneSteps.has(text) });
    box.addEventListener('change', () => {
      box.checked ? doneSteps.add(text) : doneSteps.delete(text);
      label.classList.toggle('fill-step-done', box.checked);
      paintTitle();
    });
    return h('label', { class: 'check fill-step' }, box, label);
  });

  return h('div', { class: 'fill-plan' },
    h('div', { class: 'fill-title' },
      `${plan.moves} déplacement${plural(plan.moves)} · ${plan.count('placeNew')} achat(s) à ranger · ${plan.count('takeOut')} sortie(s)`),
    grids,
    h('div', { class: 'fill-legend' }, order.map((k) => h('span', { class: 'fill-legend-item' },
      swatch(regionColor(k)), `${counts.get(k)[0]} (${counts.get(k)[1]})`))),
    muted('○ = emplacement qui change (déplacement ou achat) · coin = derrière (bouchon vers toi) · trait = clayette. Touche une case pour voir la bouteille.'),
    card(
      h('div', { class: 'card-head' }, stepsTitle,
        doneSteps.size ? button('Tout décocher', () => { doneSteps.clear(); ctx.refresh(); }, { variant: 'text', small: true }) : null),
      plan.steps.length === 0 ? h('p', 'Rien à faire : la cave est déjà rangée ainsi.') : h('div', { class: 'fill-steps' }, stepRows)),
  );
}

/**
 * Détail d'un emplacement touché : la bouteille prévue ici, celle qui s'y
 * trouve aujourd'hui, et le choix de la laisser dehors.
 */
function slotDetail(ctx, slot, info, plan, inputs) {
  const planned = plan.at(slot);
  const now = inputs.bottles.find((b) => sameSlot(b.current, slot)) ?? null;
  const destination = new Map(plan.entries.map(([ref, b]) => [b.id, ref]));

  const origin = (b) => (b.current == null ? 'achat à ranger' : sameSlot(b.current, slot) ? 'déjà ici' : `vient de ${slotLabel(b.current)}`);
  const whereTo = (b) => {
    if (fillSettings.outside.has(b.id)) return 'reste dehors';
    const d = destination.get(b.id);
    return d == null ? 'reste dehors' : `va en ${slotLabel(d)}`;
  };
  const bottle = (b, move) => h('div', { class: 'fill-detail-bottle' },
    h('div', { class: 'fill-detail-body' },
      h('div', { class: 'fill-strong' }, b.label),
      h('div', { class: 'muted' }, `${b.regionLabel} · à boire ${windowText(b)} · ${move}`)),
    button(fillSettings.outside.has(b.id) ? 'Ranger' : 'Sortir', () => {
      const next = new Set(fillSettings.outside);
      next.has(b.id) ? next.delete(b.id) : next.add(b.id);
      fillSettings.outside = next;
      ctx.refresh();
    }, { variant: 'text', small: true }));

  return h('div', { class: 'fill-detail' },
    h('div', { class: 'fill-detail-head' },
      h('strong', info == null ? slotLabel(slot) : `${slotLabel(slot)} · accès ${formatAccess(info.access)} / 2`),
      iconButton('close', 'Fermer', () => { ctx.state.sel = null; ctx.refresh(); })),
    info ? h('div', { class: 'muted' }, describeSlot(info)) : null,
    h('div', { class: 'fill-detail-label' }, 'Dans le plan'),
    planned == null ? h('div', { class: 'muted' }, 'Place vide') : bottle(planned, origin(planned)),
    now != null && now.id !== planned?.id ? [
      h('div', { class: 'fill-detail-label' }, 'Aujourd’hui'),
      bottle(now, whereTo(now)),
    ] : null,
  );
}

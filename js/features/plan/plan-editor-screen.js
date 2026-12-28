// Éditeur d'un plan d'achat (port de presentation/plan_editor_screen.dart).
//
// Chaque modification est enregistrée aussitôt, avec les maximums recalculés
// (`targets`, lus ensuite par le carnet de salon). À l'ouverture, les maximums
// enregistrés sont rafraîchis (les données PLOC ont pu changer, ou le plan vient
// d'être créé par la page de stats avec `targets: []`).

import {
  h, page, card, chips, swatch, iconButton, button, icon, errorBox,
  prompt, promptInt, pick, sheet, toast, regionFields, knownRegions,
} from '../../core/ui.js';
import * as repos from '../../core/repos.js';
import { wineColorOrOther } from '../../core/palette.js';
import { cleanLabel, normalizeKey, unknownLabel } from '../../core/normalize.js';
import { regionId } from '../../domain/stats-calculator.js';
import { planColors, mainPlanColors, colorKeyLabel, computeRegionMix } from '../../domain/color-split.js';
import { PLAN_MODES, modeLabel, colorCount, regionInput, targetsFromRows, inputsFromPlan } from './domain/plan-calculator.js';
import {
  buildPlanView, planWithTargets, formatRange,
  setAdjusted, setColor, setRatio, addRegion,
} from './domain/plan-draft.js';
import { confirmDeletePlan } from './plans-screen.js';

// ---------------------------------------------------------------------------
// Textes
// ---------------------------------------------------------------------------

/** « 12 % », « 12,5 % » (format français). */
export const fmtPct = (v) => `${v === Math.round(v) ? v.toFixed(0) : v.toFixed(1).replace('.', ',')} %`;

/** Nombre saisi à la française (« 12,5 ») ; null si vide ou illisible. */
export function parseFrDouble(raw) {
  const s = String(raw ?? '').trim().replaceAll(' ', '').replaceAll(',', '.');
  if (s === '' || !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
  return Number(s);
}

/** Résumé « 3 rouge · 5 blanc · 1 rosé » (couleurs non nulles). */
export const colorSummary = (c) => c.orderedKeys.map((k) => `${c.get(k)} ${colorKeyLabel(k).toLowerCase()}`).join(' · ');

const pct = (n, t) => (t === 0 ? '–' : `${Math.round((n * 100) / t)} %`);

/** Texte d'aide sous le choix du mode. */
export function modeHint(computation, stats) {
  if (computation.mode === 'manualRatios') {
    return `Ratios saisis : ${fmtPct(computation.ratioSum)}`
      + (computation.unallocated > 0 ? ` · ${computation.unallocated} bouteille(s) non affectée(s)` : '')
      + '. Touchez un % pour le modifier.';
  }
  return stats.totalOut === 0
    ? 'Aucune sortie sur la période : passez en ratios manuels ou ajustez les régions à la main.'
    : `Réparti au prorata des ${stats.totalOut} bouteilles sorties. Touchez − / + pour ajuster une région.`;
}

/** Bandeau du bas : texte. */
export function totalText({ planned, total }) {
  if (planned > total) return `Prévu : ${planned} / ${total} · ${planned - total} de trop`;
  return `Prévu : ${planned} / ${total}${total - planned > 0 ? ` · reste ${total - planned}` : ''}`;
}

// ---------------------------------------------------------------------------
// Enregistrement (sérialisé : un clic rapide ne perd pas la saisie précédente)
// ---------------------------------------------------------------------------

let chain = Promise.resolve();
const enqueue = (fn) => (chain = chain.then(fn, fn));

/** Rafraîchit les `targets` enregistrés s'ils diffèrent du calcul. */
function refreshTargets(planId, data) {
  return enqueue(async () => {
    const plan = await repos.plans.get(planId);
    if (!plan) return;
    const next = planWithTargets(plan, inputsFromPlan(plan), data);
    if (JSON.stringify(next.targets) !== JSON.stringify(plan.targets ?? [])) await repos.plans.update(next);
  });
}

/**
 * Applique une modification puis redessine.
 * `fn(view)` renvoie { plan?, inputs? } (plan et saisies modifiés), ou null pour ne rien faire.
 * La région touchée en dernier reste sous le doigt si l'ordre des tuiles change.
 */
function mutate(ctx, planId, fn) {
  return enqueue(async () => {
    const plan = await repos.plans.get(planId);
    if (!plan) return;
    const view = buildPlanView(plan, inputsFromPlan(plan), ctx.data);
    const res = fn(view);
    if (!res) return;
    const next = planWithTargets(res.plan ?? plan, res.inputs ?? view.inputs, ctx.data);
    await repos.plans.update(next);
    const touched = ctx.state.touched;
    const before = touched ? tileOf(touched)?.getBoundingClientRect().top : null;
    await ctx.refresh();
    if (before != null) {
      const after = tileOf(touched)?.getBoundingClientRect().top;
      if (after != null && after !== before) window.scrollBy(0, after - before);
    }
  });
}

const tileOf = (id) => [...document.querySelectorAll('.plan-region')].find((el) => el.dataset.region === id) ?? null;

/** Ligne fraîche (relue dans la vue courante) d'une région. */
const rowIn = (view, id) => view.computation.rows.find((r) => r.id === id) ?? null;

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export async function planEditorScreen(ctx) {
  const planId = Number(ctx.params.id);
  const plan = await repos.plans.get(planId);
  if (!plan) return page({ title: "Plan d'achat", back: () => ctx.back('/plans') }, errorBox(new Error('Plan introuvable')));

  const v = buildPlanView(plan, inputsFromPlan(plan), ctx.data);
  // Maximums enregistrés à jour (plan neuf sans targets, données PLOC modifiées…).
  if (JSON.stringify(targetsFromRows(v.computation.rows)) !== JSON.stringify(plan.targets ?? [])) {
    refreshTargets(planId, ctx.data);
  }
  const edit = (fn) => mutate(ctx, planId, fn);

  return page({
    title: plan.name,
    back: () => ctx.back('/plans'),
    actions: [
      { icon: 'edit', label: 'Renommer', onClick: async () => {
        const name = await prompt('Nom du plan', plan.name);
        if (name != null && name.trim() !== '') edit((view) => ({ plan: { ...view.plan, name: name.trim() } }));
      } },
      { icon: 'trash', label: 'Supprimer', onClick: async () => {
        if (await confirmDeletePlan(plan.id, plan.name)) ctx.navigate('/plans');
      } },
    ],
  },
  header(v, edit),
  colorMixCard(ctx, v),
  regionMixCard(ctx, v),
  h('div', { class: 'plan-mode' },
    chips(PLAN_MODES.map((m) => ({ value: m, label: modeLabel(m) })), v.computation.mode, (m) => {
      if (m !== v.computation.mode) edit((view) => ({ plan: { ...view.plan, mode: m } }));
    })),
  h('p', { class: 'muted plan-hint' }, modeHint(v.computation, v.stats)),
  h('div', { class: 'plan-rows' }, v.computation.rows.map((row) => regionRow(ctx, v, row, edit))),
  h('div', { class: 'plan-add' },
    button('Ajouter une région', async () => {
      const region = await addRegionDialog(ctx.data?.wines ?? []);
      if (region) edit((view) => ({ inputs: addRegion(view.inputs, region) }));
    }, { iconName: 'plus' })),
  totalBar(v.computation),
  );
}

// ---------------------------------------------------------------------------
// En-tête : période, caves, total à acheter
// ---------------------------------------------------------------------------

function header(v, edit) {
  const free = v.stats.totalFree;
  const override = v.plan.totalOverride ?? null;
  return card(
    h('p', { class: 'muted plan-line' }, `Sorties du ${formatRange(v.stats.range)}`),
    h('p', { class: 'muted plan-line' }, `Caves : ${v.stats.cellars.map((c) => c.name).join(', ')}`),
    h('div', { class: 'plan-total' },
      h('div', { class: 'plan-total-body' },
        h('div', 'À acheter'),
        h('div', { class: 'plan-total-big' }, `${v.computation.total} bouteilles`),
        h('div', { class: 'muted plan-line' }, override == null ? '= places libres actuelles' : `Total forcé (places libres : ${free})`)),
      override != null
        ? button('Places libres', () => edit((view) => ({ plan: { ...view.plan, totalOverride: null } })), { variant: 'text' })
        : null,
      iconButton('edit', 'Modifier le total', async () => {
        const n = await promptInt('Bouteilles à acheter', v.computation.total);
        if (n != null) edit((view) => ({ plan: { ...view.plan, totalOverride: n === free ? null : n } }));
      }, { cls: 'plan-tonal' })),
  );
}

// ---------------------------------------------------------------------------
// Graphiques : couleurs et régions, aujourd'hui / après achat
// ---------------------------------------------------------------------------

/** Barre segmentée ; toucher un segment affiche son détail. */
function segBar(segments, ariaLabel) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return h('div', { class: 'segbar plan-segbar', role: 'img', 'aria-label': ariaLabel },
    segments.filter((s) => s.value > 0).map((s) => h('div', {
      class: 'seg', title: s.tooltip,
      style: { flexGrow: String(s.value / total), background: s.color },
      on: { click: () => toast(s.tooltip) },
    })));
}

function legendRow({ color, label, secondary, today, after, todayPct, afterPct }) {
  return h('div', { class: 'plan-legend-row' },
    swatch(color),
    h('div', { class: 'plan-legend-label' },
      h('div', { class: 'plan-ellipsis' }, label),
      secondary ? h('div', { class: 'muted plan-ellipsis' }, secondary) : null),
    h('div', { class: 'plan-legend-nums' },
      h('div', `${today} → ${after}`),
      h('div', { class: 'muted' }, `${todayPct} → ${afterPct}`)));
}

/** Carte repliable : titre + bouton « Légende (n) ». */
function mixCard(ctx, stateKey, title, count, body, legendRows, foldedHint) {
  const legend = h('div', { class: 'plan-legend' }, legendRows);
  const hint = foldedHint ? h('p', { class: 'muted plan-line' }, foldedHint) : null;
  const toggleBtn = h('button', { type: 'button', class: 'btn btn-text btn-small plan-legend-btn' });
  const paint = () => {
    const open = !!ctx.state[stateKey];
    legend.hidden = !open;
    if (hint) hint.hidden = open;
    toggleBtn.replaceChildren(h('span', `${open ? '▴' : '▾'} Légende (${count})`));
    toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  toggleBtn.addEventListener('click', () => { ctx.state[stateKey] = !ctx.state[stateKey]; paint(); });
  paint();
  return h('section', { class: 'card plan-mix' },
    h('div', { class: 'card-head' }, h('h2', title), toggleBtn),
    body, hint, legend);
}

function mixBar(label, total, segments, aria) {
  return h('div', { class: 'plan-mix-bar' },
    h('div', `${label} · ${total} bouteilles`),
    segBar(segments, aria));
}

/** Répartition par couleur des caves du plan, aujourd'hui et après achat. */
function colorMixCard(ctx, v) {
  const now = v.colors.cellarTotal;
  const planned = v.computation.plannedByColor;
  const after = now.plus(planned);
  const keys = after.orderedKeys;
  const bar = (label, counts) => mixBar(label, counts.total,
    keys.map((k) => ({
      value: counts.get(k),
      color: wineColorOrOther(k),
      tooltip: `${colorKeyLabel(k)} : ${counts.get(k)} (${pct(counts.get(k), counts.total)})`,
    })),
    `${label} : ${colorSummary(counts)}`);
  return mixCard(ctx, 'colorLegend', 'Couleurs dans les caves du plan', keys.length,
    [
      bar('Aujourd’hui', now),
      bar('Après achat', after),
      h('p', { class: 'muted plan-line' }, planned.total === 0 ? 'Plan : aucune bouteille prévue' : `Plan : ${colorSummary(planned)}`),
    ],
    keys.map((k) => legendRow({
      color: wineColorOrOther(k), label: colorKeyLabel(k), secondary: '',
      today: now.get(k), after: after.get(k), todayPct: pct(now.get(k), now.total), afterPct: pct(after.get(k), after.total),
    })),
    null);
}

/**
 * Répartition par région des caves du plan, aujourd'hui et après achat.
 * Ordre fixe (contenu actuel de la cave) ; chaque région garde la même couleur
 * sur les deux barres et sur sa tuile.
 */
function regionMixCard(ctx, v) {
  const planned = new Map(v.computation.rows.filter((r) => r.finalMax > 0).map((r) => [r.id, r.finalMax]));
  const labels = new Map([
    ...v.stats.balances.map((b) => [b.id, [b.country, b.region]]),
    ...v.computation.rows.map((r) => [r.id, [r.country, r.region]]),
  ]);
  const mix = computeRegionMix({ cellar: v.colors.cellar, planned, labels });
  if (mix.length === 0) return null;
  const order = v.regionOrder;
  const rank = (m) => { const i = order.indexOf(m.id); return i < 0 ? order.length : i; };
  mix.sort((x, y) => rank(x) - rank(y));
  const totalToday = mix.reduce((s, m) => s + m.today, 0);
  const totalAfter = mix.reduce((s, m) => s + m.after, 0);
  const bar = (label, isAfter) => {
    const total = isAfter ? totalAfter : totalToday;
    return mixBar(label, total,
      mix.map((m) => {
        const n = isAfter ? m.after : m.today;
        return { value: n, color: v.regionColor(m.id), tooltip: `${m.region} : ${n} (${pct(n, total)})` };
      }),
      `${label} : ${mix.map((m) => `${m.region} ${isAfter ? m.after : m.today}`).join(', ')}`);
  };
  return mixCard(ctx, 'regionLegend', 'Régions dans les caves du plan', mix.length,
    [bar('Aujourd’hui', false), bar('Après achat', true)],
    mix.map((m) => legendRow({
      color: v.regionColor(m.id), label: m.region, secondary: m.country,
      today: m.today, after: m.after, todayPct: pct(m.today, totalToday), afterPct: pct(m.after, totalAfter),
    })),
    'Touchez un segment pour voir la région.');
}

// ---------------------------------------------------------------------------
// Tuile d'une région
// ---------------------------------------------------------------------------

function regionRow(ctx, v, row, edit) {
  const adjusted = row.adjusted != null && row.adjusted !== row.computed;
  const cellar = row.cellarColors;
  const dotColor = v.colors.cellarOf(row.id).total + row.finalMax > 0 ? v.regionColor(row.id) : null;
  const on = (fn) => edit((view) => { const r = rowIn(view, row.id); return r ? fn(view, r) : null; });

  const stepBtn = (label, text, onClick, disabled) =>
    h('button', { type: 'button', class: 'icon-btn plan-step', 'aria-label': label, title: label, disabled, on: { click: onClick } }, text);

  const el = h('section', { class: 'card plan-region', dataset: { region: row.id } },
    h('div', { class: 'plan-region-head' },
      h('div', { class: 'plan-region-body' },
        h('div', { class: 'plan-region-title' }, dotColor ? swatch(dotColor) : null, h('span', row.region)),
        h('div', { class: 'muted plan-line' }, `${row.country} · ${row.outputs} sortie${row.outputs > 1 ? 's' : ''} sur la période`),
        // Mêmes chiffres que le graphique : caves du plan seulement.
        h('div', { class: 'muted plan-line' },
          `En cave : ${cellar.total}`
          + (cellar.total > 0 ? ` (${colorSummary(cellar)})` : '')
          + (row.stock > cellar.total ? ` · +${row.stock - cellar.total} hors caves du plan` : '')),
        adjusted
          ? h('div', { class: 'muted plan-line' }, `Ajusté (calcul : ${row.computed}) `,
            h('button', { type: 'button', class: 'plan-link', on: { click: () => on((view, r) => ({ inputs: setAdjusted(view.inputs, r, null) })) } }, 'Annuler'))
          : null),
      v.computation.mode === 'manualRatios'
        ? h('button', { type: 'button', class: 'chip plan-ratio', on: { click: async () => {
          const s = await prompt(`Part de ${row.region} (%)`, fmtPct(row.ratio ?? 0).replace(' %', ''));
          const val = s == null ? null : parseFrDouble(s);
          if (val != null) on((view, r) => ({ inputs: setRatio(view.inputs, r, val) }));
        } } }, fmtPct(row.ratio ?? 0))
        : null,
      h('div', { class: 'plan-stepper' },
        stepBtn('Moins', '−', () => on((view, r) => (r.finalMax > 0 ? { inputs: setAdjusted(view.inputs, r, r.finalMax - 1) } : null)), row.finalMax <= 0),
        h('span', { class: 'plan-value' }, String(row.finalMax)),
        stepBtn('Plus', '+', () => on((view, r) => ({ inputs: setAdjusted(view.inputs, r, r.finalMax + 1) }))))),
    colorSplitLine(row, on, stepBtn));
  el.addEventListener('pointerdown', () => { ctx.state.touched = row.id; });
  return el;
}

/**
 * Répartition par couleur d'une région, ajustable.
 * Rouge et blanc toujours affichés ; les autres couleurs seulement si elles
 * ont des bouteilles prévues, ou à la demande (« + couleur »).
 */
function colorSplitLine(row, on, stepBtn) {
  const shown = planColors.filter((k) => mainPlanColors.includes(k) || colorCount(row, k) > 0);
  const hidden = planColors.filter((k) => !shown.includes(k));
  const setTo = (k, n) => on((view, r) => ({ inputs: setColor(view.inputs, r, k, n) }));
  return h('div', { class: 'plan-colors' },
    shown.map((k) => {
      const label = colorKeyLabel(k);
      const value = colorCount(row, k);
      return h('div', { class: 'plan-tone' },
        swatch(wineColorOrOther(k)),
        h('span', { class: 'plan-tone-label' }, label),
        stepBtn(`${label} : moins`, '−', () => on((view, r) => {
          const cur = colorCount(r, k);
          return cur > 0 ? { inputs: setColor(view.inputs, r, k, cur - 1) } : null;
        }), value <= 0),
        h('span', { class: 'plan-tone-value' }, String(value)),
        stepBtn(`${label} : plus`, '+', () => on((view, r) => ({ inputs: setColor(view.inputs, r, k, colorCount(r, k) + 1) }))));
    }),
    hidden.length
      ? h('button', { type: 'button', class: 'plan-link plan-add-color', title: 'Ajouter une couleur', 'aria-label': 'Ajouter une couleur', on: { click: async () => {
        const k = await pick('Ajouter une couleur', hidden.map((c) => ({ value: c, label: colorKeyLabel(c) })));
        if (k) setTo(k, 1);
      } } }, icon('plus', { size: 18 }), h('span', 'couleur'))
      : null);
}

// ---------------------------------------------------------------------------
// Bandeau du bas
// ---------------------------------------------------------------------------

function totalBar(computation) {
  const { planned, total } = computation;
  const over = planned > total;
  const fraction = total <= 0 ? (planned > 0 ? 1 : 0) : planned / total;
  return h('div', { class: ['plan-totalbar', over && 'plan-over'] },
    h('div', { class: 'plan-totalbar-text' }, over ? icon('info', { size: 18 }) : null, h('span', totalText(computation))),
    h('div', { class: 'plan-progress' },
      h('div', { class: 'plan-progress-fill', style: { width: `${Math.max(0, Math.min(1, fraction)) * 100}%` } })));
}

// ---------------------------------------------------------------------------
// Ajout d'une région : suggestions depuis les vins connus, ou saisie libre
// ---------------------------------------------------------------------------

function addRegionDialog(wines) {
  const known = knownRegions(wines);
  const value = { country: 'France', region: '' };
  return sheet({
    title: 'Ajouter une région',
    content: regionFields({ ...value, known, onChange: (x) => Object.assign(value, x) }),
    actions: [
      { label: 'Annuler', value: null },
      { label: 'Ajouter', variant: 'primary', value: () => {
        const region = cleanLabel(value.region);
        const country = cleanLabel(value.country);
        if (region === '') return undefined;
        return regionInput({
          id: regionId(normalizeKey(country), normalizeKey(region)),
          country: country === '' ? unknownLabel : country,
          region,
        });
      } },
    ],
  });
}

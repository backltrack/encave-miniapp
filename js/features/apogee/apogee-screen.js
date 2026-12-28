// Écran Apogées (port de presentation/apogee_screen.dart) : à estimer,
// à recopier dans PLOC, règles et habitudes.

import { h, page, tabBar, card, section, muted, empty, button, iconButton, tile, list, confirm, toast, pick } from '../../core/ui.js';
import { normalizeKey } from '../../core/normalize.js';
import * as repos from '../../core/repos.js';
import { Habits, offsetsLabel, compareCodeUnits } from './domain/apogee-estimator.js';
import { loadApogeeTools, apogeeItems, upsertRule, removeRule, resetDefaultRules } from './apogee-service.js';
import { showRuleDialog, showYearsDialog } from './rule-dialog.js';

const wineDetails = (i) => [
  i.wine.vintage != null ? `${i.wine.vintage}` : 'sans millésime',
  i.wine.color || null,
  i.wine.region || null,
  `${i.wine.stock} btl`,
].filter(Boolean).join(' · ');

export async function apogeeScreen(ctx) {
  const tools = await loadApogeeTools(ctx.data);
  const items = apogeeItems(ctx.data, tools);
  const toEstimate = items.filter((i) => i.validated == null);
  const toCopy = items.filter((i) => i.validated != null);
  const tab = ctx.state.tab ?? 'estimate';
  const tabs = tabBar([
    { id: 'estimate', label: `À estimer (${toEstimate.length})` },
    { id: 'copy', label: `À recopier (${toCopy.length})` },
    { id: 'rules', label: 'Règles' },
  ], tab, (id) => { ctx.state.tab = id; ctx.refresh(); });

  const body = tab === 'estimate' ? toEstimateTab(ctx, toEstimate)
    : tab === 'copy' ? toCopyTab(ctx, toCopy)
      : rulesTab(ctx, tools);
  return page({ title: 'Apogées', back: () => ctx.back(), tabs }, body);
}

// ---------------------------------------------------------------------------
// À estimer
// ---------------------------------------------------------------------------

function toEstimateTab(ctx, items) {
  if (items.length === 0) return empty('Toutes les bouteilles en stock ont une apogée. 👍');
  return h('div', { class: 'ap-tab' },
    muted('Bouteilles en stock sans apogée dans PLOC. Valide ou ajuste l’estimation : elle passera dans « À recopier ».'),
    h('div', { class: 'ap-right' }, button(`Tout valider (${items.length})`, async () => {
      const ok = await confirm(`Les ${items.length} estimations seront retenues telles quelles. Tu pourras les ajuster ensuite.`,
        { title: 'Tout valider ?', okLabel: 'Tout valider' });
      if (!ok) return;
      for (const i of items) {
        await repos.setApogeeOverride(i.wineKey, { start: i.estimate.start, end: i.estimate.end, source: i.estimate.reason });
      }
      ctx.refresh();
    }, { variant: 'text', iconName: 'check' })),
    items.map((i) => estimateCard(ctx, i)));
}

function estimateCard(ctx, item) {
  const e = item.estimate;
  return card(
    h('div', { class: 'ap-name' }, item.wine.name),
    h('div', { class: 'muted ap-small' }, wineDetails(item)),
    h('div', { class: 'ap-window' }, e.window),
    h('div', { class: 'muted ap-small ap-pre' }, `${e.reason}\n${e.baseNote}`),
    e.alternatives.length ? h('div', { class: 'muted ap-small ap-alt' }, `Autres pistes : ${e.alternatives.join(' · ')}`) : null,
    h('div', { class: 'ap-actions' },
      button('Ajuster', async () => {
        const y = await showYearsDialog({ title: item.wine.name, start: e.start, end: e.end });
        if (!y) return;
        await repos.setApogeeOverride(item.wineKey, { start: y[0], end: y[1], source: 'saisie manuelle' });
        ctx.refresh();
      }, { variant: 'text' }),
      button('Valider', async () => {
        await repos.setApogeeOverride(item.wineKey, { start: e.start, end: e.end, source: e.reason });
        ctx.refresh();
      }, { variant: 'tonal' })),
  );
}

// ---------------------------------------------------------------------------
// À recopier dans PLOC
// ---------------------------------------------------------------------------

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Repli : sélection d'un champ temporaire.
    const t = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); } catch { /* sans effet */ }
    t.remove();
  }
}

function toCopyTab(ctx, items) {
  if (items.length === 0) return empty('Rien à recopier dans PLOC.');
  return h('div', { class: 'ap-tab' },
    muted('Saisis ces apogées dans PLOC (champ « Apogée ») : elles disparaîtront d’ici à la prochaine lecture de la cave.'),
    list(...items.map((i) => {
      const v = i.validated;
      const text = v.startYear === v.endYear ? `${v.startYear}` : `${v.startYear}/${v.endYear}`;
      const actions = async () => {
        const a = await pick(i.wine.name, [
          { value: 'copy', label: 'Copier' },
          { value: 'edit', label: 'Modifier' },
          { value: 'undo', label: 'Annuler la validation' },
        ]);
        if (a === 'copy') {
          await copyText(text);
          toast(`« ${text} » copié`);
        } else if (a === 'edit') {
          const y = await showYearsDialog({ title: i.wine.name, start: v.startYear, end: v.endYear });
          if (y) {
            await repos.setApogeeOverride(i.wineKey, { start: y[0], end: y[1], source: 'saisie manuelle' });
            ctx.refresh();
          }
        } else if (a === 'undo') {
          await repos.deleteApogeeOverride(i.wineKey);
          ctx.refresh();
        }
      };
      return tile({
        leading: h('span', { class: 'ap-copy-years' }, text),
        title: i.wine.name,
        subtitle: h('span', { class: 'ap-pre' }, `${wineDetails(i)}\n${v.source ?? ''}`),
        trailing: iconButton('more', 'Actions', actions),
      });
    })));
}

// ---------------------------------------------------------------------------
// Règles et habitudes
// ---------------------------------------------------------------------------

/** Régions connues des vins PLOC (dédoublonnées par clé, triées par libellé). */
function knownRegionLabels(wines) {
  const byKey = new Map();
  for (const w of wines) {
    if (!w.region.trim()) continue;
    const k = `${normalizeKey(w.country)}|${normalizeKey(w.region)}`;
    if (!byKey.has(k)) byKey.set(k, w.region);
  }
  return [...byKey.values()].sort(compareCodeUnits);
}

function rulesTab(ctx, tools) {
  const rules = tools.rules;
  const habits = tools.habits.usable;
  const regions = knownRegionLabels(ctx.data?.wines ?? []);
  const criteria = (r) => [
    r.colors.size ? [...r.colors].join(', ') : null,
    r.regions.size ? [...r.regions].join(', ') : null,
    r.keywords.length ? `mots-clés : ${r.keywords.join(', ')}` : null,
  ].filter(Boolean).join(' · ');

  const editRule = async (r) => {
    const edited = await showRuleDialog({ initial: r, knownRegions: regions });
    if (!edited) return;
    if (edited.remove) return deleteRule(r);
    await upsertRule(edited);
    ctx.refresh();
  };
  const deleteRule = async (r) => {
    const ok = await confirm(`« ${r.label} » sera supprimée.`, { title: 'Supprimer la règle ?', okLabel: 'Supprimer', danger: true });
    if (!ok) return;
    await removeRule(r.id);
    ctx.refresh();
  };

  return h('div', { class: 'ap-tab' },
    section('Tes habitudes',
      muted(`Apprises des apogées déjà saisies dans PLOC (années après le millésime, médiane ; à partir de ${Habits.minSamples} vins).`),
      habits.length === 0
        ? muted('Pas encore assez d’exemples.')
        : h('div', { class: 'ap-habits' }, habits.map((hb) => h('div', { class: 'ap-habit' },
          h('span', { class: 'ap-habit-label' }, hb.label),
          h('span', { class: 'muted' }, `${hb.count} vins`),
          h('span', offsetsLabel(hb.from, hb.to)))))),
    card(
      h('div', { class: 'card-head' },
        h('h2', 'Règles'),
        h('div', { class: 'ap-rule-btns' },
          button('Par défaut', async () => {
            const ok = await confirm('Tes modifications de règles seront perdues.', { title: 'Rétablir les règles par défaut ?', okLabel: 'Rétablir' });
            if (!ok) return;
            await resetDefaultRules();
            ctx.refresh();
          }, { variant: 'text', small: true }),
          button('Règle', async () => {
            const r = await showRuleDialog({ knownRegions: regions });
            if (r && !r.remove) {
              await upsertRule(r);
              ctx.refresh();
            }
          }, { variant: 'tonal', iconName: 'plus', small: true }))),
      muted('La plus précise l’emporte : mots-clés, puis tes habitudes pour la région, puis région, puis tes habitudes pour la couleur, puis couleur. Touche une règle pour la modifier ; appui long pour la supprimer.'),
      list(...rules.map((r) => {
        const t = tile({ title: r.label, subtitle: criteria(r) || null, trailing: h('span', { class: 'ap-rule-window' }, r.windowLabel), onClick: () => editRule(r) });
        t.addEventListener('contextmenu', (e) => { e.preventDefault(); deleteRule(r); });
        return t;
      }))),
  );
}

export const routes = [{ path: '/apogees', render: apogeeScreen }];

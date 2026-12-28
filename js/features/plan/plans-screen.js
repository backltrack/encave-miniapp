// Liste des plans d'achat (port de presentation/plans_screen.dart).

import { h, page, list, icon, iconButton, fab, empty, confirm } from '../../core/ui.js';
import * as repos from '../../core/repos.js';
import { loadStatsSelection } from '../../shared/selection-bar.js';
import { modeLabel } from './domain/plan-calculator.js';
import { planRange, formatRange, newPlanDoc, sortPlans } from './domain/plan-draft.js';

/** Crée un plan à partir de la sélection actuelle de la page de stats. Renvoie son id. */
export async function createPlanFromSelection(data) {
  const selection = await loadStatsSelection();
  return repos.plans.insert(newPlanDoc({ selection, cellarNames: data?.cellarNames ?? [] }));
}

/** Demande confirmation puis supprime. Renvoie `true` si supprimé. */
export async function confirmDeletePlan(id, name) {
  const ok = await confirm(
    `« ${name} » sera supprimé. Les salons qui l’utilisent ne seront plus liés à un plan.`,
    { title: 'Supprimer le plan ?', okLabel: 'Supprimer', danger: true },
  );
  if (!ok) return false;
  await repos.deletePlan(id);
  return true;
}

function planTile(ctx, p) {
  let subtitle;
  try {
    subtitle = [formatRange(planRange(p)), `${modeLabel(p.mode)} · ${(p.cellars ?? []).join(', ')}`];
  } catch {
    subtitle = [modeLabel(p.mode)];
  }
  return h('div', { class: 'tile plan-tile' },
    h('button', { type: 'button', class: 'plan-tile-main', on: { click: () => ctx.navigate(`/plans/${p.id}`) } },
      h('div', { class: 'tile-lead' }, h('span', { class: 'tile-icon' }, icon('cart'))),
      h('div', { class: 'tile-body' },
        h('div', { class: 'tile-title' }, p.name),
        subtitle.map((s) => h('div', { class: 'tile-sub' }, s)))),
    iconButton('trash', 'Supprimer', async () => {
      if (await confirmDeletePlan(p.id, p.name)) ctx.refresh();
    }));
}

export async function plansScreen(ctx) {
  const plans = sortPlans(await repos.plans.all());
  return page({ title: "Plans d'achat", back: () => ctx.back('/') },
    plans.length === 0
      ? empty('Aucun plan. Créez-en un ici ou depuis la page de stats : il reprend la période et les caves sélectionnées.')
      : list(...plans.map((p) => planTile(ctx, p))),
    fab('Nouveau plan', async () => {
      const id = await createPlanFromSelection(ctx.data);
      ctx.navigate(`/plans/${id}`);
    }),
  );
}

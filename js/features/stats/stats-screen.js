// Écran des statistiques (port de lib/features/stats/presentation/stats_screen.dart
// et du mode graphique de stats_providers.dart).

import { h, page, frag, tabBar, button, errorBox, toast } from '../../core/ui.js';
import * as repos from '../../core/repos.js';
import { computeStats } from '../../domain/stats-calculator.js';
import { dayString } from '../../domain/stats-selection.js';
import { compareText } from '../../core/normalize.js';
import { selectionBar, loadStatsSelection, saveStatsSelection } from '../../shared/selection-bar.js';
import { summaryTab, flowTab, formatDay } from './stats-tabs.js';

const TABS = [
  { id: 'summary', label: 'Résumé' },
  { id: 'entries', label: 'Entrées' },
  { id: 'exits', label: 'Sorties' },
  { id: 'cellar', label: 'Cave' },
];

/** Mode d'affichage des répartitions : 'bars' (défaut) ou 'donut'. */
export async function loadChartMode() {
  const raw = await repos.getSetting('stats.chartMode', null);
  return raw === 'donut' || raw === 'bars' ? raw : 'bars';
}

/**
 * Crée un plan d'achat à partir de la sélection (createPlanFromSelection) et
 * renvoie son id.
 */
export async function createPlanFromSelection(selection, cellarNames, now = new Date()) {
  const range = selection.range(now);
  return repos.plans.insert({
    name: `Plan du ${formatDay(now)}`,
    periodStart: dayString(range.start),
    periodEnd: dayString(range.end),
    cellars: [...selection.effectiveCellars(cellarNames)].sort(compareText),
    mode: 'replaceOutputs',
    totalOverride: null,
    createdAt: now.toISOString(),
    targets: [],
  });
}

export async function statsScreen(ctx) {
  const data = ctx.data;
  const st = ctx.state;
  st.tab ??= 'summary';
  const [selection, mode] = await Promise.all([loadStatsSelection(), loadChartMode()]);
  const cellarNames = data?.cellarNames ?? [];

  let body;
  let result = null;
  try {
    result = data ? computeStats({ data, range: selection.range(new Date()), cellars: selection.effectiveCellars(cellarNames) }) : null;
  } catch (e) {
    body = errorBox(e);
  }
  if (result) {
    const onMode = async (m) => {
      await repos.setSetting('stats.chartMode', m);
      ctx.refresh();
    };
    body = st.tab === 'summary' ? summaryTab(result) : flowTab(result, st.tab, mode, onMode);
  }

  const planBtn = button('Préparer un achat', async () => {
    try {
      const id = await createPlanFromSelection(selection, cellarNames);
      ctx.navigate('/plans/' + id);
    } catch (e) {
      toast(`Erreur : ${e?.message ?? e}`);
    }
  }, { variant: 'text', iconName: 'cart', small: true, disabled: !result });
  planBtn.classList.add('stats-plan-btn');

  const header = frag(
    h('div', { class: 'stats-selection' }, selectionBar(selection, cellarNames, async (s) => {
      await saveStatsSelection(s);
      ctx.refresh();
    })),
    tabBar(TABS, st.tab, (id) => {
      st.tab = id;
      ctx.refresh();
    }),
  );

  return page({ title: 'Statistiques', back: () => ctx.back(), actions: [planBtn], tabs: header }, body);
}

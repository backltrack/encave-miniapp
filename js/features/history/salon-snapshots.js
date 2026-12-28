// Dans un salon : états de la cave liés à ce salon (avant / après) et comparaison
// en un geste (port de lib/features/history/presentation/salon_snapshots_section.dart).

import { h, icon, list, tile, button, muted } from '../../core/ui.js';
import { listSnapshots } from './data/history-repo.js';
import { openSnapshotDialog } from './snapshot-dialog.js';
import { compareLocation, currentStateId, formatSnapshotDate } from './links.js';

/**
 * Section « État de la cave » de l'écran d'un salon.
 * @param {object} ctx  contexte de page
 * @param {{ id: number, name: string }} salon
 * @returns {Promise<Node>}
 */
export async function salonSnapshotsSection(ctx, salon) {
  const linked = (await listSnapshots())
    .filter((s) => s.row.salonId === salon.id)
    .sort((a, b) => String(a.row.createdAt).localeCompare(String(b.row.createdAt)) || a.row.id - b.row.id);

  const save = button('Enregistrer', async () => {
    const id = await openSnapshotDialog(ctx, {
      salonId: salon.id,
      defaultName: `${linked.length === 0 ? 'Avant' : 'Après'} ${salon.name}`,
    });
    if (id != null) ctx.refresh();
  }, { variant: 'text', iconName: 'plus', small: true });

  return h('section', { class: 'card salon-snapshots' },
    h('div', { class: 'card-head' },
      h('h2', { class: 'salon-snapshots-title' }, icon('history', { size: 20 }), h('span', 'État de la cave')),
      save),
    linked.length === 0
      ? muted('Enregistre l’état de ta cave avant le salon, puis après avoir rangé tes achats, pour comparer.')
      : list(...linked.map((s) => tile({
        title: s.row.name,
        subtitle: `${formatSnapshotDate(s.row.createdAt)} · ${s.bottles} bouteilles`,
        trailing: icon('swap', { size: 18 }),
        onClick: () => ctx.navigate(compareLocation(String(s.row.id), currentStateId)),
      }))),
    linked.length >= 2
      ? h('div', { class: 'salon-snapshots-compare' }, button('Comparer avant / après',
        () => ctx.navigate(compareLocation(String(linked[0].row.id), String(linked[linked.length - 1].row.id))),
        { variant: 'tonal', iconName: 'swap' }))
      : null);
}

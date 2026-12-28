// Liste des états enregistrés (port de lib/features/history/presentation/history_screen.dart).

import { h, page, list, icon, iconButton, fab, pick, prompt, confirm, empty } from '../../core/ui.js';
import { listSnapshots, updateSnapshot, deleteSnapshot } from './data/history-repo.js';
import { openSnapshotDialog } from './snapshot-dialog.js';
import { compareLocation, currentStateId, formatSnapshotDate } from './links.js';

function snapshotTile(ctx, item) {
  const r = item.row;
  const meta = [formatSnapshotDate(r.createdAt), `${item.bottles} bouteilles`, item.salonName].filter(Boolean).join(' · ');
  const more = iconButton('more', 'Actions', async (e) => {
    e.stopPropagation();
    const action = await pick(r.name, [{ value: 'rename', label: 'Renommer' }, { value: 'delete', label: 'Supprimer' }]);
    if (action === 'rename') {
      const name = await prompt('Nom', r.name);
      if (name != null && name.trim()) {
        await updateSnapshot(r.id, { name: name.trim() });
        ctx.refresh();
      }
    } else if (action === 'delete') {
      const ok = await confirm(`« ${r.name} » sera supprimé définitivement de l’historique.`,
        { title: 'Supprimer cet état ?', okLabel: 'Supprimer', danger: true });
      if (ok) {
        await deleteSnapshot(r.id);
        ctx.refresh();
      }
    }
  });
  // Toucher : comparer cet état avec la cave actuelle.
  const open = () => ctx.navigate(compareLocation(String(r.id), currentStateId));
  return h('div', {
    class: 'tile tile-btn snapshot-tile', role: 'button', tabindex: '0',
    on: { click: open, keydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); } },
  },
  h('div', { class: 'tile-lead' }, icon('history')),
  h('div', { class: 'tile-body' },
    h('div', { class: 'tile-title' }, r.name),
    h('div', { class: 'tile-sub' }, meta),
    r.note ? h('div', { class: 'tile-sub' }, r.note) : null),
  h('div', { class: 'tile-trail' }, more));
}

export async function historyScreen(ctx) {
  const items = await listSnapshots();
  const hasData = (ctx.data?.wines?.length ?? 0) > 0;
  return page({ title: 'Historique de la cave', back: () => ctx.back() },
    items.length === 0
      ? empty('Aucun état enregistré.', h('p', 'Enregistre l’état de ta cave avant un salon, puis après avoir rangé tes achats : tu pourras comparer les deux. PLOC ne garde pas cet historique.'))
      : h('div', { class: 'history-list' }, list(...items.map((s) => snapshotTile(ctx, s)))),
    hasData
      ? fab('Enregistrer l’état actuel', async () => {
        const id = await openSnapshotDialog(ctx);
        if (id != null) ctx.refresh();
      }, 'plus')
      : null);
}

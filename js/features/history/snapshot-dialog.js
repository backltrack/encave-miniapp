// Enregistrement de l'état actuel de la cave
// (port de lib/features/history/presentation/snapshot_dialog.dart).

import { h, sheet, field, input, textarea, select, icon, toast } from '../../core/ui.js';
import { getData } from '../../core/data.js';
import * as repos from '../../core/repos.js';
import { createSnapshot } from './data/history-repo.js';
import { stateFromData } from './domain/cellar-state.js';
import { formatDay, formatSnapshotDate } from './links.js';

/**
 * Enregistre l'état actuel de la cave (dernière lecture PLOC).
 * @returns {Promise<number|null>} id créé, ou null si annulé.
 */
export async function openSnapshotDialog(ctx, { defaultName = '', salonId = null } = {}) {
  const data = ctx?.data ?? getData();
  if (!data) return null;
  const imported = data.loadedAt ?? null;
  const salons = [...(await repos.salons.all())].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  const bottles = data.slots.filter((s) => s.wineId != null).length;

  const nameIn = input({ value: defaultName || `État du ${formatDay(new Date())}` });
  const noteIn = textarea({ rows: 2 });
  let salon = salonId;
  const errorEl = h('p', { class: 'form-error', hidden: true }, 'Le nom est obligatoire.');

  const content = h('form', { class: 'form', on: { submit: (e) => e.preventDefault() } },
    h('p', `${bottles} bouteilles rangées dans ${data.cellarNames.length} cave(s).`),
    h('div', { class: 'snapshot-info muted' }, icon('info', { size: 18 }),
      h('span', imported == null
        ? 'Aucune lecture PLOC : l’état sera vide.'
        : `D’après la lecture de la cave PLOC du ${formatSnapshotDate(imported)}. Si tu viens de ranger des bouteilles, relis la cave (Réglages) avant.`)),
    field('Nom', nameIn),
    field('Note (facultatif)', noteIn),
    salons.length
      ? field('Salon associé', select(
        [{ value: '', label: 'Aucun' }, ...salons.map((s) => ({ value: String(s.id), label: s.name }))],
        salon == null ? '' : String(salon),
        (v) => (salon = v === '' ? null : Number(v))))
      : null,
    errorEl);
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') content.closest('.sheet')?.querySelector('.btn-primary')?.click(); });

  const ok = await sheet({
    title: 'Enregistrer l’état de la cave',
    content,
    focus: nameIn,
    actions: [
      { label: 'Annuler', value: null },
      { label: 'Enregistrer', variant: 'primary', value: () => {
        if (!nameIn.value.trim()) { errorEl.hidden = false; return undefined; }
        return true;
      } },
    ],
  });
  if (ok !== true) return null;
  try {
    return await createSnapshot({
      name: nameIn.value.trim(),
      note: noteIn.value.trim(),
      salonId: salon,
      importedAt: imported,
      state: stateFromData(data),
    });
  } catch (e) {
    toast(`Erreur : ${e?.message ?? e}`);
    return null;
  }
}

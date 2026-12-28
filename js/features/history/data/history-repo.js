// Historique de la cave (port de lib/features/history/data/history_repository.dart).
// Copies autonomes du contenu, jamais modifiées par une relecture PLOC.

import * as repos from '../../../core/repos.js';
import { encodeState, decodeState, bottlesOf } from '../domain/cellar-state.js';

/** Enregistre un état ; renvoie l'id. importedAt : Date ou ISO (lecture PLOC reflétée). */
export async function createSnapshot({ name, state, note = '', salonId = null, importedAt = null }) {
  const id = await repos.snapshots.insert({
    name,
    note,
    createdAt: new Date().toISOString(),
    importedAt: importedAt instanceof Date ? importedAt.toISOString() : importedAt ?? null,
    salonId: salonId ?? null,
  });
  await repos.setSnapshotPayload(id, encodeState(state));
  return id;
}

/**
 * États enregistrés, du plus récent au plus ancien, prêts à afficher :
 * [{ row, state, salonName, bottles }].
 */
export async function listSnapshots() {
  const [rows, salons] = await Promise.all([repos.snapshots.all(), repos.salons.all()]);
  const salonNames = new Map(salons.map((s) => [s.id, s.name]));
  const sorted = [...rows].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || b.id - a.id);
  return Promise.all(sorted.map(async (row) => {
    const state = decodeState(await repos.getSnapshotPayload(row.id));
    return { row, state, salonName: row.salonId != null ? salonNames.get(row.salonId) ?? null : null, bottles: bottlesOf(state) };
  }));
}

/** Renomme (et change la note si elle est fournie). */
export async function updateSnapshot(id, { name, note }) {
  const row = await repos.snapshots.get(id);
  if (!row) return false;
  return repos.snapshots.update({ ...row, name, ...(note == null ? {} : { note }) });
}

export const deleteSnapshot = (id) => repos.deleteSnapshot(id);

// Structure d'une cave (clayettes, disposition des bouteilles) et accès calculé
// de chaque emplacement (port de presentation/cellar_access_screen.dart).

import { h, page, card, muted, empty, chips, select, toggle } from '../../core/ui.js';
import { wineColorOrOther } from '../../core/palette.js';
import { colorKeyOf } from '../../domain/color-split.js';
import { arrangementLabel, describeSlot, formatAccess, posKey, SHELF_ARRANGEMENTS } from './domain/cellar-layout.js';
import { cellarsInfo, loadLayout, saveLayout } from './filling-service.js';
import { cellarGrid } from './cellar-grid.js';

/** Couleur d'un accès (0 difficile → 2 facile) : une seule teinte, plus foncée = plus facile. */
export const accessColor = (access) =>
  `color-mix(in srgb, var(--fill-access-hi) ${Math.round(Math.min(1, Math.max(0, access / 2)) * 100)}%, var(--fill-access-lo))`;

export async function cellarAccessScreen(ctx) {
  const cellar = ctx.query.cave ?? '';
  const info = cellarsInfo(ctx.data).find((c) => c.name === cellar);
  if (!info) {
    return page({ title: cellar || 'Cave', back: () => ctx.back() }, empty('Cave introuvable dans PLOC'));
  }
  const layout = await loadLayout(cellar);
  const save = async (l) => { await saveLayout(l); ctx.refresh(); };
  const wines = new Map((ctx.data?.wines ?? []).map((w) => [w.id, w]));
  const rows = info.geometry.rows;
  const structure = info.structure(layout);
  const sel = ctx.state.selected ?? null;
  const selected = sel ? structure.at(sel[0], sel[1]) : null;

  const grid = cellarGrid({
    geometry: info.geometry,
    layout,
    shelfEnds: structure.shelfEnds,
    selected: sel,
    cellColor: (p) => accessColor(structure.at(p[0], p[1]).access),
    marked: (p) => structure.at(p[0], p[1]).back,
    dotColor: (p) => {
      const w = wines.get(info.occupants.get(posKey(p[0], p[1])));
      return w ? wineColorOrOther(colorKeyOf(w.color)) : null;
    },
    onPaint: (slots) => {
      if (slots.length !== 1) return;
      const p = slots[0];
      ctx.state.selected = sel && sel[0] === p[0] && sel[1] === p[1] ? null : p;
      ctx.refresh();
    },
  });

  let detail = null;
  if (selected) {
    const w = wines.get(info.occupants.get(posKey(selected.pos[0], selected.pos[1])));
    detail = card(
      h('h2', `L${selected.pos[0]}·C${selected.pos[1]} · accès ${formatAccess(selected.access)} / 2`),
      w ? h('div', { class: 'fill-strong' }, [
        w.vintage == null ? w.name : `${w.name} ${w.vintage}`,
        w.color || null,
        w.region || null,
      ].filter(Boolean).join(' · ')) : null,
      h('div', describeSlot(selected)));
  }

  const joinChips = [];
  for (let r = 1; r < rows; r++) joinChips.push({ value: r, label: `L${r} + L${r + 1}` });

  return page({ title: `Structure · ${cellar}`, back: () => ctx.back() },
    card(
      muted('Décris les clayettes et le sens des bouteilles : Encave en déduit l’accès à chaque place et ce qui repose sur quoi. Les bouteilles à boire en premier vont aux places faciles. Touche une case pour le détail.'),
      grid,
      muted('Plus foncé = plus facile · coin = derrière (bouchon vers toi) · trait = clayette · points = bouteilles rangées.')),
    detail,
    card(
      h('h2', 'Clayettes'),
      muted('Coche les lignes empilées sur une même clayette.'),
      joinChips.length ? chips(joinChips, layout.joined, (r) => save(layout.withJoined(r, !layout.joined.has(r), rows)), { multi: true }) : null,
      h('div', { class: 'fill-shelves' }, structure.shelves.map((sh, i) => h('label', { class: 'fill-shelf' },
        h('span', { class: 'fill-shelf-label' }, `Clayette ${i + 1} · ${sh.label}`),
        select(SHELF_ARRANGEMENTS.map((a) => ({ value: a, label: arrangementLabel(a) })), sh.arrangement,
          (a) => save(layout.withArrangement(sh.first, a)))))),
      muted('Quinconce : tête-bêche sur deux rangs de profondeur. « Impaires devant » vaut pour la couche posée sur la clayette ; le sens s’inverse à chaque couche au-dessus. Une bouteille repose sur ses deux voisines du dessous (une seule contre la paroi). Rangées droites : sur celle juste en dessous.')),
    card(
      h('div', toggle('Ligne 1 en haut', layout.rowOneAtTop, (v) => save(layout.copyWith({ rowOneAtTop: v }))),
        h('div', { class: 'muted fill-hint' }, 'Sinon, la ligne 1 est en bas')),
      h('div', toggle('Colonne 1 à gauche', layout.colOneAtLeft, (v) => save(layout.copyWith({ colOneAtLeft: v }))),
        h('div', { class: 'muted fill-hint' }, 'Sinon, la colonne 1 est à droite'))),
  );
}

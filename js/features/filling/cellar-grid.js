// Grille d'une cave (port de presentation/cellar_grid.dart), affichée dans le
// sens réglé (ligne 1 en haut ou en bas, colonne 1 à gauche ou à droite). Les
// emplacements absents de PLOC sont vides. Défile horizontalement dans son
// conteneur si la cave est large.

import { h } from '../../core/ui.js';
import { posKey } from './domain/cellar-layout.js';

/**
 * - cellColor(pos) : fond de chaque emplacement (couleur CSS) ;
 * - dotColor(pos) : point (bouteille) à dessiner, ou null ;
 * - onPaint(positions) : emplacement touché ([pos]) ; les en-têtes de ligne / colonne
 *   envoient toute la ligne / colonne ;
 * - shelfEnds : Set des lignes PLOC après lesquelles commence une autre clayette (un trait les sépare) ;
 * - marked(pos) : emplacements marqués d'un coin (bouteille de derrière) ;
 * - selected : position [r, c] entourée, ou null.
 * Une position est un tableau [ligne, colonne].
 */
export function cellarGrid({ geometry, layout, cellColor, dotColor, onPaint, shelfEnds = new Set(), marked, selected = null }) {
  const rows = [], cols = [];
  for (let r = 1; r <= geometry.rows; r++) rows.push(r);
  for (let c = 1; c <= geometry.cols; c++) cols.push(c);
  if (!layout.rowOneAtTop) rows.reverse();
  if (!layout.colOneAtLeft) cols.reverse();
  if (rows.length === 0 || cols.length === 0) return h('div');

  const shelfBefore = (ri) => ri > 0 && shelfEnds.has(Math.min(rows[ri - 1], rows[ri]));
  const selKey = selected ? posKey(selected[0], selected[1]) : null;

  const header = (text, positions, label) => onPaint && positions.length
    ? h('button', { type: 'button', class: 'cg-head cg-head-btn', 'aria-label': label, on: { click: () => onPaint(positions) } }, text)
    : h('div', { class: 'cg-head' }, text);

  const children = [h('div', { class: 'cg-corner' })];
  for (const c of cols) {
    children.push(header(String(c), rows.filter((r) => geometry.has(r, c)).map((r) => [r, c]), `Colonne ${c}`));
  }
  rows.forEach((r, ri) => {
    if (shelfBefore(ri)) children.push(h('div', { class: 'cg-shelf', 'aria-hidden': 'true' }));
    children.push(header(String(r), cols.filter((c) => geometry.has(r, c)).map((c) => [r, c]), `Ligne ${r}`));
    for (const c of cols) {
      if (!geometry.has(r, c)) {
        children.push(h('div', { class: 'cg-hole' }));
        continue;
      }
      const pos = [r, c];
      const dot = dotColor?.(pos) ?? null;
      const isSel = selKey === posKey(r, c);
      children.push(h(onPaint ? 'button' : 'div', {
        type: onPaint ? 'button' : null,
        class: ['cg-cell', isSel && 'cg-sel', marked?.(pos) && 'cg-back'],
        style: { background: cellColor(pos) },
        'aria-label': `L${r}·C${c}`,
        'aria-pressed': onPaint ? (isSel ? 'true' : 'false') : null,
        on: onPaint ? { click: () => onPaint([pos]) } : null,
      }, dot ? h('span', { class: 'cg-dot', style: { background: dot } }) : null));
    }
  });

  const grid = h('div', {
    class: 'cg',
    style: { gridTemplateColumns: `24px repeat(${cols.length}, var(--cg-cell))` },
  }, children);
  // Object.assign ne pose pas les propriétés personnalisées : taille des cases à part.
  grid.style.setProperty('--cg-cell', `clamp(22px, calc((min(100vw, 760px) - 92px) / ${cols.length} - 3px), 56px)`);
  return h('div', { class: 'cg-scroll' }, grid);
}

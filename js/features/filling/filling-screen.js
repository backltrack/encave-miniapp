// Aide au remplissage de la cave : proposition de rangement et réglages
// d'accès des caves (port de presentation/filling_screen.dart).

import { h, page, section, muted, tile, list, icon, empty } from '../../core/ui.js';
import { cellarsInfo, loadLayouts } from './filling-service.js';

export async function fillingScreen(ctx) {
  const cellars = cellarsInfo(ctx.data);
  const layouts = await loadLayouts(cellars.map((c) => c.name));
  return page({ title: 'Remplissage', back: () => ctx.back() },
    h('section', { class: 'card fill-hero' }, tile({
      leading: h('span', { class: 'tile-icon' }, icon('grid')),
      title: 'Proposition de rangement',
      subtitle: 'Bouteilles en cave + achats du salon : où ranger quoi, avec les étapes',
      onClick: () => ctx.navigate('/remplissage/plan'),
    })),
    section('Structure des caves',
      muted('Indique, pour chaque cave, les clayettes et le sens des bouteilles : l’accès aux places en est déduit.'),
      cellars.length === 0
        ? empty('Aucune cave dans PLOC.')
        : list(...cellars.map((c) => {
          const l = layouts.get(c.name);
          const shelves = l.shelves(c.geometry.rows);
          const configured = l.joined.size > 0 || shelves.some((s) => s.arrangement !== 'baseOut');
          return tile({
            leading: h('span', { class: 'tile-icon' }, icon('grid')),
            title: c.name,
            subtitle: `${c.geometry.slots.size} emplacements · ${configured ? `${shelves.length} clayette${shelves.length > 1 ? 's' : ''}` : 'structure non réglée'}`,
            onClick: () => ctx.navigate(`/remplissage/acces?cave=${encodeURIComponent(c.name)}`),
          });
        }))),
  );
}

// Onglet « Producteurs » d'un salon : tri, filtres, liste
// (port de lib/features/salon/presentation/producers_tab.dart, sans vignettes photo).

import { h, icon, chips, sheet, muted, empty, button } from '../../../core/ui.js';
import {
  PRODUCER_SORTS, ProducerFilter, filterAndSortProducers, regionOptions, appellationOptions, cultureOptions,
  appellationTags, cultureTags,
} from '../domain/producer-list.js';
import { s } from '../salon-providers.js';

/**
 * Tri et filtres : conservés dans ctx.state (même URL de salon) quand on ouvre
 * un producteur puis qu'on revient.
 */
export function producersTab(ctx, data) {
  if (data.producers.length === 0) return empty('Aucun producteur pour l’instant.');
  const st = ctx.state;
  const sort = st.producerSort ?? 'name';
  const filter = st.producerFilter ?? new ProducerFilter();
  const shown = filterAndSortProducers(data.producers, sort, filter);
  const regions = regionOptions(data.producers);
  const appellations = appellationOptions(data.producers);
  const cultures = cultureOptions(data.producers);

  const setFilter = (f) => { st.producerFilter = f; ctx.refresh(); };
  const filterButton = (label, selected, options, title, keyName) => {
    const b = button(selected === 0 ? label : `${label} (${selected})`, async () => {
      const keys = await pickKeys(title, options, filter[keyName]);
      if (keys) setFilter(filter.copyWith({ [keyName]: keys }));
    }, { variant: selected === 0 ? 'secondary' : 'tonal', iconName: 'filter', small: true, disabled: options.length === 0 });
    return b;
  };

  const tiles = [];
  let lastRegion = null;
  for (const p of shown) {
    if (sort === 'region' && p.regionKey !== lastRegion) {
      lastRegion = p.regionKey;
      tiles.push(h('h3', { class: 'salon-group' }, p.region ? p.region : 'Région non précisée'));
    }
    tiles.push(producerTile(ctx, data, p));
  }

  return h('div', { class: 'salon-tab' },
    h('div', { class: 'salon-toolbar' },
      h('div', { class: 'salon-segmented' }, chips(PRODUCER_SORTS, sort, (v) => { st.producerSort = v; ctx.refresh(); })),
      h('div', { class: 'salon-filters' },
        filterButton('Région', filter.regionKeys.size, regions, 'Filtrer par région', 'regionKeys'),
        filterButton('Appellation', filter.appellationKeys.size, appellations, 'Filtrer par appellation recherchée', 'appellationKeys'),
        filterButton('Culture', filter.cultureKeys.size, cultures, 'Filtrer par mode de culture', 'cultureKeys'),
        filter.isEmpty ? null : button('Effacer les filtres', () => setFilter(new ProducerFilter()), { variant: 'text', small: true })),
      filter.isEmpty ? null : muted(`${shown.length} / ${data.producers.length} producteurs`)),
    shown.length === 0
      ? empty('Aucun producteur ne correspond aux filtres.')
      : h('div', { class: 'list salon-producers' }, tiles),
  );
}

/** Liste à cocher dans une feuille. Renvoie le Set des clés choisies, ou null si annulé. */
function pickKeys(title, options, current) {
  const selected = new Set(current);
  const boxes = [];
  const rows = options.map((o) => {
    const box = h('input', { type: 'checkbox', checked: selected.has(o.key) });
    box.addEventListener('change', () => (box.checked ? selected.add(o.key) : selected.delete(o.key)));
    boxes.push(box);
    return h('label', { class: 'check salon-check-row' }, box, h('span', { class: 'salon-check-label' }, o.label), h('span', { class: 'salon-check-count' }, String(o.count)));
  });
  return sheet({
    title,
    content: h('div', { class: 'salon-check-list' }, rows),
    actions: [
      { label: 'Tout décocher', value: () => { selected.clear(); boxes.forEach((b) => (b.checked = false)); return undefined; } },
      { label: 'Appliquer', variant: 'primary', value: () => new Set(selected) },
    ],
  });
}

function producerTile(ctx, data, p) {
  const wines = data.winesOf(p.id);
  const favorites = wines.filter((w) => w.favorite).length;
  const qty = wines.reduce((sum, w) => sum + (w.plannedQty ?? 0), 0);
  const tags = appellationTags(p);
  const cultures = cultureTags(p);
  const line1 = [
    p.stand ? `Stand ${p.stand}` : null,
    p.region ? p.region : 'Région ?',
    `${wines.length} vin${s(wines.length)}`,
    qty > 0 ? `${qty} btl` : null,
  ].filter(Boolean).join(' · ');
  return h('button', { type: 'button', class: 'tile tile-btn salon-producer', on: { click: () => ctx.navigate(`/salons/${data.salon.id}/producteurs/${p.id}`) } },
    h('div', { class: 'tile-lead' }, h('span', { class: 'salon-thumb' }, icon('wine', { size: 22 }))),
    h('div', { class: 'tile-body' },
      h('div', { class: 'tile-title' }, p.producerName),
      h('div', { class: 'tile-sub' }, line1),
      cultures.length ? h('div', { class: 'tile-sub' }, cultures.join(' · ')) : null,
      tags.length ? h('div', { class: 'tile-sub' }, `Recherché : ${tags.join(', ')}`) : null),
    favorites > 0
      ? h('div', { class: 'tile-trail salon-fav', title: 'Coups de cœur' }, icon('heart-filled', { size: 18 }), ` ${favorites}`)
      : h('div', { class: 'tile-trail' }, icon('chevron', { size: 18 })),
  );
}

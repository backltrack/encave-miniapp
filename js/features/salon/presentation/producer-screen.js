// Fiche d'un producteur visité et de ses vins notés
// (port de lib/features/salon/presentation/producer_screen.dart, sans photos).

import { h, page, empty, fab, confirm, icon } from '../../../core/ui.js';
import { loadSalonData, updateProducer, deleteProducer } from '../salon-repository.js';
import { appellationTags, cultureTags } from '../domain/producer-list.js';
import { salonKnownRegions, salonKnownAppellations, salonKnownCultures, euros } from '../salon-providers.js';
import { showProducerForm } from './producer-form.js';
import { showWineSheet } from './wine-form.js';

export async function producerScreen(ctx) {
  const salonId = Number(ctx.params.id);
  const producerId = Number(ctx.params.pid);
  const back = () => ctx.back(`/salons/${salonId}`);
  const data = await loadSalonData(salonId);
  const producer = data?.producer(producerId);
  if (!data || !producer) return page({ title: 'Producteur', back }, empty('Producteur supprimé'));

  const wines = data.winesOf(producerId);
  const apogees = await estimateApogees(ctx, wines, producer);
  const cultures = cultureTags(producer);
  const tags = appellationTags(producer);
  const openWine = async (wine) => {
    const r = await showWineSheet({ producerId, wine });
    if (r) ctx.refresh();
  };

  const node = page({
    title: producer.producerName,
    back,
    actions: [
      { icon: 'edit', label: 'Modifier', onClick: async () => {
        const v = await showProducerForm({
          known: salonKnownRegions(ctx.data, data),
          initial: producer,
          knownAppellations: salonKnownAppellations(ctx.data, data),
          knownCultures: salonKnownCultures(data),
        });
        if (!v) return;
        await updateProducer(producer, v);
        ctx.refresh();
      } },
      { icon: 'trash', label: 'Supprimer', onClick: async () => {
        const ok = await confirm(`${producer.producerName} et ses vins seront supprimés.`,
          { title: 'Supprimer le producteur ?', okLabel: 'Supprimer', danger: true });
        if (!ok) return;
        await deleteProducer(producer.id);
        back();
      } },
    ],
  },
  h('p', { class: 'muted' }, [
    producer.stand ? `Stand ${producer.stand}` : null,
    producer.region ? producer.region : 'Région non précisée',
    producer.country ? producer.country : null,
  ].filter(Boolean).join(' · ')),
  cultures.length ? h('div', { class: 'chips' }, cultures.map((t) => h('span', { class: 'chip salon-tag salon-culture' }, t))) : null,
  tags.length ? h('div', { class: 'salon-tags' },
    h('div', { class: 'field-label' }, 'Appellations recherchées'),
    h('div', { class: 'chips' }, tags.map((t) => h('span', { class: 'chip salon-tag' }, t)))) : null,
  producer.notes ? h('p', { class: 'salon-notes' }, producer.notes) : null,
  h('h2', { class: 'salon-heading' }, `Vins notés (${wines.length})`),
  wines.length === 0 ? h('p', { class: 'muted' }, 'Ajoutez les vins qui vous intéressent.') : null,
  wines.map((w) => wineTile(w, apogees.get(w.id), () => openWine(w))),
  fab('Vin', () => openWine(null), 'wine'));
  node.classList.add('salon-page');
  return node;
}

/** Apogée estimée de chaque vin (feature apogee ; rien si absente). */
async function estimateApogees(ctx, wines, producer) {
  const out = new Map();
  if (wines.length === 0) return out;
  let estimate;
  try {
    ({ estimateSalonWineApogee: estimate } = await import('../../apogee/apogee-service.js'));
  } catch (e) {
    console.warn('Estimation des apogées indisponible :', e);
    return out;
  }
  if (typeof estimate !== 'function') return out;
  await Promise.all(wines.map(async (w) => {
    try {
      const a = await estimate(ctx.data, w, producer);
      if (a?.window) out.set(w.id, a);
    } catch (e) {
      console.warn('Apogée non estimée :', e);
    }
  }));
  return out;
}

function wineTile(wine, apogee, onClick) {
  const details = [
    wine.vintage != null ? String(wine.vintage) : null,
    wine.color ? wine.color : null,
    wine.price != null ? euros(wine.price) : null,
  ].filter(Boolean).join(' · ');
  return h('button', { type: 'button', class: 'card salon-wine', on: { click: onClick } },
    h('div', { class: 'salon-wine-main' },
      h('div', { class: 'salon-wine-title' },
        h('span', wine.name),
        wine.favorite ? h('span', { class: 'salon-fav', title: 'Coup de cœur', 'aria-label': 'Coup de cœur' }, icon('heart-filled', { size: 18 })) : null),
      details ? h('div', { class: 'salon-wine-sub' }, details) : null,
      apogee ? h('div', { class: 'salon-wine-sub', title: apogee.explanation ?? null }, `Apogée estimée : ${apogee.window}`) : null,
      wine.rating != null
        ? h('div', { class: 'salon-wine-stars', 'aria-label': `${wine.rating} étoiles sur 5` },
          [1, 2, 3, 4, 5].map((i) => icon(i <= wine.rating ? 'star-filled' : 'star', { size: 16 })))
        : null),
    wine.plannedQty == null ? null : h('span', { class: 'salon-wine-qty' }, `×${wine.plannedQty}`),
  );
}

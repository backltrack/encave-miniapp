// Onglet « Achats » : tournée par stand, on coche au fur et à mesure
// (port de lib/features/salon/presentation/shopping_tab.dart).

import { h, icon, toggle, empty, haptic } from '../../../core/ui.js';
import { computeShoppingList } from '../domain/shopping-list.js';
import { setWinePurchased } from '../salon-repository.js';
import { euros, eurosRounded } from '../salon-providers.js';

/** « Masquer les stands terminés » : conservé dans ctx.state (même salon). */
export function shoppingTab(ctx, data) {
  const list = computeShoppingList({ producers: data.producers, wines: data.wines });
  if (list.isEmpty) {
    return empty('Aucune bouteille envisagée pour l’instant.\nIndiquez une quantité sur les vins notés : ils apparaîtront ici, rangés par stand, pour la tournée d’achat.');
  }
  const hideDone = !!ctx.state.hideDoneStands;
  const shown = hideDone ? list.stands.filter((x) => !x.done) : list.stands;
  return h('div', { class: 'salon-tab' },
    summary(list),
    toggle('Masquer les stands terminés', hideDone, (v) => { ctx.state.hideDoneStands = v; ctx.refresh(); }),
    shown.length === 0 ? h('p', { class: 'salon-all-done' }, 'Tous les achats sont faits. 🎉') : null,
    shown.map((stand) => standCard(ctx, data.salon.id, stand)),
  );
}

function summary(list) {
  const missingPrice = list.stands.some((x) => x.hasMissingPrice);
  const pct = list.bottles === 0 ? 0 : (list.boughtBottles * 100) / list.bottles;
  return h('section', { class: 'card' },
    h('h2', `${list.boughtBottles} / ${list.bottles} bouteilles achetées`),
    h('div', { class: 'salon-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(list.bottles), 'aria-valuenow': String(list.boughtBottles) },
      h('div', { class: 'salon-progress-fill', style: { width: pct + '%' } })),
    h('p', { class: 'muted' },
      `${list.doneStands} / ${list.stands.length} stands terminés · ${eurosRounded(list.boughtCost)} dépensés sur ${eurosRounded(list.cost)} prévus${missingPrice ? ' (prix manquants)' : ''}`),
  );
}

function standCard(ctx, salonId, stand) {
  const p = stand.producer;
  const details = [
    p.stand ? null : 'Stand non noté',
    p.region ? p.region : null,
    `${stand.bottles} btl`,
    stand.cost > 0 ? eurosRounded(stand.cost) : null,
  ].filter(Boolean).join(' · ');
  return h('section', { class: ['card', 'salon-stand', stand.done && 'salon-stand-done'] },
    h('button', { type: 'button', class: 'salon-stand-head', on: { click: () => ctx.navigate(`/salons/${salonId}/producteurs/${p.id}`) } },
      h('span', { class: 'salon-stand-badge' }, p.stand ? p.stand : '—'),
      h('span', { class: 'salon-stand-body' }, h('span', { class: 'salon-stand-name' }, p.producerName), h('span', { class: 'salon-stand-sub' }, details)),
      stand.done
        ? h('span', { class: 'salon-stand-ok' }, icon('check', { size: 20 }), h('span', 'Terminé'))
        : icon('chevron', { size: 20 })),
    stand.wines.map((w) => wineLine(ctx, w)),
  );
}

function wineLine(ctx, wine) {
  const done = !!wine.purchased;
  const qty = wine.plannedQty ?? 0;
  const details = [
    wine.vintage != null ? String(wine.vintage) : null,
    wine.color ? wine.color : null,
    wine.price == null ? 'prix ?' : `${euros(wine.price)} · ${euros(wine.price * qty)}`,
  ].filter(Boolean).join(' · ');
  const box = h('input', { type: 'checkbox', checked: done, 'aria-label': wine.name });
  box.addEventListener('change', async () => {
    box.disabled = true;
    await setWinePurchased(wine.id, box.checked);
    haptic(box.checked ? 'success' : 'selection');
    ctx.refresh();
  });
  return h('label', { class: ['salon-wine-line', done && 'salon-wine-done'] },
    box,
    h('span', { class: 'salon-wine-body' }, h('span', { class: 'salon-wine-name' }, wine.name), h('span', { class: 'salon-wine-sub' }, details)),
    h('span', { class: 'salon-wine-qty' }, `×${qty}`),
  );
}

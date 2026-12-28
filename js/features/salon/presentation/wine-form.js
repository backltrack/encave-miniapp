// Fiche d'un vin noté au salon (port de lib/features/salon/presentation/wine_form.dart,
// sans photos). Saisie rapide debout : gros boutons, quantité en −/+, note en étoiles.

import { h, sheet, field, input, textarea, icon, confirm, toast, haptic } from '../../../core/ui.js';
import { cleanLabel } from '../../../core/normalize.js';
import { createWine, updateWine, deleteWine } from '../salon-repository.js';
import { parseFrDouble } from '../salon-providers.js';

export const wineColors = ['Rouge', 'Blanc', 'Rosé', 'Effervescent', 'Orange', 'Liquoreux', 'Muté'];

/**
 * Ouvre la fiche d'un vin (création si `wine` est null).
 * Renvoie 'saved', 'deleted' ou null (fermée sans enregistrer).
 */
export function showWineSheet({ producerId, wine = null }) {
  const st = {
    name: wine?.name ?? '',
    vintage: wine?.vintage != null ? String(wine.vintage) : '',
    price: wine?.price != null ? String(wine.price).replace('.', ',') : '',
    notes: wine?.notes ?? '',
    color: wine?.color ?? '',
    qty: wine?.plannedQty ?? 0,
    rating: wine?.rating ?? null,
    favorite: wine?.favorite ?? false,
  };

  const nameIn = input({ value: st.name, autofocus: wine == null, onInput: (v) => (st.name = v) });
  const vintageIn = input({ value: st.vintage, type: 'text', inputmode: 'numeric', placeholder: 'Ex. 2022', onInput: (v) => {
    const digits = v.replace(/\D/g, '').slice(0, 4);
    if (digits !== v) vintageIn.value = digits;
    st.vintage = digits;
  } });
  vintageIn.setAttribute('maxlength', '4');
  const priceIn = input({ value: st.price, inputmode: 'decimal', placeholder: '0,00', onInput: (v) => (st.price = v) });

  // Couleur : une seule, toucher la couleur choisie la retire.
  const colorBox = h('div', { class: 'chips salon-colors' });
  const paintColors = () => colorBox.replaceChildren(...wineColors.map((c) => h('button', {
    type: 'button', class: ['chip', 'salon-chip-big', st.color === c && 'chip-on'], 'aria-pressed': st.color === c ? 'true' : 'false',
    on: { click: () => { st.color = st.color === c ? '' : c; haptic(); paintColors(); } },
  }, c)));
  paintColors();

  // Quantité envisagée.
  const qtyVal = h('span', { class: 'salon-qty-value' });
  const minus = h('button', { type: 'button', class: 'salon-round-btn', 'aria-label': 'Moins', title: 'Moins', on: { click: () => setQty(st.qty - 1) } }, '−');
  const plus = h('button', { type: 'button', class: 'salon-round-btn', 'aria-label': 'Plus', title: 'Plus', on: { click: () => setQty(st.qty + 1) } }, '+');
  const setQty = (n) => {
    st.qty = Math.max(0, n);
    qtyVal.textContent = String(st.qty);
    minus.disabled = st.qty <= 0;
    haptic();
  };
  setQty(st.qty);

  // Note : toucher la note actuelle l'efface ; coup de cœur.
  const starsBox = h('div', { class: 'stars salon-stars', role: 'radiogroup', 'aria-label': 'Note' });
  const heart = h('button', { type: 'button', class: 'salon-heart', title: 'Coup de cœur', 'aria-label': 'Coup de cœur' });
  const paintRating = () => {
    starsBox.replaceChildren(...[1, 2, 3, 4, 5].map((i) => h('button', {
      type: 'button', class: ['star', (st.rating ?? 0) >= i && 'star-on'], title: `${i} étoile${i > 1 ? 's' : ''}`,
      'aria-label': `${i} étoile${i > 1 ? 's' : ''}`,
      on: { click: () => { st.rating = st.rating === i ? null : i; haptic(); paintRating(); } },
    }, icon((st.rating ?? 0) >= i ? 'star-filled' : 'star', { size: 30 }))));
    heart.classList.toggle('salon-heart-on', st.favorite);
    heart.setAttribute('aria-pressed', st.favorite ? 'true' : 'false');
    heart.replaceChildren(icon(st.favorite ? 'heart-filled' : 'heart', { size: 30 }));
  };
  heart.addEventListener('click', () => { st.favorite = !st.favorite; haptic(); paintRating(); });
  paintRating();

  const content = h('form', { class: 'form salon-form', on: { submit: (e) => e.preventDefault() } },
    field('Nom / cuvée', nameIn),
    h('div', { class: 'grid2' }, field('Millésime', vintageIn), field('Prix (€)', priceIn)),
    colorBox,
    h('div', { class: 'salon-qty' }, h('span', { class: 'salon-qty-label' }, 'Quantité envisagée'), minus, qtyVal, plus),
    h('div', { class: 'salon-rating' }, starsBox, h('span', { class: 'spacer' }), heart),
    field('Notes de dégustation', textarea({ value: st.notes, rows: 2, onInput: (v) => (st.notes = v) })),
  );

  const save = async () => {
    const name = cleanLabel(st.name);
    if (!name) {
      toast('Donnez un nom au vin');
      return undefined; // la fiche reste ouverte
    }
    const values = {
      name,
      vintage: /^\d+$/.test(st.vintage.trim()) ? Number(st.vintage.trim()) : null,
      color: st.color,
      price: parseFrDouble(st.price),
      plannedQty: st.qty === 0 ? null : st.qty,
      rating: st.rating,
      favorite: st.favorite,
      notes: st.notes.trim(),
    };
    if (wine == null) await createWine(producerId, values);
    else await updateWine(wine.id, values);
    haptic('success');
    return 'saved';
  };

  const actions = [];
  if (wine != null) {
    actions.push({ label: 'Supprimer', value: async () => {
      const ok = await confirm('Le vin sera supprimé.', { title: 'Supprimer ce vin ?', okLabel: 'Supprimer', danger: true });
      if (!ok) return undefined;
      await deleteWine(wine.id);
      return 'deleted';
    } });
  }
  actions.push({ label: 'Enregistrer', variant: 'primary', value: save });

  return sheet({ title: wine == null ? 'Nouveau vin' : 'Vin', content, actions, // Modification : aucun champ actif d'office (pas de clavier qui masque la fiche).
    focus: wine == null ? nameIn : { focus() {} } });
}

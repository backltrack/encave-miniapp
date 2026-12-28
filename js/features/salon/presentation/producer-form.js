// Formulaire d'un producteur (port de lib/features/salon/presentation/producer_form.dart).

import { h, sheet, field, input, textarea, regionFields, choiceTags, tagField, toast } from '../../../core/ui.js';
import { cleanLabel } from '../../../core/normalize.js';
import { appellationTags, cultureTags, uniqueTags, defaultCultures } from '../domain/producer-list.js';
import { createProducer } from '../salon-repository.js';
import { salonKnownRegions, salonKnownAppellations, salonKnownCultures } from '../salon-providers.js';

/**
 * Ouvre le formulaire. Renvoie { name, stand, country, region, notes, appellations, cultures }
 * ou null si annulé.
 */
export function showProducerForm({ known = [], initial = null, knownAppellations = [], knownCultures = defaultCultures } = {}) {
  const v = {
    name: initial?.producerName ?? '',
    stand: initial?.stand ?? '',
    region: initial?.region ?? '',
    country: initial?.country ?? 'France',
    notes: initial?.notes ?? '',
    appellations: initial ? appellationTags(initial) : [],
    cultures: initial ? cultureTags(initial) : [],
  };
  const nameIn = input({ value: v.name, placeholder: 'Ex. Domaine Tissot', autofocus: initial == null, onInput: (x) => (v.name = x) });
  const content = h('form', { class: 'form salon-form', on: { submit: (e) => e.preventDefault() } },
    field('Producteur', nameIn),
    field('Stand', input({ value: v.stand, placeholder: 'Ex. B12', onInput: (x) => (v.stand = x) })),
    regionFields({ country: v.country, region: v.region, known, onChange: ({ country, region }) => Object.assign(v, { country, region }) }),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Mode de culture'),
      choiceTags({ options: knownCultures, values: v.cultures, onChange: (c) => (v.cultures = c) })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Appellations recherchées'),
      tagField({ values: v.appellations, suggestions: knownAppellations, placeholder: 'Ex. Riesling Grand Cru', onChange: (t) => (v.appellations = t) })),
    field('Notes', textarea({ value: v.notes, rows: 2, onInput: (x) => (v.notes = x) })),
  );
  return sheet({
    title: initial == null ? 'Nouveau producteur' : 'Producteur',
    content,
    focus: initial == null ? nameIn : undefined,
    actions: [
      { label: 'Annuler', value: null },
      { label: 'OK', variant: 'primary', value: () => {
        // Champ d'appellation en cours de saisie : validé par le blur avant ce clic.
        const name = cleanLabel(v.name);
        if (!name) { toast('Donnez un nom au producteur'); return undefined; }
        return {
          name,
          stand: cleanLabel(v.stand),
          country: cleanLabel(v.country),
          region: cleanLabel(v.region),
          notes: v.notes.trim(),
          appellations: uniqueTags(v.appellations),
          cultures: uniqueTags(v.cultures),
        };
      } },
    ],
  });
}

/** Formulaire puis création. Renvoie l'id du producteur créé (ou null). */
export async function createProducerFlow(ctx, data) {
  const v = await showProducerForm({
    known: salonKnownRegions(ctx.data, data),
    knownAppellations: salonKnownAppellations(ctx.data, data),
    knownCultures: salonKnownCultures(data),
  });
  if (!v) return null;
  return createProducer(data.salon.id, v);
}

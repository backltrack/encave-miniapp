// Liste des salons et formulaire d'un salon
// (port de lib/features/salon/presentation/salons_screen.dart).

import { h, page, list, tile, icon, empty, fab, formSheet } from '../../../core/ui.js';
import { loadSalonList, loadPlans, createSalon } from '../salon-repository.js';
import { salonDate, s, today } from '../salon-providers.js';

export async function salonsScreen(ctx) {
  const items = await loadSalonList();
  return page({ title: 'Salons', back: () => ctx.back('/') },
    items.length === 0
      ? empty('Aucun salon. Créez-en un et liez-le à un plan d’achat pour suivre vos coups de cœur par région.')
      : list(...items.map((item) => tile({
        leading: h('span', { class: 'tile-icon' }, icon('tent')),
        title: item.salon.name,
        subtitle: [
          salonDate(item.salon.date),
          item.salon.location ? item.salon.location : null,
          item.planName ?? 'Sans plan',
          `${item.wines} vin${s(item.wines)} noté${s(item.wines)}`,
        ].filter(Boolean).join(' · '),
        onClick: () => ctx.navigate(`/salons/${item.salon.id}`),
      }))),
    fab('Nouveau salon', async () => {
      const values = await showSalonForm();
      if (!values) return;
      const id = await createSalon(values);
      ctx.navigate(`/salons/${id}`);
    }),
  );
}

/**
 * Création / modification d'un salon.
 * Renvoie { name, date: 'AAAA-MM-JJ', location, planId } ou null si annulé.
 */
export async function showSalonForm(initial = null) {
  const plans = await loadPlans();
  const planId = initial == null ? (plans[0]?.id ?? null) : initial.planId; // nouveau : le plus récent
  const r = await formSheet({
    title: initial == null ? 'Nouveau salon' : 'Modifier le salon',
    submitLabel: 'OK',
    fields: [
      { key: 'name', label: 'Nom', value: initial?.name ?? 'Salon des Vignerons', required: true },
      { key: 'location', label: 'Lieu', value: initial?.location ?? '' },
      { key: 'date', label: 'Date', type: 'date', value: initial?.date ?? today(), required: true },
      {
        key: 'planId', label: 'Plan d\'achat', type: 'select', value: planId == null ? '' : String(planId),
        options: [{ value: '', label: 'Aucun' }, ...plans.map((p) => ({ value: String(p.id), label: p.name }))],
      },
    ],
  });
  if (!r) return null;
  return {
    name: String(r.name).trim(),
    location: String(r.location ?? '').trim(),
    date: r.date,
    planId: r.planId === '' || r.planId == null ? null : Number(r.planId),
  };
}

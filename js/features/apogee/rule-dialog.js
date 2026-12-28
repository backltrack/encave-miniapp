// Création / modification d'une règle et ajustement d'une fenêtre
// (port de presentation/rule_dialog.dart).

import { h, sheet, field, input, chips, tagField, muted } from '../../core/ui.js';
import { normalizeKey } from '../../core/normalize.js';
import { planColors, colorKeyLabel } from '../../domain/color-split.js';
import { ApogeeRule } from './domain/apogee-estimator.js';

/** Entier positif saisi au clavier (chiffres seulement, comme FilteringTextInputFormatter.digitsOnly), sinon null. */
const parseDigits = (s) => {
  const t = String(s ?? '').trim();
  return /^\d+$/.test(t) ? Number(t) : null;
};

/**
 * Création / modification d'une règle. Renvoie la règle, `null` si annulé,
 * ou `{ remove: true }` si l'utilisateur demande la suppression (règle existante).
 */
export function showRuleDialog({ initial = null, knownRegions = [] } = {}) {
  const label = input({ value: initial?.label ?? '' });
  label.setAttribute('autocapitalize', 'sentences');
  const from = input({ value: String(initial?.from ?? 2), type: 'number', inputmode: 'numeric', min: 0 });
  const to = input({ value: String(initial?.to ?? 8), type: 'number', inputmode: 'numeric', min: 0 });
  const colors = new Set([...(initial?.colors ?? [])].map(normalizeKey));
  let regions = [...(initial?.regions ?? [])];
  let keywords = [...(initial?.keywords ?? [])];
  const error = h('p', { class: 'form-error', hidden: true });

  const colorBox = h('div');
  const paintColors = () => colorBox.replaceChildren(chips(
    planColors.map((k) => ({ value: k, label: colorKeyLabel(k) })),
    colors,
    (k) => { colors.has(k) ? colors.delete(k) : colors.add(k); paintColors(); },
    { multi: true },
  ));
  paintColors();

  const years = (ctl, l) => field(l, h('div', { class: 'ap-years-input' }, ctl, h('span', { class: 'muted' }, 'ans')));

  const content = h('form', { class: 'form', on: { submit: (e) => e.preventDefault() } },
    field('Nom', label),
    h('div', { class: 'grid2' }, years(from, 'À boire dès'), years(to, 'Jusqu’à')),
    muted('Années après le millésime.'),
    field('Couleurs (aucune = toutes)', colorBox),
    field('Régions (aucune = toutes)', tagField({ values: regions, suggestions: knownRegions, onChange: (r) => (regions = r) })),
    field('Mots-clés (nom, appellation, classement)', tagField({ values: keywords, placeholder: 'Ex. Grand Cru, Morgon', onChange: (k) => (keywords = k) })),
    error);

  const fail = (msg) => { error.textContent = msg; error.hidden = false; return undefined; };
  return sheet({
    title: initial == null ? 'Nouvelle règle' : 'Règle',
    content,
    focus: label,
    actions: [
      ...(initial ? [{ label: 'Supprimer', value: { remove: true }, variant: 'danger' }] : []),
      { label: 'Annuler', value: null },
      { label: 'OK', variant: 'primary', value: () => {
        const f = parseDigits(from.value), t = parseDigits(to.value);
        if (label.value.trim() === '') return fail('Donne un nom à la règle.');
        if (f == null || t == null || t < f) return fail('« Jusqu’à » doit être après « À boire dès ».');
        return new ApogeeRule({
          id: initial?.id ?? `u${Date.now()}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`,
          label: label.value.trim(),
          colors: [...colors],
          regions: [...regions],
          keywords,
          from: f,
          to: t,
        });
      } },
    ],
  });
}

/** Ajustement d'une fenêtre (années). `[début, fin]` ou `null` si annulé. */
export function showYearsDialog({ title, start, end }) {
  const a = input({ value: String(start), type: 'number', inputmode: 'numeric', min: 1900, max: 9999 });
  const b = input({ value: String(end), type: 'number', inputmode: 'numeric', min: 1900, max: 9999 });
  return sheet({
    title,
    content: h('div', { class: 'grid2' }, field('À boire dès', a), field('Jusqu’à', b)),
    focus: a,
    actions: [
      { label: 'Annuler', value: null },
      { label: 'Valider', variant: 'primary', value: () => {
        const x = parseDigits(a.value.slice(0, 4)), y = parseDigits(b.value.slice(0, 4));
        if (x == null || y == null || x < 1900 || y < 1900) return undefined;
        return x <= y ? [x, y] : [y, x];
      } },
    ],
  });
}

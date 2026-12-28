// Accueil et réglages.

import { h, page, list, tile, icon, card, section, muted, button, fmt, toast, kpis } from '../core/ui.js';
import { getData, loadData, dataSummary, hasSdk } from '../core/data.js';
import { clearStoreCache } from '../core/store.js';

const ENTRIES = [
  { path: '/stats', icon: 'stats', title: 'Statistiques', subtitle: 'Entrées, sorties et places libres sur une période' },
  { path: '/apogees', icon: 'hourglass', title: 'Apogées', subtitle: 'Estimer les apogées manquantes' },
  { path: '/remplissage', icon: 'grid', title: 'Remplissage', subtitle: 'Accès aux emplacements, rangement proposé' },
  { path: '/historique', icon: 'history', title: 'Historique', subtitle: 'États enregistrés de la cave, avant / après' },
  { path: '/plans', icon: 'cart', title: "Plans d'achat", subtitle: 'Combien de bouteilles par région' },
  { path: '/salons', icon: 'tent', title: 'Salons', subtitle: 'Carnet de dégustation et suivi du plan' },
];

function homeScreen(ctx) {
  const d = ctx.data;
  return page(
    { title: 'Encave', subtitle: d ? dataSummary(d) : null, actions: [{ icon: 'settings', label: 'Réglages', onClick: () => ctx.navigate('/settings') }] },
    d?.source === 'demo'
      ? h('div', { class: 'banner' }, icon('info', { size: 18 }), h('span', 'Démonstration : ouvrez Encave depuis PLOC pour lire votre cave.'))
      : null,
    d?.warnings?.length ? h('div', { class: 'banner banner-warn' }, icon('info', { size: 18 }), h('span', d.warnings.join(' · '))) : null,
    list(...ENTRIES.map((e) => tile({
      leading: h('span', { class: 'tile-icon' }, icon(e.icon)),
      title: e.title, subtitle: e.subtitle, onClick: () => ctx.navigate(e.path),
    }))),
  );
}

function settingsScreen(ctx) {
  const d = getData();
  return page({ title: 'Réglages', back: () => ctx.back() },
    section('Données PLOC',
      muted(hasSdk()
        ? 'Encave lit directement votre cave PLOC : plus besoin d’exporter les CSV.'
        : 'Hors de PLOC, Encave affiche un jeu de démonstration.'),
      d ? kpis([
        { label: 'vins', value: fmt.int(d.wines.length) },
        { label: 'mouvements', value: fmt.int(d.movements.length) },
        { label: 'emplacements', value: fmt.int(d.slots.length) },
      ]) : null,
      d ? muted(`Lu le ${fmt.dateTime(d.loadedAt)}${d.cellarNames.length ? ' · caves : ' + d.cellarNames.join(', ') : ''}`) : null,
      d?.warnings?.length ? muted('Avertissements : ' + d.warnings.join(' · ')) : null,
      button('Relire la cave', async () => {
        clearStoreCache();
        await loadData();
        toast('Cave relue');
        ctx.refresh();
      }, { variant: 'primary', iconName: 'refresh' })),
    section('Vos données Encave',
      muted('Plans d’achat, salons, historique, apogées validées et réglages sont enregistrés avec votre cave PLOC (stockage des mini-apps), et synchronisés avec elle.')),
    section('À propos',
      muted('Encave — statistiques, plans d’achat et carnet de salon pour PLOC. Mini-app non affiliée à PLOC.')),
  );
}

export const routes = [
  { path: '/', render: homeScreen },
  { path: '/settings', render: settingsScreen },
];

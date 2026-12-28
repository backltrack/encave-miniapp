// Accueil et réglages.

import { h, page, list, tile, icon, section, muted, button, fmt, toast, kpis, field, textarea, confirm } from '../core/ui.js';
import { parseEncaveExport, applyEncaveImport, existingCounts } from '../core/encave-import.js';
import { getData, loadData, dataSummary, hasSdk } from '../core/data.js';
import { clearStoreCache } from '../core/store.js';

const ENTRIES = [
  { path: '/stats', icon: 'stats', title: 'Statistiques', subtitle: 'Entrées, sorties et places libres sur une période' },
  { path: '/plans', icon: 'cart', title: "Plans d'achat", subtitle: 'Combien de bouteilles par région' },
  { path: '/salons', icon: 'tent', title: 'Salons', subtitle: 'Carnet de dégustation et suivi du plan' },
  { path: '/apogees', icon: 'hourglass', title: 'Apogées', subtitle: 'Estimer les apogées manquantes' },
  { path: '/remplissage', icon: 'grid', title: 'Remplissage', subtitle: 'Accès aux emplacements, rangement proposé' },
  { path: '/historique', icon: 'history', title: 'Historique', subtitle: 'États enregistrés de la cave, avant / après' },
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
      muted('Plans d’achat, salons, historique, apogées validées et réglages sont enregistrés avec votre cave PLOC (stockage des mini-apps), et synchronisés avec elle.'),
      button('Importer depuis l’app Encave', () => ctx.navigate('/settings/import'), { variant: 'tonal', iconName: 'open' })),
    section('À propos',
      muted('Encave — statistiques, plans d’achat et carnet de salon pour PLOC. Mini-app non affiliée à PLOC.')),
  );
}

const COUNT_LABELS = [
  ['plans', 'plan', "plans d'achat"], ['salons', 'salon', 'salons'], ['producers', 'producteur', 'producteurs'],
  ['salonWines', 'vin noté', 'vins notés'], ['snapshots', 'état enregistré', 'états enregistrés'],
  ['apogee', 'apogée validée', 'apogées validées'], ['settings', 'réglage', 'réglages'],
];

function importScreen(ctx) {
  const st = ctx.state;
  const preview = h('div');
  const analyse = (text) => {
    try {
      st.imported = parseEncaveExport(text);
      st.error = null;
    } catch (e) {
      st.imported = null;
      st.error = e.message;
    }
    ctx.refresh();
  };
  const fileIn = h('input', { type: 'file', accept: '.json,application/json,text/plain', class: 'input' });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (f) analyse(await f.text());
  });
  const area = textarea({ placeholder: 'Colle ici le texte copié depuis l’app Encave', rows: 4 });

  const imp = st.imported;
  if (imp) {
    preview.append(section('Contenu de l’export',
      imp.exportedAt ? muted(`Exporté le ${fmt.dateTime(imp.exportedAt)}`) : null,
      list(...COUNT_LABELS.map(([k, one, many]) => tile({ title: fmt.plural(imp.counts[k], one, many) }))),
      muted('Les photos et billets des salons ne sont pas repris.'),
      button('Remplacer mes données Encave par cet export', async () => {
        const ex = await existingCounts();
        const has = ex.plans + ex.salons + ex.snapshots > 0;
        const okGo = await confirm(
          has
            ? `La mini-app contient déjà ${fmt.plural(ex.plans, 'plan')}, ${fmt.plural(ex.salons, 'salon')} et ${fmt.plural(ex.snapshots, 'état')} : ils seront remplacés par l’export.`
            : 'Les données de l’export vont être enregistrées dans la mini-app.',
          { title: 'Importer', okLabel: 'Importer', danger: has },
        );
        if (!okGo) return;
        await applyEncaveImport(imp);
        clearStoreCache();
        st.imported = null;
        await toast('Données importées');
        ctx.navigate('/');
      }, { variant: 'primary' })));
  }

  return page({ title: 'Importer depuis Encave', back: () => ctx.back() },
    section('1. Dans l’app Encave (Android)',
      muted('Réglages → « Exporter vers la mini-app PLOC ». Enregistre le fichier sur le téléphone, ou copie le texte.'),
      muted('Les données restent sur ton téléphone : la page les lit localement puis les range avec ta cave PLOC. Rien ne passe par GitHub.')),
    section('2. Ici',
      field('Fichier d’export (.json)', fileIn, 'Si le choix de fichier ne s’ouvre pas dans PLOC, utilise le copier-coller.'),
      field('Ou texte copié', area),
      button('Analyser le texte collé', () => analyse(area.value), { variant: 'secondary' }),
      st.error ? h('p', { class: 'form-error' }, st.error) : null),
    preview,
  );
}

export const routes = [
  { path: '/', render: homeScreen },
  { path: '/settings', render: settingsScreen },
  { path: '/settings/import', render: importScreen },
];

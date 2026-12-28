// Point d'entrée de la mini-app Encave.
// Module ES : ses noms sont locaux, aucun risque de collision avec les globales du SDK PLOC.

import { loadData, hasSdk } from './core/data.js';
import { clearStoreCache } from './core/store.js';
import { registerRoutes, startRouter, refresh } from './core/router.js';
import { h, errorBox, loading } from './core/ui.js';
import { loadFeatures } from './features/index.js';

const app = document.getElementById('app');

async function init() {
  app.replaceChildren(loading('Lecture de la cave…'));
  try {
    await loadData();
  } catch (e) {
    // Accès refusé : fermer, sans redemander en boucle.
    if (e?.code === 'PERMISSION_DENIED' && hasSdk()) return sdk.ui.closeWindow();
    app.replaceChildren(h('div', { class: 'page' }, h('main', { class: 'content' }, errorBox(e))));
    return;
  }
  for (const f of await loadFeatures()) registerRoutes(f.routes ?? []);
  await startRouter(app);

  // Retour au premier plan (ex. après une saisie dans PLOC) : relire la cave.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (Date.now() - hiddenAt < 2000) return;
    try {
      clearStoreCache();
      await loadData();
      if (!document.querySelector('.sheet-overlay')) refresh();
    } catch { /* on garde les données actuelles */ }
  });
}

init();

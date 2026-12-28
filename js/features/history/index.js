// Feature historique : états enregistrés de la cave et comparaison avant / après.

import { historyScreen } from './history-screen.js';
import { compareScreen } from './compare-screen.js';

export const routes = [
  { path: '/historique', render: historyScreen },
  { path: '/historique/comparer', render: compareScreen },
];

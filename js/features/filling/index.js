// Feature filling : aide au remplissage de la cave
// (/remplissage, /remplissage/plan, /remplissage/acces?cave=).
import { fillingScreen } from './filling-screen.js';
import { fillPlanScreen } from './fill-plan-screen.js';
import { cellarAccessScreen } from './cellar-access-screen.js';

export const routes = [
  { path: '/remplissage', render: fillingScreen },
  { path: '/remplissage/plan', render: fillPlanScreen },
  { path: '/remplissage/acces', render: cellarAccessScreen },
];

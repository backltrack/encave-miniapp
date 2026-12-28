// Feature « plan » : plans d'achat (port de lib/features/purchase_plan/).

import { plansScreen } from './plans-screen.js';
import { planEditorScreen } from './plan-editor-screen.js';

export const routes = [
  { path: '/plans', render: plansScreen },
  { path: '/plans/:id', render: planEditorScreen },
];

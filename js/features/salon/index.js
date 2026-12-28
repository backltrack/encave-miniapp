// Feature « Carnet de salon » : salons, producteurs visités, vins notés,
// suivi par rapport au plan d'achat, tournée d'achat par stand.

import { salonsScreen } from './presentation/salons-screen.js';
import { salonScreen } from './presentation/salon-screen.js';
import { producerScreen } from './presentation/producer-screen.js';

export const routes = [
  { path: '/salons', render: salonsScreen },
  { path: '/salons/:id', render: salonScreen },
  { path: '/salons/:id/producteurs/:pid', render: producerScreen },
];

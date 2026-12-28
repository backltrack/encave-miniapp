// Faux SDK PLOC minimal (formes des modèles du SDK 1.0 : ids de relations, Period, Collection).

const coll = (items) => {
  const a = [...items];
  a.toArray = () => [...items];
  Object.defineProperty(a, 'count', { get: () => items.length });
  return a;
};
const repo = (items) => ({ getAll: async () => coll(items), get: async (id) => items.find((i) => i.id === id) ?? null });

export function fakeSdk() {
  const wines = [
    { id: 'w1', name: 'Bourgogne rouge', vintage: 2020, bottles: 2, colorId: 'c1', regionId: 'r1', countryId: 'f', ownerId: 'o1', bottleFormatId: 'b1', apogee: { from: 2026, to: 2030 }, grapes: 'Pinot noir' },
    { id: 'w2', name: 'Chablis', vintage: 2022, bottles: 1, colorId: 'c2', regionId: 'r1', countryId: null, apogee: { from: 2019, to: 0 } },
    { id: 'w3', name: 'Sans rien', bottles: 0 },
  ];
  const d = (y, m, dd) => new Date(y, m - 1, dd, 14, 30);
  const orders = [
    { id: 'o1', wineId: 'w1', date: d(2026, 3, 2), purchases: 3, consumptions: 0, unitPrice: 20, occasion: 0, vendorId: 'v1' },
    { id: 'o2', wineId: 'w2', date: d(2026, 5, 9), purchases: 0, consumptions: 1, amount: null, occasion: 1 },
    { id: 'o3', wineId: 'w2', date: d(2026, 5, 9), purchases: 0, consumptions: 0, occasion: 0 },
  ];
  const racks = [
    { id: 'k1', name: 'Cave A', rows: 2, columns: 2, rackItems: coll([
      { row: 0, column: 0, wine: { id: 'w1' }, deleted: false },
      { row: 0, column: 1, wine: { id: 'w1' }, deleted: false },
      { row: 1, column: 0, wine: null, deleted: false },
    ]) },
    { id: 'k2', name: 'Cave B', rows: 2, columns: 2, rackItems: null },
  ];
  return {
    isMock: false,
    cellar: {
      wine: repo(wines),
      order: repo(orders),
      rack: repo(racks),
      country: repo([{ id: 'f', name: 'France' }]),
      region: repo([{ id: 'r1', name: 'Bourgogne ', countryId: 'f' }]),
      color: repo([{ id: 'c1', name: 'Rouge' }, { id: 'c2', name: 'Blanc' }]),
      owner: repo([{ id: 'o1', name: 'Domaine A' }]),
      bottleFormat: repo([{ id: 'b1', name: 'Bouteille' }]),
      appellation: repo([]),
      classification: repo([]),
      vendor: repo([{ id: 'v1', name: 'Caviste' }]),
    },
  };
}

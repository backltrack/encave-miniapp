// Liste des features : chacune exporte `routes` (voir core/router.js) depuis
// js/features/<nom>/index.js. Une feature absente ou en erreur est ignorée
// (signalée dans la console) pour ne pas bloquer les autres.

const MODULES = [
  './home.js',
  './stats/index.js',
  './history/index.js',
  './plan/index.js',
  './salon/index.js',
  './apogee/index.js',
  './filling/index.js',
];

export async function loadFeatures() {
  const out = [];
  for (const path of MODULES) {
    try {
      out.push(await import(path));
    } catch (e) {
      console.error(`Feature ${path} non chargée :`, e);
    }
  }
  return out;
}

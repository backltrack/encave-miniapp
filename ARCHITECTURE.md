# Encave — mini-app PLOC

Portage web de l'app Flutter Encave (`../lib/`), exécuté **dans PLOC** comme mini-app (page web + SDK `sdk` injecté par PLOC 7.0+).
Mêmes besoins que l'app Flutter, sauf : **pas de photos** au salon, **pas de billets** (PDF/images), **pas d'import CSV** (les données sont lues en direct dans PLOC).

## Principes

- JavaScript natif, modules ES (`<script type="module">`), **aucune étape de build**, aucune dépendance externe.
- Module ES = portée locale : aucun risque de collision avec les globales de `sdk.js` (`Wine`, `Order`, `Rack`, `Color`, `Period`, `Collection`…). Ne **jamais** déclarer `sdk` ni `auth`.
- Textes utilisateur : toujours en nœuds texte (`h('div', texte)` / `textContent`), **jamais `innerHTML`**.
- Hors PLOC (navigateur), `sdk` est absent : jeu de démo (`js/core/demo-data.js`, généré par `tools/build-demo.py` à partir de `../ploc/*.csv`) et stockage `localStorage`.
- Lecture seule pour la cave PLOC (`ploc:permissions = read`) : comme l'app Flutter, Encave n'écrit pas dans PLOC. Les listes « à recopier dans PLOC » restent des listes.
- UI en français, mobile d'abord (375 px), clair/sombre via variables CSS (`style.css`).

## Arborescence

```
index.html, style.css          page + styles communs
css/<feature>.css              styles propres à une feature (stats, plan, salon, filling)
js/main.js                     démarrage : lecture de la cave, routes, relecture au retour au premier plan
js/core/
  data.js       getData(), loadData() : données PLOC (SDK ou démo) — voir forme ci-dessous
  store.js      kvGet/kvSet (sdk.storage ou localStorage, préfixe « encave. »), collection(name)
  repos.js      données utilisateur : plans, salons, producers, salonWines, snapshots, apogées, réglages + suppressions en cascade
  router.js     navigation par hash, ctx des pages
  ui.js         h(), page(), card/section/tile/list, boutons, champs, puces, onglets, graphiques, dialogues, formSheet, sheet
  palette.js    couleurs de graphiques (port de chart_palette.dart)
  normalize.js  cleanLabel, normalizeKey, unknownLabel, parseApogee, compareText
js/domain/                     domaine partagé (port Dart)
  stats-selection.js  DateRange, StatsSelection, PERIOD_PRESETS, dayString, parseDay
  stats-calculator.js computeStats, byCountry, byColor, regionIdOf, regionId, splitRegionId, labels
  color-split.js      planColors, ColorCounts, computeColorStats, computeRegionMix, colorKeyOf, colorKeyLabel
js/shared/selection-bar.js     filtres période + caves, loadStatsSelection/saveStatsSelection
js/features/<feature>/index.js exporte `routes` ; domaine propre dans js/features/<feature>/domain/
tests/                         banc de tests navigateur ; un fichier <feature>.test.js par feature
tools/run-tests.sh             lance les tests dans Chrome headless (PORT=… pour changer de port)
```

## Données PLOC (`ctx.data`, `getData()`)

```
wines:     [{ id, name, vintage, color, stock, producer, country, region, countryKey, regionKey,
              appellation, grapes, format, alcohol, apogeeStart, apogeeEnd, cuvee, classification, comments }]
movements: [{ wineId, date: Date (minuit local), qtyIn, qtyOut, unitPrice, salePrice, currency, occasion, supplier, comment }]
slots:     [{ cellarName, row, col, wineId | null }]      row/col à partir de 1 (comme Caves.csv)
cellarNames: [noms triés] · source: 'ploc' | 'demo' · loadedAt: Date · warnings: [texte]
```

Identique au `PlocSnapshot` Flutter (tables `wines`, `movements`, `cellar_slots`). Une région s'identifie par
`regionId(countryKey, regionKey)` = `"<countryKey>|<regionKey>"` (remplace la classe Dart `RegionId`).
« Date du dernier import » (Flutter) = `data.loadedAt`.

## Données utilisateur (`js/core/repos.js`)

Équivalent des tables Drift utilisateur ; schémas en commentaire dans `repos.js`. Collections (`all`, `get`, `where`,
`insert` → id, `update`, `remove`, `removeWhere`, `updateWhere`) : `plans` (avec `targets` intégrés), `salons`,
`producers`, `salonWines`, `snapshots` (+ `getSnapshotPayload`/`setSnapshotPayload`). Apogées validées :
`getApogeeOverrides`, `setApogeeOverride`, `deleteApogeeOverride`. Réglages : `getSetting`/`setSetting`.
Suppressions : `deletePlan`, `deleteSalon`, `deleteProducer`, `deleteSalonWine`, `deleteSnapshot`.
Tout est asynchrone. Dates « jour » : `'AAAA-MM-JJ'` ; horodatages : ISO.

## Pages (`js/core/router.js`)

```js
export const routes = [{ path: '/plans/:id', render: async (ctx) => Node }];
// ctx = { params, query, data, state, refresh(), navigate(path), replace(path), back(), path }
```

Une page renvoie `page({ title, back, actions, tabs }, ...contenu)`. Après une modification : `ctx.refresh()`
(redessine en gardant le défilement ; l'état local d'interface va dans `ctx.state`, conservé pour la même URL).

| Chemin | Feature |
|---|---|
| `/`, `/settings` | home |
| `/stats` | stats |
| `/historique`, `/historique/comparer?avant=&apres=` | history (`current` = état actuel) |
| `/plans`, `/plans/:id` | plan |
| `/salons`, `/salons/:id`, `/salons/:id/producteurs/:pid` | salon |
| `/apogees` | apogee |
| `/remplissage`, `/remplissage/plan`, `/remplissage/acces?cave=` | filling |

## Interfaces entre features

| Fourni par | Module | Signature |
|---|---|---|
| history | `js/features/history/snapshot-dialog.js` | `openSnapshotDialog(ctx, { defaultName?, salonId? }) → Promise<id \| null>` (enregistre l'état actuel) |
| history | `js/features/history/salon-snapshots.js` | `salonSnapshotsSection(ctx, salon) → Promise<Node>` (section « Historique » d'un salon) |
| apogee | `js/features/apogee/apogee-service.js` | `estimateSalonWineApogee(data, salonWine, producer) → Promise<{ start, end, window, explanation } \| null>` ; `loadApogeeTools(data) → Promise<{ rules, habits, overrides, purchaseYears, estimate(facts), factsFromWine(w), factsFromSalonWine(sw, producer) }>` |
| stats | (aucun export) | « Préparer un achat » crée un plan via `repos.plans.insert(...)` puis `ctx.navigate('/plans/' + id)` |
| plan | — | à l'ouverture d'un plan sans `targets`, le calcul se fait dans l'éditeur, puis enregistrement |

Les imports entre features se font en **import dynamique protégé** (`await import(...)` dans un try/catch) pour qu'une feature absente n'empêche pas les autres de fonctionner.

## Tests

`tools/run-tests.sh` → `RESULT OK n/n`. Chaque feature ajoute `tests/<feature>.test.js` (fichiers déjà listés dans
`tests/index.html`), avec `test`, `eq`, `ok`, `near` de `tests/harness.js`, et un faux SDK dans `tests/fake-sdk.js`.

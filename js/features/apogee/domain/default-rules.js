// Règles par défaut (port de lib/features/apogee/domain/default_rules.dart).
//
// Repères de garde courants, en années après le millésime. Volontairement
// « à la louche » : chaque vin, vigneron et millésime peut s'en écarter.
// Modifiables dans l'app.
//
// Couleurs et régions : clés normalisées (minuscules, sans accents).
// Mots-clés : cherchés dans le nom, l'appellation, le classement et la cuvée
// (casse et accents ignorés).

import { ApogeeRule } from './apogee-estimator.js';

const R = (id, label, { colors, regions, keywords } = {}, from, to) =>
  new ApogeeRule({ id, label, colors, regions, keywords, from, to });

const RULES = [
  // --- Généralités par couleur ---------------------------------------------
  ['rouge', 'Rouge', { colors: ['rouge'] }, 2, 8],
  ['blanc', 'Blanc', { colors: ['blanc'] }, 1, 5],
  ['rose', 'Rosé', { colors: ['rose'] }, 0, 2],
  ['effervescent', 'Effervescent', { colors: ['effervescent'] }, 1, 5],
  ['liquoreux', 'Liquoreux', { colors: ['liquoreux'] }, 5, 25],
  ['orange', 'Orange', { colors: ['orange'] }, 1, 6],
  ['mute', 'Muté', { colors: ['mute'] }, 3, 20],

  // --- Rouges par région ---------------------------------------------------
  ['beaujolais-rouge', 'Beaujolais', { colors: ['rouge'], regions: ['beaujolais'] }, 1, 5],
  ['beaujolais-crus', 'Crus du Beaujolais', {
    colors: ['rouge'],
    keywords: ['morgon', 'moulin-a-vent', 'moulin a vent', 'julienas', 'chenas', 'fleurie', 'cote de brouilly', 'saint-amour', 'regnie'],
  }, 2, 10],
  ['bordeaux-rouge', 'Bordeaux rouge', { colors: ['rouge'], regions: ['bordeaux'] }, 4, 12],
  ['bordeaux-crus', 'Grands crus de Bordeaux', {
    colors: ['rouge'], regions: ['bordeaux'],
    keywords: ['pauillac', 'margaux', 'saint-julien', 'saint-estephe', 'pessac', 'pomerol', 'cru classe', 'grand cru classe'],
  }, 8, 25],
  ['bourgogne-rouge', 'Bourgogne rouge', { colors: ['rouge'], regions: ['bourgogne'] }, 3, 10],
  ['bourgogne-rouge-crus', 'Bourgogne rouge 1er / Grand Cru', {
    colors: ['rouge'], regions: ['bourgogne'], keywords: ['1er cru', 'premier cru', 'grand cru'],
  }, 6, 20],
  ['rhone-rouge', 'Rhône rouge', { colors: ['rouge'], regions: ['vallee du rhone'] }, 3, 10],
  ['rhone-nord-crus', 'Rhône nord (Hermitage, Côte-Rôtie, Cornas)', {
    colors: ['rouge'], keywords: ['hermitage', 'cote-rotie', 'cote rotie', 'cornas'],
  }, 6, 20],
  ['chateauneuf', 'Châteauneuf-du-Pape', { colors: ['rouge'], keywords: ['chateauneuf'] }, 5, 15],
  ['languedoc-rouge', 'Languedoc-Roussillon rouge', {
    colors: ['rouge'], regions: ['languedoc-roussillon', 'languedoc', 'roussillon'],
  }, 2, 8],
  ['sud-ouest-rouge', 'Sud-Ouest rouge', { colors: ['rouge'], regions: ['sud-ouest'] }, 3, 10],
  ['madiran-cahors', 'Madiran, Cahors', { colors: ['rouge'], keywords: ['madiran', 'cahors'] }, 5, 15],
  ['loire-rouge', 'Loire rouge', { colors: ['rouge'], regions: ['vallee de la loire', 'loire'] }, 2, 8],
  ['piemont-toscane', 'Barolo, Barbaresco, Brunello', {
    colors: ['rouge'], keywords: ['barolo', 'barbaresco', 'brunello'],
  }, 8, 25],

  // --- Blancs par région ---------------------------------------------------
  ['alsace-blanc', 'Alsace blanc', { colors: ['blanc'], regions: ['alsace'] }, 1, 6],
  ['alsace-grand-cru', 'Alsace Grand Cru', {
    colors: ['blanc', 'liquoreux'], regions: ['alsace'], keywords: ['grand cru'],
  }, 4, 15],
  ['bourgogne-blanc', 'Bourgogne blanc', { colors: ['blanc'], regions: ['bourgogne'] }, 2, 8],
  ['bourgogne-blanc-crus', 'Bourgogne blanc 1er / Grand Cru', {
    colors: ['blanc'], regions: ['bourgogne'], keywords: ['1er cru', 'premier cru', 'grand cru'],
  }, 4, 15],
  ['loire-blanc', 'Loire blanc', { colors: ['blanc'], regions: ['vallee de la loire', 'loire'] }, 1, 5],
  ['chenin-garde', 'Chenins de garde (Savennières, Vouvray…)', {
    colors: ['blanc'], keywords: ['savennieres', 'vouvray', 'montlouis', 'saumur blanc'],
  }, 3, 15],
  ['muscadet', 'Muscadet', { colors: ['blanc'], keywords: ['muscadet'] }, 0, 4],
  ['jura-blanc', 'Jura blanc', { colors: ['blanc'], regions: ['jura'] }, 2, 10],
  ['vin-jaune', 'Vin jaune', { keywords: ['vin jaune', 'chateau-chalon', 'chateau chalon'] }, 10, 40],
  ['rhone-blanc', 'Rhône blanc', { colors: ['blanc'], regions: ['vallee du rhone'] }, 1, 6],

  // --- Effervescents et liquoreux ------------------------------------------
  ['champagne', 'Champagne', { colors: ['effervescent'], regions: ['champagne'] }, 2, 10],
  ['cremant', 'Crémant', { colors: ['effervescent'], keywords: ['cremant'] }, 0, 3],
  ['sauternes', 'Sauternes, Barsac', { keywords: ['sauternes', 'barsac'] }, 8, 30],
  ['jurancon', 'Jurançon, Coteaux du Layon', {
    colors: ['liquoreux'], keywords: ['jurancon', 'layon', 'bonnezeaux', 'quarts de chaume'],
  }, 5, 20],
  ['vendanges-tardives', 'Vendanges tardives, SGN', {
    keywords: ['vendanges tardives', 'selection de grains nobles', 'sgn'],
  }, 5, 25],
];

/** Nouvelle copie des règles par défaut (les règles sont des objets modifiables). */
export const defaultApogeeRules = () => RULES.map(([id, label, crit, from, to]) => R(id, label, crit, from, to));

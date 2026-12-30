/**
 * Structural-formula (APFU) mineral identification.
 *
 * Comparing an EPMA analysis to an "ideal" oxide composition by Euclidean
 * distance is a poor way to identify a mineral: solid solutions move the
 * oxide weights around a lot while the *structure* stays fixed. The
 * diagnostic test a petrologist actually applies is stoichiometric — convert
 * the analysis to cations per formula unit on the candidate's oxygen basis
 * and check that the cation totals and site occupancies come out right.
 *
 * This module supplies that test. A forsteritic and a fayalitic olivine sit
 * far apart in oxide space but both give 3.00 cations on 4 oxygens, so both
 * identify as olivine; a pyroxene with the same SiO2 gives 4.00 on 6 oxygens
 * and does not.
 *
 * Oxygen bases follow standard practice (Deer, Howie & Zussman).
 */

import { OxideComposition } from '../types/geochem';
import { resolveIron } from './iron';

/** Cation and oxygen contribution of each oxide. */
const FACTORS: Record<string, { mw: number; cat: number; oxy: number; el: string }> = {
  SiO2: { mw: 60.084, cat: 1, oxy: 2, el: 'Si' },
  TiO2: { mw: 79.866, cat: 1, oxy: 2, el: 'Ti' },
  Al2O3: { mw: 101.961, cat: 2, oxy: 3, el: 'Al' },
  Cr2O3: { mw: 151.99, cat: 2, oxy: 3, el: 'Cr' },
  Fe2O3: { mw: 159.688, cat: 2, oxy: 3, el: 'Fe3' },
  FeO: { mw: 71.844, cat: 1, oxy: 1, el: 'Fe2' },
  MnO: { mw: 70.937, cat: 1, oxy: 1, el: 'Mn' },
  MgO: { mw: 40.304, cat: 1, oxy: 1, el: 'Mg' },
  CaO: { mw: 56.077, cat: 1, oxy: 1, el: 'Ca' },
  NiO: { mw: 74.693, cat: 1, oxy: 1, el: 'Ni' },
  BaO: { mw: 153.326, cat: 1, oxy: 1, el: 'Ba' },
  SrO: { mw: 103.619, cat: 1, oxy: 1, el: 'Sr' },
  ZrO2: { mw: 123.223, cat: 1, oxy: 2, el: 'Zr' },
  Na2O: { mw: 61.979, cat: 2, oxy: 1, el: 'Na' },
  K2O: { mw: 94.196, cat: 2, oxy: 1, el: 'K' },
  P2O5: { mw: 141.945, cat: 2, oxy: 5, el: 'P' },
};

/** Structural expectations for a mineral group. */
export interface StructureSpec {
  /** Oxygens the formula is normalized to. */
  oxygenBasis: number;
  /** Expected total cations per formula unit. */
  idealCations: number;
  /** Acceptable spread in the cation total before the fit is judged poor. */
  cationTolerance: number;
  /** Expected tetrahedral (Si + Al) occupancy, where diagnostic. */
  tetrahedral?: { min: number; max: number };
  /**
   * Count Si alone as tetrahedral. In garnet, Al sits on the octahedral Y
   * site, so Si + Al (about 5 on 12 O) would reject every real garnet.
   */
  tetrahedralSiOnly?: boolean;
  /**
   * Tetrahedral sites available. Al fills them after Si and the rest goes
   * octahedral, so an aluminous amphibole such as pargasite (Si6 Al3) has
   * T = 8, not 9.
   */
  tetrahedralSites?: number;
  /**
   * Estimate Fe3+ from charge balance (Droop 1987) when only total iron is
   * reported. Without it a magnetite analysed as FeOT gives 4 cations on
   * 4 O instead of 3 and fails its own structure.
   */
  ferricByCharge?: boolean;
  /**
   * Cations the structure REQUIRES, as apfu on this oxygen basis. A mica
   * without interlayer K is not a mica however well its cation total adds
   * up; an apatite without P is not an apatite. Without these, loose-
   * tolerance groups like amphibole and mica act as catch-alls and a
   * whole-rock analysis "fits" them.
   */
  requires?: Array<{ el: string | string[]; min: number }>;
  /**
   * The most the structure can hold. Without a limit on K an iron-rich biotite passes as a
   * garnet (8 cations on 12 O) or a pyroxene.
   */
  max?: Partial<Record<string, number>>;
  /** The most a group of cations can add up to together. */
  maxSum?: { el: string[]; max: number };
  /** Idealized formula, for display. */
  formula?: string;
}

// Limits below are read off labelled GEOROC analyses (300 per group): each lies beyond the
// 99th percentile of the mineral and inside the range of the rocks that used to pass for it.
// A feldspar holds next to no Mg or Ti; a trachyte or andesite does.
const FELDSPAR_LIMITS = { max: { Mg: 0.05, Ti: 0.012 }, maxSum: { el: ['Fe2', 'Fe3'], max: 0.12 } };
// Si to Mn fill 13 sites on 23 O (a little more with all iron as Fe2+), and hold little Cr.
// A komatiite, or a Cr-rich garnet, has more. Ca fills two sites at most; an augite has more.
const AMPHIBOLE_LIMITS = { max: { Cr: 0.4, Ca: 2.1 }, maxSum: { el: ['Si', 'Al', 'Ti', 'Cr', 'Fe2', 'Fe3', 'Mg', 'Mn'], max: 13.55 } };

/**
 * Oxygen bases and ideal cation totals by mineral group or species.
 * Keys are matched case-insensitively against the reference name first, then
 * its group.
 */
export const STRUCTURE_SPECS: Record<string, StructureSpec> = {
  // --- Nesosilicates -----------------------------------------------------
  olivine: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.06, tetrahedral: { min: 0.94, max: 1.12 }, requires: [{ el: ['Mg', 'Fe2', 'Mn'], min: 1.5 }], max: { Al: 0.04, Ca: 0.1 }, formula: '(Mg,Fe)2SiO4' },
  forsterite: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.06, tetrahedral: { min: 0.94, max: 1.12 }, requires: [{ el: ['Mg', 'Fe2', 'Mn'], min: 1.5 }], max: { Al: 0.04, Ca: 0.1 }, formula: 'Mg2SiO4' },
  fayalite: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.06, tetrahedral: { min: 0.94, max: 1.12 }, requires: [{ el: ['Mg', 'Fe2', 'Mn'], min: 1.5 }], max: { Al: 0.04, Ca: 0.1 }, formula: 'Fe2SiO4' },
  garnet: { oxygenBasis: 12, idealCations: 8, cationTolerance: 0.15, tetrahedral: { min: 2.85, max: 3.15 }, tetrahedralSiOnly: true, ferricByCharge: true, requires: [{ el: ['Al', 'Cr', 'Fe3', 'Ti'], min: 1.6 }], max: { K: 0.03, Na: 0.15 }, formula: 'X3Y2(SiO4)3' },
  // GEOROC's bare "Andradite" would otherwise fall back to olivine.
  andradite: { oxygenBasis: 12, idealCations: 8, cationTolerance: 0.15, tetrahedral: { min: 2.5, max: 3.15 }, tetrahedralSiOnly: true, ferricByCharge: true, requires: [{ el: 'Ca', min: 1.5 }], max: { K: 0.03, Na: 0.15 }, formula: 'Ca3Fe2(SiO4)3' },
  // Al2SiO5 polymorphs and staurolite would otherwise fall back to olivine.
  kyanite: { oxygenBasis: 5, idealCations: 3, cationTolerance: 0.08, requires: [{ el: 'Al', min: 1.7 }], formula: 'Al2SiO5' },
  // 23.5 O: the oxide-only basis of Fe2Al9Si4O23(OH).
  staurolite: { oxygenBasis: 23.5, idealCations: 15, cationTolerance: 0.6, requires: [{ el: 'Al', min: 8 }], formula: 'Fe2Al9Si4O23(OH)' },
  zircon: { oxygenBasis: 4, idealCations: 2, cationTolerance: 0.08, formula: 'ZrSiO4' },
  titanite: { oxygenBasis: 5, idealCations: 3, cationTolerance: 0.12, requires: [{ el: 'Ca', min: 0.7 }, { el: 'Ti', min: 0.5 }], formula: 'CaTiSiO5' },
  sphene: { oxygenBasis: 5, idealCations: 3, cationTolerance: 0.12, requires: [{ el: 'Ca', min: 0.7 }, { el: 'Ti', min: 0.5 }], formula: 'CaTiSiO5' },

  // --- Inosilicates ------------------------------------------------------
  pyroxene: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02 }, tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, formula: 'XYZ2O6' },
  clinopyroxene: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02 }, tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, formula: '(Ca,Mg,Fe)2Si2O6' },
  // Opx holds under 5% Wo; the Ca limit keeps a komatiite (4 cations on 6 O, too) out.
  orthopyroxene: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02, Ca: 0.2 }, tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, formula: '(Mg,Fe)2Si2O6' },
  // Morimoto (1988): augite has more than 20% Wo, pigeonite more than 5%.
  augite: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02 }, requires: [{ el: 'Ca', min: 0.4 }], tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, formula: '(Ca,Mg,Fe)2Si2O6' },
  diopside: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02 }, tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, formula: 'CaMgSi2O6' },
  enstatite: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02, Ca: 0.2 }, tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, formula: 'Mg2Si2O6' },
  // Sodic pyroxenes carry Al on M1, so Al fills T only after Si. Their Na
  // requirement keeps a whole-rock basalt (about 4 cations on 6 O, too)
  // from fitting once that split is allowed; ordinary pyroxenes keep the
  // strict Si + Al test for the same reason.
  omphacite: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.1, max: { K: 0.02 }, tetrahedral: { min: 1.9, max: 2.1 }, tetrahedralSites: 2, ferricByCharge: true, requires: [{ el: 'Na', min: 0.3 }], formula: '(Ca,Na)(Mg,Fe,Al)Si2O6' },
  // Without the Na requirement an iron-rich pigeonite is nearest to aegirine.
  aegirine: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02 }, tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, requires: [{ el: 'Na', min: 0.5 }], formula: 'NaFe3+Si2O6' },
  jadeite: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02 }, tetrahedral: { min: 1.9, max: 2.1 }, tetrahedralSites: 2, requires: [{ el: 'Na', min: 0.6 }], formula: 'NaAlSi2O6' },
  pigeonite: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.08, max: { K: 0.02 }, requires: [{ el: 'Ca', min: 0.1 }], tetrahedral: { min: 1.9, max: 2.1 }, ferricByCharge: true, formula: '(Mg,Fe,Ca)2Si2O6' },
  // Amphiboles are hydrous; the anhydrous analysis is normalized to 23 O.
  amphibole: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: ['Ca', 'Na', 'K'], min: 1.2 }], ...AMPHIBOLE_LIMITS, formula: 'A0-1B2C5T8O22(OH)2' },
  hornblende: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Ca', min: 1.2 }], ...AMPHIBOLE_LIMITS, formula: 'Ca2(Mg,Fe,Al)5(Al,Si)8O22(OH)2' },
  // Pargasite has Si6 Al3, so Al must be split between T and C sites. Its
  // cation total (16, with a full A site) and A-site Na + K are what keep a
  // whole-rock basalt from fitting it once that split is allowed.
  pargasite: { oxygenBasis: 23, idealCations: 16, cationTolerance: 0.3, tetrahedral: { min: 7.4, max: 8.4 }, tetrahedralSites: 8, requires: [{ el: 'Ca', min: 1.5 }, { el: ['Na', 'K'], min: 0.5 }], ...AMPHIBOLE_LIMITS, formula: 'NaCa2(Mg4Al)(Si6Al2)O22(OH)2' },
  // Named amphiboles that would otherwise fall back to the pyroxene spec.
  // GEOROC amphibole group names.
  tschermakite: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Ca', min: 1.2 }], ...AMPHIBOLE_LIMITS, formula: 'Ca2(Mg3Al2)(Si6Al2)O22(OH)2' },
  hastingsite: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Ca', min: 1.2 }], ...AMPHIBOLE_LIMITS, formula: 'NaCa2(Fe4Fe3+)(Si6Al2)O22(OH)2' },
  richterite: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Na', min: 1 }], ...AMPHIBOLE_LIMITS, formula: 'Na(CaNa)Mg5Si8O22(OH)2' },
  arfvedsonite: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Na', min: 1.5 }], ...AMPHIBOLE_LIMITS, formula: 'NaNa2(Fe4Fe3+)Si8O22(OH)2' },
  edenite: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Ca', min: 1.2 }, { el: ['Na', 'K'], min: 0.4 }], ...AMPHIBOLE_LIMITS, formula: 'NaCa2Mg5(Si7Al)O22(OH)2' },
  tremolite: { oxygenBasis: 23, idealCations: 15, cationTolerance: 0.5, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Ca', min: 1.5 }], ...AMPHIBOLE_LIMITS, formula: 'Ca2Mg5Si8O22(OH)2' },
  actinolite: { oxygenBasis: 23, idealCations: 15, cationTolerance: 0.5, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Ca', min: 1.5 }], ...AMPHIBOLE_LIMITS, formula: 'Ca2(Mg,Fe)5Si8O22(OH)2' },
  glaucophane: { oxygenBasis: 23, idealCations: 15, cationTolerance: 0.5, tetrahedral: { min: 7.4, max: 8.4 }, tetrahedralSites: 8, requires: [{ el: 'Na', min: 1.5 }, { el: ['Mg', 'Fe2'], min: 2.5 }], ...AMPHIBOLE_LIMITS, formula: 'Na2(Mg3Al2)Si8O22(OH)2' },
  riebeckite: { oxygenBasis: 23, idealCations: 15, cationTolerance: 0.5, tetrahedral: { min: 7.4, max: 8.4 }, tetrahedralSites: 8, ferricByCharge: true, requires: [{ el: 'Na', min: 1.5 }, { el: ['Fe2', 'Fe3'], min: 2.5 }], ...AMPHIBOLE_LIMITS, formula: 'Na2(Fe3Fe3+2)Si8O22(OH)2' },
  kaersutite: { oxygenBasis: 23, idealCations: 15.5, cationTolerance: 0.7, tetrahedral: { min: 7.4, max: 8.4 }, requires: [{ el: 'Ca', min: 1.2 }, { el: 'Ti', min: 0.2 }], ...AMPHIBOLE_LIMITS, formula: 'NaCa2(Mg,Fe,Ti)5Si6Al2O23' },

  // --- Tectosilicates ----------------------------------------------------
  feldspar: { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, tetrahedral: { min: 3.9, max: 4.1 }, requires: [{ el: ['Na', 'K', 'Ca', 'Ba'], min: 0.7 }], ...FELDSPAR_LIMITS, formula: '(Na,K,Ca)(Al,Si)4O8' },
  plagioclase: { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, tetrahedral: { min: 3.9, max: 4.1 }, requires: [{ el: ['Na', 'Ca'], min: 0.7 }], ...FELDSPAR_LIMITS, formula: '(Na,Ca)(Al,Si)4O8' },
  'alkali feldspar': { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, tetrahedral: { min: 3.9, max: 4.1 }, requires: [{ el: ['Na', 'K', 'Ca', 'Ba'], min: 0.7 }], ...FELDSPAR_LIMITS, formula: '(K,Na)AlSi3O8' },
  sanidine: { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, tetrahedral: { min: 3.9, max: 4.1 }, requires: [{ el: ['Na', 'K', 'Ca', 'Ba'], min: 0.7 }], ...FELDSPAR_LIMITS, formula: 'KAlSi3O8' },
  orthoclase: { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, tetrahedral: { min: 3.9, max: 4.1 }, requires: [{ el: ['Na', 'K', 'Ca', 'Ba'], min: 0.7 }], ...FELDSPAR_LIMITS, formula: 'KAlSi3O8' },
  microcline: { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, tetrahedral: { min: 3.9, max: 4.1 }, requires: [{ el: ['Na', 'K', 'Ca', 'Ba'], min: 0.7 }], ...FELDSPAR_LIMITS, formula: 'KAlSi3O8' },
  anorthoclase: { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, tetrahedral: { min: 3.9, max: 4.1 }, requires: [{ el: 'K', min: 0.1 }, { el: ['Na', 'K', 'Ca'], min: 0.7 }], ...FELDSPAR_LIMITS, formula: '(Na,K)AlSi3O8' },
  quartz: { oxygenBasis: 2, idealCations: 1, cationTolerance: 0.04, formula: 'SiO2' },
  // Natural nepheline holds excess Si with vacancies, so its cation total falls below 3.
  nepheline: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.15, requires: [{ el: ['Na', 'K'], min: 0.6 }], formula: 'NaAlSiO4' },
  leucite: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.1, requires: [{ el: 'K', min: 0.5 }], formula: 'KAlSi2O6' },
  kalsilite: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.15, requires: [{ el: 'K', min: 0.6 }], formula: 'KAlSiO4' },
  feldspathoid: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.15, requires: [{ el: ['Na', 'K'], min: 0.6 }], formula: '(Na,K)AlSiO4' },

  // --- Phyllosilicates ---------------------------------------------------
  // A feldspar on 22 O has 2.75 alkalis and 13.75 cations, so alkalis alone do not make a mica:
  // it also needs more Al + Mg + Fe than a feldspar has, and next to no Ca.
  mica: { oxygenBasis: 22, idealCations: 14, cationTolerance: 0.8, requires: [{ el: ['K', 'Na'], min: 1.0 }, { el: ['Al', 'Mg', 'Fe2', 'Fe3'], min: 5 }], max: { Ca: 0.5 }, formula: 'X2Y4-6Z8O20(OH)4' },
  biotite: { oxygenBasis: 22, idealCations: 15.5, cationTolerance: 0.9, requires: [{ el: 'K', min: 1.0 }, { el: ['Mg', 'Fe2'], min: 3.0 }], formula: 'K2(Mg,Fe)6(Si,Al)8O20(OH)4' },
  // Annite is the Fe end-member of biotite, not a generic mica.
  annite: { oxygenBasis: 22, idealCations: 15.5, cationTolerance: 0.9, requires: [{ el: 'K', min: 1.0 }, { el: ['Mg', 'Fe2'], min: 3.0 }], formula: 'K2Fe6(Si,Al)8O20(OH)4' },
  phlogopite: { oxygenBasis: 22, idealCations: 15.5, cationTolerance: 0.9, requires: [{ el: 'K', min: 1.0 }, { el: 'Mg', min: 3.0 }], formula: 'K2Mg6(Si,Al)8O20(OH)4' },
  sericite: { oxygenBasis: 22, idealCations: 14, cationTolerance: 0.8, requires: [{ el: 'K', min: 1.0 }, { el: 'Al', min: 4.0 }], max: { Ca: 0.5 }, formula: 'K2Al4(Si,Al)8O20(OH)4' },
  paragonite: { oxygenBasis: 22, idealCations: 14, cationTolerance: 0.8, requires: [{ el: 'Na', min: 1.0 }, { el: 'Al', min: 4.0 }], max: { Ca: 0.5 }, formula: 'Na2Al4(Si,Al)8O20(OH)4' },
  muscovite: { oxygenBasis: 22, idealCations: 14, cationTolerance: 0.8, requires: [{ el: 'K', min: 1.0 }, { el: 'Al', min: 4.0 }], max: { Ca: 0.5 }, formula: 'K2Al4(Si,Al)8O20(OH)4' },

  // --- Oxides ------------------------------------------------------------
  spinel: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.1, ferricByCharge: true, formula: '(Mg,Fe)(Al,Cr,Fe)2O4' },
  'chrome-spinel': { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.1, ferricByCharge: true, formula: '(Mg,Fe)(Cr,Al)2O4' },
  chromite: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.1, ferricByCharge: true, formula: 'FeCr2O4' },
  magnetite: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.1, ferricByCharge: true, formula: 'Fe3O4' },
  'titano-magnetite': { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.12, ferricByCharge: true, formula: '(Fe,Ti)3O4' },
  ilmenite: { oxygenBasis: 3, idealCations: 2, cationTolerance: 0.07, ferricByCharge: true, requires: [{ el: 'Ti', min: 0.3 }], formula: 'FeTiO3' },
  rutile: { oxygenBasis: 2, idealCations: 1, cationTolerance: 0.05, formula: 'TiO2' },
  hematite: { oxygenBasis: 3, idealCations: 2, cationTolerance: 0.07, ferricByCharge: true, formula: 'Fe2O3' },
  perovskite: { oxygenBasis: 3, idealCations: 2, cationTolerance: 0.1, requires: [{ el: 'Ca', min: 0.5 }], formula: 'CaTiO3' },

  // --- Extended set: species the group fallbacks would misjudge ----------
  // Ca and Mn olivines: the generic olivine spec requires Mg + Fe >= 1.5.
  monticellite: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.08, tetrahedral: { min: 0.94, max: 1.12 }, formula: 'CaMgSiO4' },
  tephroite: { oxygenBasis: 4, idealCations: 3, cationTolerance: 0.08, tetrahedral: { min: 0.94, max: 1.12 }, formula: 'Mn2SiO4' },
  // Anhydrous bases for hydrous phases (OH and H2O are not carried as oxides).
  chloritoid: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.15, requires: [{ el: 'Al', min: 1.5 }], formula: 'FeAl2SiO5(OH)2' },
  // Iron in epidote is ferric.
  epidote: { oxygenBasis: 12.5, idealCations: 8, cationTolerance: 0.3, ferricByCharge: true, requires: [{ el: 'Ca', min: 1.6 }], max: { Mg: 0.3, Na: 0.1, K: 0.1 }, formula: 'Ca2(Al,Fe)3Si3O12(OH)' },
  zoisite: { oxygenBasis: 12.5, idealCations: 8, cationTolerance: 0.3, requires: [{ el: 'Ca', min: 1.6 }], max: { Mg: 0.3, Na: 0.1, K: 0.1 }, formula: 'Ca2Al3Si3O12(OH)' },
  lawsonite: { oxygenBasis: 8, idealCations: 5, cationTolerance: 0.1, requires: [{ el: 'Ca', min: 0.8 }], max: { Mg: 0.05, Na: 0.1 }, formula: 'CaAl2Si2O7(OH)2·H2O' },
  melilite: { oxygenBasis: 7, idealCations: 5, cationTolerance: 0.15, max: { Ti: 0.1 }, requires: [{ el: 'Ca', min: 1.6 }], formula: 'Ca2(Mg,Al)(Al,Si)2O7' },
  // Requires Mg + Fe: on 18 O a plagioclase also gives 11 cations.
  cordierite: { oxygenBasis: 18, idealCations: 11, cationTolerance: 0.3, requires: [{ el: ['Mg', 'Fe2'], min: 1.4 }, { el: 'Al', min: 3 }], max: { Ca: 0.2 }, formula: 'Mg2Al4Si5O18' },
  // Ca-poor amphiboles: the generic spec requires Ca + Na + K >= 1.2.
  cummingtonite: { oxygenBasis: 23, idealCations: 15, cationTolerance: 0.5, tetrahedral: { min: 7.4, max: 8.4 }, tetrahedralSites: 8, requires: [{ el: ['Mg', 'Fe2'], min: 5 }], max: { Ca: 0.35, K: 0.1, Al: 1 }, formula: '(Mg,Fe)7Si8O22(OH)2' },
  anthophyllite: { oxygenBasis: 23, idealCations: 15, cationTolerance: 0.5, tetrahedral: { min: 7.4, max: 8.4 }, tetrahedralSites: 8, requires: [{ el: ['Mg', 'Fe2'], min: 5 }], max: { Ca: 0.35, K: 0.1 }, formula: '(Mg,Fe)7Si8O22(OH)2' },
  analcime: { oxygenBasis: 6, idealCations: 4, cationTolerance: 0.15, requires: [{ el: 'Na', min: 0.7 }], max: { K: 0.1, Mg: 0.05 }, formula: 'NaAlSi2O6·H2O' },
  pyrophyllite: { oxygenBasis: 22, idealCations: 12, cationTolerance: 0.4, requires: [{ el: 'Al', min: 3 }], max: { K: 0.3 }, formula: 'Al2Si4O10(OH)2' },
  prehnite: { oxygenBasis: 11, idealCations: 7, cationTolerance: 0.2, requires: [{ el: 'Ca', min: 1.6 }], formula: 'Ca2Al2Si3O10(OH)2' },
  corundum: { oxygenBasis: 3, idealCations: 2, cationTolerance: 0.05, formula: 'Al2O3' },
  periclase: { oxygenBasis: 1, idealCations: 1, cationTolerance: 0.05, formula: 'MgO' },
  wüstite: { oxygenBasis: 1, idealCations: 1, cationTolerance: 0.05, formula: 'FeO' },
  merrillite: { oxygenBasis: 28, idealCations: 18, cationTolerance: 0.5, requires: [{ el: 'P', min: 6 }, { el: 'Ca', min: 7 }], formula: 'Ca9NaMg(PO4)7' },

  // --- Others ------------------------------------------------------------
  // 12.5 O: the oxide-only basis of Ca5(PO4)3X, since F and Cl are not
  // carried as oxides. On 12 O a stoichiometric apatite gives 7.68 cations.
  apatite: { oxygenBasis: 12.5, idealCations: 8, cationTolerance: 0.3, requires: [{ el: 'P', min: 2.0 }, { el: 'Ca', min: 3.5 }], formula: 'Ca5(PO4)3(F,Cl,OH)' },
  // Carbonates on an oxide-only basis: CO2 is rarely measured, and without
  // it CaCO3 is CaO, one cation per oxygen. On 3 O a calcite analysis gave
  // 3 cations against an ideal of 2 and never fitted its own structure. The
  // low analytical total then separates a carbonate from an oxide.
  calcite: { oxygenBasis: 1, idealCations: 1, cationTolerance: 0.05, requires: [{ el: 'Ca', min: 0.8 }], formula: 'CaCO3' },
  dolomite: { oxygenBasis: 2, idealCations: 2, cationTolerance: 0.1, requires: [{ el: 'Ca', min: 0.7 }, { el: ['Mg', 'Fe2'], min: 0.5 }], formula: 'CaMg(CO3)2' },
  ankerite: { oxygenBasis: 2, idealCations: 2, cationTolerance: 0.1, requires: [{ el: 'Ca', min: 0.7 }, { el: ['Mg', 'Fe2'], min: 0.5 }], formula: 'CaFe(CO3)2' },
  carbonate: { oxygenBasis: 1, idealCations: 1, cationTolerance: 0.05, formula: 'MCO3' },
  magnesite: { oxygenBasis: 1, idealCations: 1, cationTolerance: 0.05, requires: [{ el: 'Mg', min: 0.5 }], formula: 'MgCO3' },
  siderite: { oxygenBasis: 1, idealCations: 1, cationTolerance: 0.05, requires: [{ el: 'Fe2', min: 0.5 }], formula: 'FeCO3' },
  rhodochrosite: { oxygenBasis: 1, idealCations: 1, cationTolerance: 0.05, requires: [{ el: 'Mn', min: 0.7 }], formula: 'MnCO3' },
  // Hydrous sheet silicates on their anhydrous oxygen basis.
  kaolinite: { oxygenBasis: 7, idealCations: 4, cationTolerance: 0.15, requires: [{ el: 'Al', min: 1.6 }], formula: 'Al2Si2O5(OH)4' },
  serpentine: { oxygenBasis: 7, idealCations: 5, cationTolerance: 0.2, requires: [{ el: ['Mg', 'Fe2'], min: 2.4 }], formula: 'Mg3Si2O5(OH)4' },
  talc: { oxygenBasis: 11, idealCations: 7, cationTolerance: 0.2, requires: [{ el: ['Mg', 'Fe2'], min: 2.4 }], formula: 'Mg3Si4O10(OH)2' },
  chlorite: { oxygenBasis: 14, idealCations: 10, cationTolerance: 0.4, requires: [{ el: ['Mg', 'Fe2'], min: 3 }], max: { Ca: 0.3 }, formula: '(Mg,Fe)5Al(AlSi3)O10(OH)8' },
};

/** Group-level fallbacks when the species is not listed. */
const GROUP_SPECS: Record<string, string> = {
  Nesosilicate: 'olivine',
  Inosilicate: 'pyroxene',
  Tectosilicate: 'feldspar',
  Phyllosilicate: 'mica',
  Oxide: 'spinel',
  Phosphate: 'apatite',
  Carbonate: 'carbonate',
};

export interface StructuralFormula {
  oxygenBasis: number;
  /** Cations per formula unit, keyed by element. */
  apfu: Record<string, number>;
  /** Sum of all cations. */
  cationSum: number;
  /** Tetrahedral Si + Al (Si alone for garnet). */
  tetrahedral: number;
  /** |cationSum - ideal|, the primary stoichiometric misfit. */
  deviation: number;
  /**
   * 0-1 quality of the structural fit. 1 means the analysis normalizes to the
   * ideal cation total on that oxygen basis.
   */
  fit: number;
  /** Human-readable formula, e.g. "(Mg1.80Fe0.20)Si1.00O4". */
  text: string;
}

const specCache = new Map<string, StructureSpec | undefined>();
/** Looks up the structural expectations for a reference. */
export function structureSpecFor(name: string, group?: string): StructureSpec | undefined {
  const key = `${name}|${group}`;
  if (!specCache.has(key)) specCache.set(key, findSpec(name, group));
  return specCache.get(key);
}

function findSpec(name: string, group?: string): StructureSpec | undefined {
  const n = name.toLowerCase().trim();
  if (STRUCTURE_SPECS[n]) return STRUCTURE_SPECS[n];
  // The species first, then the whole name: "Pigeonite (Low-Ca Clinopyroxene)" is a
  // pigeonite. Within each, the longest key, so "clinopyroxene" beats "pyroxene".
  for (const part of [n.split('(')[0], n]) {
    const key = Object.keys(STRUCTURE_SPECS)
      .filter((k) => part.includes(k))
      .sort((a, b) => b.length - a.length)[0];
    if (key) return STRUCTURE_SPECS[key];
  }
  if (group && GROUP_SPECS[group]) return STRUCTURE_SPECS[GROUP_SPECS[group]];
  return undefined;
}

/**
 * Computes the structural formula of an analysis on a given oxygen basis.
 *
 * Iron is split into Fe2+/Fe3+ only if the analysis reports both; otherwise
 * all iron is carried as Fe2+, which is the usual EPMA convention.
 */
export function structuralFormula(
  oxides: OxideComposition,
  spec: StructureSpec
): StructuralFormula {
  let totalOxygen = 0;
  const moles: Record<string, number> = {};

  const iron = resolveIron(oxides);
  const hasBoth = !!oxides.FeO && !!oxides.Fe2O3; // a zero is a blank column, not a measured split

  for (const [ox, wt] of Object.entries(oxides)) {
    if (typeof wt !== 'number' || !Number.isFinite(wt) || wt <= 0) continue;
    if (ox === 'FeOT' || ox === 'Fe2O3T' || ox === 'FeO_equiv') continue;
    if (!hasBoth && (ox === 'FeO' || ox === 'Fe2O3')) continue;
    const f = FACTORS[ox];
    if (!f) continue;
    const m = wt / f.mw;
    totalOxygen += m * f.oxy;
    moles[f.el] = (moles[f.el] || 0) + m * f.cat;
  }

  if (!hasBoth && iron.FeOT > 0) {
    const m = iron.FeOT / FACTORS.FeO.mw;
    totalOxygen += m;
    moles.Fe2 = (moles.Fe2 || 0) + m;
  }

  const scale = totalOxygen > 0 ? spec.oxygenBasis / totalOxygen : 0;
  const raw: Record<string, number> = {};
  let cationSum = 0;
  for (const [el, m] of Object.entries(moles)) {
    raw[el] = m * scale;
    cationSum += raw[el];
  }

  // Droop (1987): with all iron as Fe2+, a cation excess S > T on X oxygens
  // means some iron is ferric, Fe3+ = 2X(1 - T/S) on a T-cation formula.
  // When that asks for up to 20% more than the iron present, as analytical error
  // does in an all-ferric phase (aegirine, andradite), all of it is made ferric
  // and the excess left counts as misfit. A larger excess is not error but the
  // wrong structure (an amphibole read as garnet), so the iron stays ferrous.
  if (spec.ferricByCharge && !hasBoth && cationSum > spec.idealCations && raw.Fe2) {
    const x = spec.oxygenBasis;
    const tIdeal = spec.idealCations / cationSum;
    if (2 * x * (1 - tIdeal) <= raw.Fe2 * tIdeal * 1.2) {
      const t = Math.max(tIdeal, x / (x + raw.Fe2 / 2)); // the second is all iron ferric
      for (const el of Object.keys(raw)) raw[el] *= t;
      const fe3 = Math.min(2 * x * (1 - t), raw.Fe2);
      raw.Fe2 -= fe3;
      raw.Fe3 = (raw.Fe3 || 0) + fe3;
      cationSum *= t;
    }
  }

  const apfu: Record<string, number> = {};
  for (const [el, v] of Object.entries(raw)) apfu[el] = Math.round(v * 1e4) / 1e4;

  const siAl = (apfu.Si || 0) + (spec.tetrahedralSiOnly ? 0 : apfu.Al || 0);
  const tetrahedral = spec.tetrahedralSites ? Math.min(siAl, spec.tetrahedralSites) : siAl;
  const deviation = Math.abs(cationSum - spec.idealCations);

  // Fit falls off smoothly once the misfit exceeds the tolerance.
  let fit = Math.exp(-Math.pow(deviation / Math.max(spec.cationTolerance, 1e-6), 2));
  if (spec.tetrahedral) {
    const { min, max } = spec.tetrahedral;
    if (tetrahedral < min || tetrahedral > max) {
      const off = tetrahedral < min ? min - tetrahedral : tetrahedral - max;
      fit *= Math.exp(-Math.pow(off / Math.max(0.25, (max - min) / 2), 2));
    }
  }
  // Required site occupancies. A structure that is missing an essential
  // cation does not fit, however well the totals add up.
  if (spec.requires) {
    for (const req of spec.requires) {
      const els = Array.isArray(req.el) ? req.el : [req.el];
      const have = els.reduce((a, e) => a + (apfu[e] || 0), 0);
      if (have < req.min) {
        fit *= Math.max(0, have / req.min) ** 2;
      }
    }
  }

  for (const [el, max] of Object.entries(spec.max ?? {})) {
    if ((apfu[el] || 0) > max!) fit *= (max! / apfu[el]) ** 2;
  }
  if (spec.maxSum) {
    // Judged like the cation total: the excess against 0.25 of a site, or half of a small limit.
    const off = spec.maxSum.el.reduce((a, e) => a + (apfu[e] || 0), 0) - spec.maxSum.max;
    if (off > 0) fit *= Math.exp(-((off / Math.min(0.25, spec.maxSum.max / 2)) ** 2));
  }

  if (totalOxygen <= 0) fit = 0;

  const order = ['Si', 'Ti', 'Al', 'Cr', 'Fe3', 'Fe2', 'Mn', 'Mg', 'Ni', 'Ca', 'Na', 'K', 'Ba', 'Sr', 'P'];
  const text = () =>
    order
      .filter((el) => (apfu[el] || 0) >= 0.005)
      .map((el) => `${el.replace('Fe2', 'Fe²⁺').replace('Fe3', 'Fe³⁺')}${apfu[el].toFixed(2)}`)
      .join(' ') + ` O${spec.oxygenBasis}`;

  return {
    oxygenBasis: spec.oxygenBasis,
    apfu,
    cationSum: Number(cationSum.toFixed(3)),
    tetrahedral: Number(tetrahedral.toFixed(3)),
    deviation: Number(deviation.toFixed(3)),
    fit: Number(fit.toFixed(4)),
    // Built when read: a hundred candidates are tested for each one shown.
    get text() {
      return text();
    },
  };
}

/** End-member proportions for the common solid solutions, where applicable. */
export function endMembers(
  name: string,
  f: StructuralFormula
): { label: string; value: string } | undefined {
  const n = name.toLowerCase();
  const a = f.apfu;
  const mg = a.Mg || 0;
  const fe = (a.Fe2 || 0) + (a.Fe3 || 0);
  const ca = a.Ca || 0;
  const na = a.Na || 0;
  const k = a.K || 0;

  if (n.includes('olivine') || n.includes('forsterite') || n.includes('fayalite')) {
    if (mg + fe <= 0) return undefined;
    return { label: 'Forsterite content', value: `Fo${((mg / (mg + fe)) * 100).toFixed(0)}` };
  }
  if (n.includes('plagioclase') || n.includes('feldspar') || n.includes('albite') || n.includes('anorthite')) {
    const t = ca + na + k;
    if (t <= 0) return undefined;
    return {
      label: 'Feldspar end-members',
      value: `An${((ca / t) * 100).toFixed(0)} Ab${((na / t) * 100).toFixed(0)} Or${((k / t) * 100).toFixed(0)}`,
    };
  }
  if (n.includes('pyroxene') || n.includes('augite') || n.includes('diopside') || n.includes('enstatite')) {
    const t = ca + mg + fe;
    if (t <= 0) return undefined;
    return {
      label: 'Pyroxene quadrilateral',
      value: `Wo${((ca / t) * 100).toFixed(0)} En${((mg / t) * 100).toFixed(0)} Fs${((fe / t) * 100).toFixed(0)}`,
    };
  }
  if (n.includes('spinel') || n.includes('chromite')) {
    const cr = a.Cr || 0;
    const al = a.Al || 0;
    if (cr + al <= 0) return undefined;
    return { label: 'Cr#', value: `${((cr / (cr + al)) * 100).toFixed(0)}` };
  }
  return undefined;
}

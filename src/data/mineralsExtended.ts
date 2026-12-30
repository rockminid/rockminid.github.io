import { MineralGroup, MineralReference, OxideComposition } from '../types/geochem';

/**
 * Additional curated minerals: common rock-forming, metamorphic, accessory
 * and meteoritic phases missing from the original set.
 *
 * Ideal compositions are not typed in. Each is computed here from its
 * end-member formula, written as moles of oxide per formula unit, so the
 * numbers can be checked against the formula by reading one line. Water is
 * carried as LOI and carbonate as CO2 (also counted in LOI), following the
 * existing entries; the engine excludes both from the volatile-free basis.
 */

const MW: Record<string, number> = {
  SiO2: 60.084, TiO2: 79.866, Al2O3: 101.961, Cr2O3: 151.99, Fe2O3: 159.688, FeO: 71.844,
  MnO: 70.937, MgO: 40.304, CaO: 56.077, BaO: 153.326, Na2O: 61.979, K2O: 94.196,
  P2O5: 141.945, SO3: 80.063, CO2: 44.009, H2O: 18.015,
};

/** wt% oxides from moles of oxide per formula unit, summing to 100. */
export function oxidesFromMoles(moles: Record<string, number>): OxideComposition {
  const mass = Object.entries(moles).map(([ox, n]) => [ox, n * MW[ox]] as const);
  const total = mass.reduce((s, [, m]) => s + m, 0);
  const out: OxideComposition = {};
  for (const [ox, m] of mass) {
    const pct = Math.round((1e4 * m) / total) / 100;
    if (ox === 'H2O') out.LOI = (out.LOI ?? 0) + pct;
    else {
      out[ox] = pct;
      if (ox === 'CO2') out.LOI = (out.LOI ?? 0) + pct;
    }
  }
  return out;
}

interface Def {
  id: string;
  name: string;
  formula: string;
  group: MineralGroup;
  crystalSystem: string;
  moles: Record<string, number>;
  description: string;
}

const DEFS: Def[] = [
  // --- Nesosilicates -----------------------------------------------------
  { id: 'min-monticellite', name: 'Monticellite (Ca-Mg Olivine)', formula: 'CaMgSiO4', group: 'Nesosilicate', crystalSystem: 'Orthorhombic',
    moles: { CaO: 1, MgO: 1, SiO2: 1 }, description: 'Ca-olivine of contact-metamorphosed siliceous dolomites, kimberlites and melilitites.' },
  { id: 'min-tephroite', name: 'Tephroite (Mn-Olivine)', formula: 'Mn2SiO4', group: 'Nesosilicate', crystalSystem: 'Orthorhombic',
    moles: { MnO: 2, SiO2: 1 }, description: 'Manganese end-member of the olivine group, in Mn-rich metamorphic and skarn deposits.' },
  { id: 'min-uvarovite', name: 'Uvarovite (Ca-Cr Garnet)', formula: 'Ca3Cr2Si3O12', group: 'Nesosilicate', crystalSystem: 'Isometric',
    moles: { CaO: 3, Cr2O3: 1, SiO2: 3 }, description: 'Chromium garnet of serpentinites, chromitites and metamorphosed chromite-bearing rocks.' },
  { id: 'min-chloritoid', name: 'Chloritoid', formula: 'FeAl2SiO5(OH)2', group: 'Nesosilicate', crystalSystem: 'Monoclinic',
    moles: { FeO: 1, Al2O3: 1, SiO2: 1, H2O: 1 }, description: 'Index mineral of Fe-Al-rich metapelites at greenschist to lower amphibolite facies.' },
  // Intermediate members of the wide Fe-Mg series, so that no composition is far from a reference.
  { id: 'min-olivine-fo55', name: 'Olivine (Fo55)', formula: '(Mg1.1Fe0.9)SiO4', group: 'Nesosilicate', crystalSystem: 'Orthorhombic',
    moles: { MgO: 1.1, FeO: 0.9, SiO2: 1 }, description: 'Fe-rich olivine of evolved basalts, ferrogabbros and martian shergottites; mid-series composition.' },
  { id: 'min-olivine-fo30', name: 'Olivine (Fo30)', formula: '(Mg0.6Fe1.4)SiO4', group: 'Nesosilicate', crystalSystem: 'Orthorhombic',
    moles: { MgO: 0.6, FeO: 1.4, SiO2: 1 }, description: 'Fe-rich olivine of ferrogabbros, late-stage basaltic melts and martian shergottites; mid-series composition.' },
  // --- Sorosilicates -----------------------------------------------------
  { id: 'min-zoisite', name: 'Zoisite / Clinozoisite (Epidote group)', formula: 'Ca2Al3Si3O12(OH)', group: 'Sorosilicate', crystalSystem: 'Orthorhombic / Monoclinic',
    moles: { CaO: 2, Al2O3: 1.5, SiO2: 3, H2O: 0.5 }, description: 'Fe-poor epidote-group phase of metabasites, calc-silicates and saussuritized plagioclase.' },
  { id: 'min-lawsonite', name: 'Lawsonite', formula: 'CaAl2Si2O7(OH)2·H2O', group: 'Sorosilicate', crystalSystem: 'Orthorhombic',
    moles: { CaO: 1, Al2O3: 1, SiO2: 2, H2O: 2 }, description: 'High-pressure, low-temperature mineral of blueschists and subducted oceanic crust.' },
  { id: 'min-gehlenite', name: 'Gehlenite (Melilite)', formula: 'Ca2Al2SiO7', group: 'Sorosilicate', crystalSystem: 'Tetragonal',
    moles: { CaO: 2, Al2O3: 1, SiO2: 1 }, description: 'Al end-member of melilite; in melilitites, high-temperature skarns and Ca-Al-rich inclusions of chondrites.' },
  { id: 'min-akermanite', name: 'Åkermanite (Melilite)', formula: 'Ca2MgSi2O7', group: 'Sorosilicate', crystalSystem: 'Tetragonal',
    moles: { CaO: 2, MgO: 1, SiO2: 2 }, description: 'Mg end-member of melilite; in melilitites, kimberlites and Ca-Al-rich inclusions.' },
  // --- Cyclosilicates ----------------------------------------------------
  { id: 'min-cordierite', name: 'Cordierite', formula: 'Mg2Al4Si5O18', group: 'Cyclosilicate', crystalSystem: 'Orthorhombic',
    moles: { MgO: 2, Al2O3: 2, SiO2: 5 }, description: 'Low-pressure, high-temperature mineral of hornfelses, migmatites and peraluminous granites.' },
  // --- Inosilicates ------------------------------------------------------
  { id: 'min-wollastonite', name: 'Wollastonite (Pyroxenoid)', formula: 'CaSiO3', group: 'Inosilicate', crystalSystem: 'Triclinic',
    moles: { CaO: 1, SiO2: 1 }, description: 'Product of limestone-silica reaction in skarns and contact aureoles; also in some alkaline rocks.' },
  { id: 'min-rhodonite', name: 'Rhodonite (Pyroxenoid)', formula: 'CaMn4Si5O15', group: 'Inosilicate', crystalSystem: 'Triclinic',
    moles: { CaO: 1, MnO: 4, SiO2: 5 }, description: 'Manganese pyroxenoid of metamorphosed Mn-rich sediments and hydrothermal deposits.' },
  { id: 'min-pargasite', name: 'Pargasite', formula: 'NaCa2(Mg4Al)(Si6Al2)O22(OH)2', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { Na2O: 0.5, CaO: 2, MgO: 4, Al2O3: 1.5, SiO2: 6, H2O: 1 }, description: 'Aluminous calcic amphibole of mantle peridotites, amphibolites and hydrous basalts.' },
  { id: 'min-riebeckite', name: 'Riebeckite (Na-Amphibole)', formula: 'Na2Fe2+3Fe3+2Si8O22(OH)2', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { Na2O: 1, FeO: 3, Fe2O3: 1, SiO2: 8, H2O: 1 }, description: 'Sodic amphibole of peralkaline granites and syenites, and of banded iron formations.' },
  { id: 'min-cummingtonite', name: 'Cummingtonite (Mg-Fe Amphibole)', formula: '(Mg3.5Fe3.5)Si8O22(OH)2', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { MgO: 3.5, FeO: 3.5, SiO2: 8, H2O: 1 }, description: 'Ca-poor monoclinic amphibole of amphibolite-facies metabasites and Fe-rich metasediments; mid-series composition.' },
  { id: 'min-anthophyllite', name: 'Anthophyllite (Mg-Amphibole)', formula: 'Mg7Si8O22(OH)2', group: 'Inosilicate', crystalSystem: 'Orthorhombic',
    moles: { MgO: 7, SiO2: 8, H2O: 1 }, description: 'Orthorhombic Ca-poor amphibole of metamorphosed ultramafic rocks; Mg end-member.' },
  { id: 'min-enstatite-fe', name: 'Enstatite (En80 Orthopyroxene)', formula: '(Mg1.6Fe0.4)Si2O6', group: 'Inosilicate', crystalSystem: 'Orthorhombic',
    moles: { MgO: 1.6, FeO: 0.4, SiO2: 2 }, description: 'Fe-bearing enstatite (formerly bronzite) of peridotites, norites, ordinary chondrites and diogenites.' },
  { id: 'min-ferrosilite', name: 'Ferrosilite (Orthopyroxene)', formula: 'Fe2Si2O6', group: 'Inosilicate', crystalSystem: 'Orthorhombic',
    moles: { FeO: 2, SiO2: 2 }, description: 'Iron end-member of orthopyroxene, in high-pressure and high-grade iron-rich rocks.' },
  { id: 'min-ferrosilite-mg', name: 'Ferrosilite (En35 Orthopyroxene)', formula: '(Fe1.3Mg0.7)Si2O6', group: 'Inosilicate', crystalSystem: 'Orthorhombic',
    moles: { MgO: 0.7, FeO: 1.3, SiO2: 2 }, description: 'Fe-rich orthopyroxene of eucrites, ferrogabbros, charnockites and metamorphosed iron formations.' },
  { id: 'min-pigeonite', name: 'Pigeonite (Low-Ca Clinopyroxene)', formula: '(Ca0.2Mg1Fe0.8)Si2O6', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { CaO: 0.2, MgO: 1, FeO: 0.8, SiO2: 2 }, description: 'Low-Ca clinopyroxene of rapidly cooled basalts, lunar basalts, eucrites and martian shergottites; Wo10 En50 Fs40.' },
  { id: 'min-pigeonite-fe', name: 'Pigeonite (Fe-rich)', formula: '(Ca0.3Mg0.4Fe1.3)Si2O6', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { CaO: 0.3, MgO: 0.4, FeO: 1.3, SiO2: 2 }, description: 'Late-stage pigeonite of eucrites, lunar basalts and martian shergottites; Wo15 En20 Fs65.' },
  { id: 'min-augite-fe', name: 'Augite (Fe-rich)', formula: '(Ca0.65Mg0.45Fe0.9)Si2O6', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { CaO: 0.65, MgO: 0.45, FeO: 0.9, SiO2: 2 }, description: 'Fe-rich augite of ferrogabbros, evolved basalts and martian nakhlites and shergottites; Wo33 En22 Fs45.' },
  { id: 'min-ferro-actinolite', name: 'Ferro-actinolite', formula: 'Ca2Fe5Si8O22(OH)2', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { CaO: 2, FeO: 5, SiO2: 8, H2O: 1 }, description: 'Iron end-member of the tremolite series, in metamorphosed iron formations and skarns.' },
  { id: 'min-ferropargasite', name: 'Ferro-pargasite', formula: 'NaCa2(Fe4Al)(Si6Al2)O22(OH)2', group: 'Inosilicate', crystalSystem: 'Monoclinic',
    moles: { Na2O: 0.5, CaO: 2, FeO: 4, Al2O3: 1.5, SiO2: 6, H2O: 1 }, description: 'Iron-rich aluminous calcic amphibole of skarns, amphibolites and evolved plutonic rocks.' },
  // --- Tectosilicates ----------------------------------------------------
  { id: 'min-anorthoclase', name: 'Anorthoclase (Alkali Feldspar)', formula: '(Na0.75K0.25)AlSi3O8', group: 'Tectosilicate', crystalSystem: 'Triclinic',
    moles: { Na2O: 0.375, K2O: 0.125, Al2O3: 0.5, SiO2: 3 }, description: 'Na-rich high-temperature alkali feldspar of trachytes, phonolites and alkali basalts.' },
  { id: 'min-celsian', name: 'Celsian (Ba-Feldspar)', formula: 'BaAl2Si2O8', group: 'Tectosilicate', crystalSystem: 'Monoclinic',
    moles: { BaO: 1, Al2O3: 1, SiO2: 2 }, description: 'Barium feldspar of Mn-Ba metasediments and some alkaline rocks.' },
  { id: 'min-kalsilite', name: 'Kalsilite (Feldspathoid)', formula: 'KAlSiO4', group: 'Tectosilicate', crystalSystem: 'Hexagonal',
    moles: { K2O: 0.5, Al2O3: 0.5, SiO2: 1 }, description: 'Potassic feldspathoid of ultrapotassic lavas such as kamafugites.' },
  { id: 'min-analcime', name: 'Analcime', formula: 'NaAlSi2O6·H2O', group: 'Tectosilicate', crystalSystem: 'Isometric',
    moles: { Na2O: 0.5, Al2O3: 0.5, SiO2: 2, H2O: 1 }, description: 'Sodium zeolite of altered alkaline rocks, analcimites and low-grade metamorphic rocks.' },
  // --- Phyllosilicates ---------------------------------------------------
  { id: 'min-paragonite', name: 'Paragonite (Na White Mica)', formula: 'NaAl2(AlSi3O10)(OH)2', group: 'Phyllosilicate', crystalSystem: 'Monoclinic',
    moles: { Na2O: 0.5, Al2O3: 1.5, SiO2: 3, H2O: 1 }, description: 'Sodium white mica of metapelites and blueschist- to eclogite-facies rocks.' },
  { id: 'min-pyrophyllite', name: 'Pyrophyllite', formula: 'Al2Si4O10(OH)2', group: 'Phyllosilicate', crystalSystem: 'Triclinic / Monoclinic',
    moles: { Al2O3: 1, SiO2: 4, H2O: 1 }, description: 'Aluminous sheet silicate of low-grade metapelites and hydrothermally altered (advanced argillic) rocks.' },
  { id: 'min-prehnite', name: 'Prehnite', formula: 'Ca2Al2Si3O10(OH)2', group: 'Phyllosilicate', crystalSystem: 'Orthorhombic',
    moles: { CaO: 2, Al2O3: 1, SiO2: 3, H2O: 1 }, description: 'Low-grade metamorphic mineral (prehnite-pumpellyite facies) and vesicle filling in basalts.' },
  { id: 'min-annite', name: 'Annite (Fe-Mica)', formula: 'KFe3(AlSi3O10)(OH)2', group: 'Phyllosilicate', crystalSystem: 'Monoclinic',
    moles: { K2O: 0.5, FeO: 3, Al2O3: 0.5, SiO2: 3, H2O: 1 }, description: 'Iron end-member of biotite, in evolved granites, syenites and iron formations.' },
  { id: 'min-chamosite', name: 'Chamosite (Fe-Chlorite)', formula: '(Fe5Al)(AlSi3)O10(OH)8', group: 'Phyllosilicate', crystalSystem: 'Monoclinic',
    moles: { FeO: 5, Al2O3: 1, SiO2: 3, H2O: 4 }, description: 'Iron end-member of chlorite, in ironstones, low-grade metapelites and altered granites.' },
  // --- Oxides ------------------------------------------------------------
  { id: 'min-spinel', name: 'Spinel (Mg-Al Spinel)', formula: 'MgAl2O4', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { MgO: 1, Al2O3: 1 }, description: 'Aluminous spinel of mantle peridotites, marbles and high-temperature metamorphic rocks.' },
  { id: 'min-hercynite', name: 'Hercynite (Fe-Spinel)', formula: 'FeAl2O4', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { FeO: 1, Al2O3: 1 }, description: 'Iron-aluminium spinel of high-grade aluminous metapelites and emery.' },
  { id: 'min-ulvospinel', name: 'Ulvöspinel (Ti-Spinel)', formula: 'Fe2TiO4', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { FeO: 2, TiO2: 1 }, description: 'Titanium end-member of the magnetite series; in basalts, gabbros and lunar rocks.' },
  { id: 'min-corundum', name: 'Corundum', formula: 'Al2O3', group: 'Oxide', crystalSystem: 'Trigonal',
    moles: { Al2O3: 1 }, description: 'Aluminium oxide of silica-undersaturated, Al-rich metamorphic rocks, syenite pegmatites and emery.' },
  { id: 'min-perovskite', name: 'Perovskite', formula: 'CaTiO3', group: 'Oxide', crystalSystem: 'Orthorhombic',
    moles: { CaO: 1, TiO2: 1 }, description: 'Ca-titanate of kimberlites, melilitites, carbonatites and Ca-Al-rich inclusions of chondrites.' },
  { id: 'min-geikielite', name: 'Geikielite (Mg-Ilmenite)', formula: 'MgTiO3', group: 'Oxide', crystalSystem: 'Trigonal',
    moles: { MgO: 1, TiO2: 1 }, description: 'Magnesium end-member of the ilmenite group; in kimberlites and marbles.' },
  { id: 'min-pyrophanite', name: 'Pyrophanite (Mn-Ilmenite)', formula: 'MnTiO3', group: 'Oxide', crystalSystem: 'Trigonal',
    moles: { MnO: 1, TiO2: 1 }, description: 'Manganese end-member of the ilmenite group; in Mn-rich metamorphic rocks and granites.' },
  { id: 'min-periclase', name: 'Periclase', formula: 'MgO', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { MgO: 1 }, description: 'Magnesium oxide of high-temperature contact-metamorphosed dolomites.' },
  { id: 'min-chrome-spinel', name: 'Chrome-spinel (Mg-Al-Cr)', formula: '(Mg0.7Fe0.3)(Al1.2Cr0.8)O4', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { MgO: 0.7, FeO: 0.3, Al2O3: 0.6, Cr2O3: 0.4 }, description: 'Spinel of mantle peridotites and primitive basalts, Cr# 40.' },
  { id: 'min-ferropericlase', name: 'Ferropericlase', formula: '(Mg0.8Fe0.2)O', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { MgO: 0.8, FeO: 0.2 }, description: 'Lower-mantle oxide, found as inclusions in deep diamonds; Mg-rich part of the periclase-wüstite series.' },
  { id: 'min-magnesiowustite', name: 'Magnesiowüstite', formula: '(Fe0.6Mg0.4)O', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { FeO: 0.6, MgO: 0.4 }, description: 'Fe-rich part of the periclase-wüstite series; in shock veins of meteorites and in high-pressure experiments.' },
  { id: 'min-wustite', name: 'Wüstite', formula: 'FeO', group: 'Oxide', crystalSystem: 'Isometric',
    moles: { FeO: 1 }, description: 'Iron monoxide of reduced slags, meteorite fusion crusts and high-pressure experiments.' },
  // --- Carbonates --------------------------------------------------------
  { id: 'min-magnesite', name: 'Magnesite', formula: 'MgCO3', group: 'Carbonate', crystalSystem: 'Trigonal',
    moles: { MgO: 1, CO2: 1 }, description: 'Magnesium carbonate of altered ultramafic rocks and evaporites.' },
  { id: 'min-siderite', name: 'Siderite', formula: 'FeCO3', group: 'Carbonate', crystalSystem: 'Trigonal',
    moles: { FeO: 1, CO2: 1 }, description: 'Iron carbonate of sedimentary ironstones, hydrothermal veins and carbonatites.' },
  { id: 'min-rhodochrosite', name: 'Rhodochrosite', formula: 'MnCO3', group: 'Carbonate', crystalSystem: 'Trigonal',
    moles: { MnO: 1, CO2: 1 }, description: 'Manganese carbonate of hydrothermal veins and Mn-rich sediments.' },
  { id: 'min-ankerite', name: 'Ankerite (Dolomite group)', formula: 'CaFe(CO3)2', group: 'Carbonate', crystalSystem: 'Trigonal',
    moles: { CaO: 1, FeO: 1, CO2: 2 }, description: 'Fe-rich dolomite-group carbonate of hydrothermal and low-grade metamorphic rocks; Fe end-member.' },
  { id: 'min-magnesite-fe', name: 'Magnesite (Fe-rich)', formula: '(Mg0.7Fe0.3)CO3', group: 'Carbonate', crystalSystem: 'Trigonal',
    moles: { MgO: 0.7, FeO: 0.3, CO2: 1 }, description: 'Ferroan magnesite (breunnerite) of altered ultramafic rocks and some carbonaceous chondrites.' },
  { id: 'min-siderite-mg', name: 'Siderite (Mg-rich)', formula: '(Fe0.6Mg0.4)CO3', group: 'Carbonate', crystalSystem: 'Trigonal',
    moles: { FeO: 0.6, MgO: 0.4, CO2: 1 }, description: 'Magnesian siderite of hydrothermal veins, carbonatites and altered martian meteorites.' },
  // --- Phosphates and sulfates -------------------------------------------
  { id: 'min-merrillite', name: 'Merrillite (Phosphate)', formula: 'Ca9NaMg(PO4)7', group: 'Phosphate', crystalSystem: 'Trigonal',
    moles: { CaO: 9, Na2O: 0.5, MgO: 1, P2O5: 3.5 }, description: 'Anhydrous Ca phosphate of ordinary chondrites, martian and lunar rocks; the main phosphate in many meteorites.' },
  { id: 'min-anhydrite', name: 'Anhydrite', formula: 'CaSO4', group: 'Sulfate', crystalSystem: 'Orthorhombic',
    moles: { CaO: 1, SO3: 1 }, description: 'Anhydrous calcium sulfate of evaporites and porphyry-copper alteration zones.' },
  { id: 'min-barite', name: 'Barite', formula: 'BaSO4', group: 'Sulfate', crystalSystem: 'Orthorhombic',
    moles: { BaO: 1, SO3: 1 }, description: 'Barium sulfate of hydrothermal veins, sedimentary exhalative deposits and cold seeps.' },
];

export const MINERALS_EXTENDED: MineralReference[] = DEFS.map((d) => ({
  id: d.id,
  name: d.name,
  formula: d.formula,
  group: d.group,
  crystalSystem: d.crystalSystem,
  idealOxides: oxidesFromMoles(d.moles),
  description: d.description,
  source: 'curated',
}));

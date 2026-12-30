import { DatabaseReferences } from '../types/geochem';
import { MINERALS_DATASET } from './mineralsDataset';
import { ROCKS_DATASET } from './rocksDataset';

/**
 * World-Standard Mineral & Rock Database Cross-References
 * Links to pages and searches on public databases, with structural parameters and taxonomies from:
 * - Mindat.org (Hudson Institute of Mineralogy / Open Geosciences)
 * - Webmineral.com (Dana & Strunz Classifications)
 * - RRUFF Project (University of Arizona Raman & X-ray Diffraction Library)
 * - EarthChem / PetDB (Interdisciplinary Earth Data Alliance - Columbia University)
 * - GEOROC (DIGIS, University of Göttingen)
 *
 * Dana classes checked against Webmineral, Dec 2026.
 */

/**
 * Mindat page numbers by plain name, Dec 2026. Each is from Wikidata (property P6263) or a Wikipedia citation,
 * and was kept only where it fits Mindat's own numbering: old mineral numbers run alphabetically, rocks are
 * 48000-52500. A name that is not here is searched on Mindat instead.
 */
const MINDAT_IDS: Record<string, number> = {
  actinolite: 18, adakite: 50629, aegirine: 31, albite: 96, 'alkali basalt': 48493, almandine: 452,
  amphibole: 207, amphibolite: 48627, analcime: 210, andesine: 220, andesite: 48484, andradite: 223,
  anhydrite: 234, ankaramite: 50711, ankerite: 239, annite: 241, anorthite: 246, anorthoclase: 248,
  anorthosite: 48323, anthophyllite: 254, arfvedsonite: 325, arkose: 49127, augite: 419,
  'banded iron formation': 51456, barite: 549, basalt: 48492, 'basaltic andesite': 52111, benmoreite: 48472,
  biotite: 677, blueschist: 48737, boninite: 48490, bytownite: 815, calcite: 859, carbonatite: 48019,
  celsian: 928, chamosite: 967, chloritoid: 1017, chromite: 1036, clinopyroxenite: 48426,
  'continental flood basalt': 48492, cordierite: 1128, corundum: 1136, cummingtonite: 1170, dacite: 48447,
  diopside: 1294, diorite: 48226, dolerite: 48432, dolomite: 1304, dolostone: 49219, dunite: 48408,
  eclogite: 48628, edenite: 1351, 'enriched mid ocean ridge basalt': 48492, enstatite: 1384, epidote: 1389,
  fayalite: 1458, feldspar: 1624, ferrosilite: 1528, fluorapatite: 1572, foidite: 48512, forsterite: 1584,
  gabbro: 48275, gabbronorite: 48284, gehlenite: 1668, geikielite: 1670, glaucophane: 1704, granite: 48141,
  granodiorite: 48163, granulite: 50015, grossular: 1755, gypsum: 1784, harzburgite: 48415,
  hastingsite: 1824, 'hawaiian tholeiitic shield basalt': 48498, hedenbergite: 1842, hematite: 1856,
  hercynite: 1875, hornblende: 1930, hypersthene: 1995, 'i type granite': 48141, ilmenite: 2013,
  jadeite: 2062, kaersutite: 2129, kalsilite: 2142, kaolinite: 2156, kimberlite: 48035, komatiite: 48568,
  kyanite: 2303, latite: 48473, lawsonite: 2353, leucitite: 48522, limestone: 49160, magnesite: 2482,
  magnetite: 2538, microcline: 2704, monticellite: 2768, monzogranite: 48160, monzonite: 48196,
  mugearite: 48462, muscovite: 2815, nepheline: 2880, nephelinite: 48513, norite: 48288,
  'normal mid ocean ridge basalt': 48492, 'ocean island alkali basalt': 48493, oligoclase: 2974,
  olivine: 2983, omphacite: 2991, orthoclase: 3026, orthopyroxenite: 48427, paragonite: 3090,
  pargasite: 3119, peridotite: 48407, perovskite: 3166, phlogopite: 3193, phonolite: 48540, picrite: 48570,
  picrobasalt: 48571, pigeonite: 3210, prehnite: 3277, pyrite: 3314, pyrophyllite: 3323, pyroxenite: 48417,
  quartz: 3337, 'quartz arenite': 49116, rhodochrosite: 3406, rhodonite: 3407, rhyodacite: 48448,
  rhyolite: 48451, richterite: 3416, riebeckite: 3418, rutile: 3486, 's type granite': 48141, sanidine: 3521,
  serpentinite: 48762, shoshonite: 48463, siderite: 3647, spessartine: 3725, spinel: 3729,
  strontianite: 3805, syenite: 48213, syenogranite: 50288, talc: 3875, tephrite: 48563, tephroite: 3913,
  'tholeiitic basalt': 48498, titanite: 3977, tonalite: 48173, trachyandesite: 48471, trachybasalt: 48475,
  trachyte: 48478, tremolite: 4011, trondhjemite: 51928, tschermakite: 4035, uvarovite: 4125,
  wollastonite: 4323, zircon: 4421, zoisite: 4430, åkermanite: 70,
};

const MINERAL_DATABASE_REFS: Record<string, Partial<DatabaseReferences>> = {
  'min-forsterite': {
    danaClassification: '51.03.01.02 (Olivine Group)',
    strunzClassification: '09.AC.05 (Nesosilicates without additional anions)',
    rruffSpaceGroup: 'Pbnm (62)',
    rruffCellParameters: 'a=4.752Å, b=10.198Å, c=5.981Å, α=β=γ=90°',
    imaSymbol: 'Fo',
    typeLocality: 'Monte Somma, Somma-Vesuvius Complex, Naples, Campania, Italy',
    earthchemSetting: 'Mantle peridotites, komatiites, primitive arc/oceanic picrites',
  },
  'min-chrysolite-ol': {
    danaClassification: '51.03.01.00 (Olivine Group)',
    strunzClassification: '09.AC.05 (Olivine series)',
    rruffSpaceGroup: 'Pbnm (62)',
    rruffCellParameters: 'a=4.764Å, b=10.231Å, c=5.992Å',
    imaSymbol: 'Ol',
    typeLocality: 'Zabargad Island (St. John\'s Island), Red Sea, Egypt',
    earthchemSetting: 'Mid-ocean ridge basalt (MORB), oceanic crust, layered gabbro',
  },
  'min-fayalite': {
    danaClassification: '51.03.01.01 (Olivine Group: Fe-endmember)',
    strunzClassification: '09.AC.05 (Nesosilicates: Olivine)',
    rruffSpaceGroup: 'Pbnm (62)',
    rruffCellParameters: 'a=4.820Å, b=10.478Å, c=6.087Å',
    imaSymbol: 'Fa',
    typeLocality: 'Faial Island, Azores, Portugal',
    earthchemSetting: 'Alkaline silica-saturated granites, ferrogabbros, eulysites',
  },
  'min-diopside': {
    danaClassification: '65.01.03a.01 (Clinopyroxene: Ca-Mg-Fe-Na)',
    strunzClassification: '09.DA.15 (Inosilicates with 2-periodic single chains)',
    rruffSpaceGroup: 'C2/c (15)',
    rruffCellParameters: 'a=9.746Å, b=8.899Å, c=5.251Å, β=105.63°',
    imaSymbol: 'Di',
    typeLocality: 'Mussa Alp, Ala Valley, Piedmont, Italy',
    earthchemSetting: 'Skarns, mantle lherzolites, kimberlites, calc-silicates',
  },
  'min-augite': {
    danaClassification: '65.01.03a.03 (Clinopyroxene Group)',
    strunzClassification: '09.DA.15 (Inosilicate: Pyroxene)',
    rruffSpaceGroup: 'C2/c (15)',
    rruffCellParameters: 'a=9.73Å, b=8.91Å, c=5.26Å, β=106.3°',
    imaSymbol: 'Aug',
    typeLocality: 'Bilina, Bohemia, Czech Republic',
    earthchemSetting: 'Mafic igneous rocks (basalts, gabbros, andesites, dolerites)',
  },
  'min-enstatite': {
    danaClassification: '65.01.02.01 (Orthopyroxene Group)',
    strunzClassification: '09.DA.05 (Inosilicates: single chain)',
    rruffSpaceGroup: 'Pbca (61)',
    rruffCellParameters: 'a=18.225Å, b=8.813Å, c=5.180Å',
    imaSymbol: 'En',
    typeLocality: 'Zdar Mountain (Zdjar), Moravia, Czech Republic',
    earthchemSetting: 'Harzburgites, lherzolites, norites, chondritic meteorites',
  },
  'min-quartz': {
    danaClassification: '75.01.03.01 (Tectosilicates: Silica Group)',
    strunzClassification: '04.DA.05 (Oxides with Metal:Oxygen = 1:2)',
    rruffSpaceGroup: 'P3₁21 (152) / P3₂21 (154)',
    rruffCellParameters: 'a=4.913Å, c=5.405Å, α=β=90°, γ=120°',
    imaSymbol: 'Qz',
    typeLocality: 'Worldwide (Classic: Saint-Gothard, Uri, Switzerland)',
    earthchemSetting: 'Felsic plutonic/volcanic rocks, quartzites, hydrothermal veins',
  },
  'min-albite': {
    danaClassification: '76.01.03.01 (Plagioclase Feldspar Group)',
    strunzClassification: '09.FA.35 (Tectosilicates without zeolitic H2O)',
    rruffSpaceGroup: 'C-1 (2)',
    rruffCellParameters: 'a=8.144Å, b=12.787Å, c=7.160Å, α=94.2°, β=116.6°, γ=87.7°',
    imaSymbol: 'Ab',
    typeLocality: 'Finnbo, Falun, Dalarna, Sweden',
    earthchemSetting: 'Granitic pegmatites, albite-greenschist facies, spilites',
  },
  'min-anorthite': {
    danaClassification: '76.01.03.06 (Plagioclase Feldspar: Ca-endmember)',
    strunzClassification: '09.FA.35 (Tectosilicate: Feldspar)',
    rruffSpaceGroup: 'P-1 (2)',
    rruffCellParameters: 'a=8.177Å, b=12.877Å, c=14.169Å, α=93.1°, β=115.8°, γ=91.2°',
    imaSymbol: 'An',
    typeLocality: 'Monte Somma, Somma-Vesuvius Complex, Naples, Italy',
    earthchemSetting: 'Lunar highland anorthosites, calcic skarns, island-arc picrites',
  },
  'min-orthoclase': {
    danaClassification: '76.01.01.01 (Alkali Feldspar Group)',
    strunzClassification: '09.FA.30 (Tectosilicate: K-Feldspar)',
    rruffSpaceGroup: 'C2/m (12)',
    rruffCellParameters: 'a=8.625Å, b=12.996Å, c=7.193Å, β=116.0°',
    imaSymbol: 'Or',
    typeLocality: 'Baveno, Piedmont, Italy',
    earthchemSetting: 'Granites, syenites, gneisses, potassium-rich felsic magmas',
  },
  'min-pyrope': {
    danaClassification: '51.04.03a.01 (Garnet Group: Pyralspite series)',
    strunzClassification: '09.AD.25 (Nesosilicates: Garnet)',
    rruffSpaceGroup: 'Ia-3d (230)',
    rruffCellParameters: 'a=11.459Å, α=β=γ=90°',
    imaSymbol: 'Prp',
    typeLocality: 'Trebnitz, Bohemia, Czech Republic',
    earthchemSetting: 'Diamondiferous mantle peridotites, eclogites, high-pressure terranes',
  },
  'min-almandine': {
    danaClassification: '51.04.03a.02 (Garnet: Fe-endmember)',
    strunzClassification: '09.AD.25 (Nesosilicate: Garnet)',
    rruffSpaceGroup: 'Ia-3d (230)',
    rruffCellParameters: 'a=11.526Å, α=β=γ=90°',
    imaSymbol: 'Alm',
    typeLocality: 'Alabanda, Aydin Province, Turkey',
    earthchemSetting: 'Regional pelitic mica schists, gneisses, peraluminous granites',
  },
  'min-biotite': {
    danaClassification: '71.02.02b.02 (Mica Group: Dark micas)',
    strunzClassification: '09.EC.20 (Phyllosilicates: Mica sheets)',
    rruffSpaceGroup: 'C2/m (12) 1M polytype',
    rruffCellParameters: 'a=5.31Å, b=9.23Å, c=10.18Å, β=100.1°',
    imaSymbol: 'Bt',
    typeLocality: 'Monte Somma, Somma-Vesuvius Complex, Naples, Italy',
    earthchemSetting: 'Granitoids, calc-alkaline lavas, medium-to-high grade metamorphic rocks',
  },
  'min-muscovite': {
    danaClassification: '71.02.02a.01 (Mica Group: Dioctahedral)',
    strunzClassification: '09.EC.15 (Phyllosilicate: White Mica)',
    rruffSpaceGroup: 'C2/c (15) 2M1 polytype',
    rruffCellParameters: 'a=5.19Å, b=9.04Å, c=20.08Å, β=95.8°',
    imaSymbol: 'Ms',
    earthchemSetting: 'Peraluminous S-type granites, pegmatites, pelitic schists',
  },
  'min-magnetite': {
    danaClassification: '07.02.02.03 (Spinel Group: Ferrites)',
    strunzClassification: '04.BB.05 (Oxides: Metal:Oxygen = 3:4 Spinel)',
    rruffSpaceGroup: 'Fd-3m (227)',
    rruffCellParameters: 'a=8.396Å, α=β=γ=90°',
    imaSymbol: 'Mag',
    typeLocality: 'Magnesia, Thessaly, Greece',
    earthchemSetting: 'Layered intrusions, Kiruna-type iron ores, BIFs, accessory in all igneous rocks',
  },
  'min-hematite': {
    danaClassification: '04.03.01.02 (Corundum-Hematite Group)',
    strunzClassification: '04.CB.05 (Oxides: Metal:Oxygen = 2:3)',
    rruffSpaceGroup: 'R-3c (167)',
    rruffCellParameters: 'a=5.038Å, c=13.772Å, α=β=90°, γ=120°',
    imaSymbol: 'Hem',
    typeLocality: 'Elba Island, Tuscany, Italy',
    earthchemSetting: 'Precambrian Banded Iron Formations, hydrothermal veins, red bed sediment',
  },
  'min-calcite': {
    danaClassification: '14.01.01.01 (Calcite Group: Trigonal)',
    strunzClassification: '05.AB.05 (Carbonates without additional anions)',
    rruffSpaceGroup: 'R-3c (167)',
    rruffCellParameters: 'a=4.989Å, c=17.062Å, α=β=90°, γ=120°',
    imaSymbol: 'Cal',
    typeLocality: 'Freiberg, Saxony, Germany',
    earthchemSetting: 'Limestone, marble, carbonatites, hydrothermal veins, karst formations',
  },
  'min-apatite': {
    danaClassification: '41.08.01.01 (Apatite Group: Hexagonal)',
    strunzClassification: '08.BN.05 (Phosphates with additional anions)',
    rruffSpaceGroup: 'P6₃/m (176)',
    rruffCellParameters: 'a=9.375Å, c=6.887Å, α=β=90°, γ=120°',
    imaSymbol: 'Fap',
    typeLocality: 'Ehrenfriedersdorf, Saxony, Germany',
    earthchemSetting: 'Phosphorites, carbonatites, accessory mineral in all igneous rocks',
  },
};

const ROCK_DATABASE_REFS: Record<string, Partial<DatabaseReferences>> = {
  'rock-n-morb': {
    earthchemSetting: 'Divergent boundary (Mid-Ocean Ridge spreading center)',
    typeLocality: 'Costa Rica Rift, Panama Basin (DSDP/ODP Hole 504B)',
  },
  'rock-e-morb': {
    earthchemSetting: 'Plume-ridge interaction zone (Galápagos Spreading Center, Reykjanes)',
    typeLocality: 'Galapagos Rift / Mid-Atlantic Ridge 43°N',
  },
  'rock-oib-tholeiite': {
    earthchemSetting: 'Oceanic Intraplate Hotspot (Mantle plume shield stage)',
    typeLocality: 'Kīlauea Halemaʻumaʻu, Hawaii, USA',
  },
  'rock-oib-alkali-basalt': {
    earthchemSetting: 'Oceanic Intraplate Post-Shield / Rejuvenated stage',
    typeLocality: 'Canary Islands / Society Islands (Tahiti)',
  },
  'rock-cfb-continental-flood': {
    earthchemSetting: 'Continental Large Igneous Province (LIP breakup)',
    typeLocality: 'Deccan Traps, Maharashtra, India / Columbia River Basalts, USA',
  },
  'rock-komatiite': {
    earthchemSetting: 'Archean mantle plume / Greenstone belt (eruption at up to about 1600°C, high-degree melting)',
    typeLocality: 'Komati River valley, Barberton Greenstone Belt, South Africa',
  },
  'rock-calc-alk-andesite': {
    earthchemSetting: 'Continental active margin subduction arc (Andes, Cascades)',
    typeLocality: 'Andes Mountains, South America',
  },
  'rock-dacite': {
    earthchemSetting: 'Explosive continental/island arc subduction volcano',
    typeLocality: 'Mount Pinatubo, Philippines / Dacia (historic Roman province)',
  },
  'rock-rhyolite': {
    earthchemSetting: 'Supervolcano caldera collapse / Continental bimodal hotspot',
    typeLocality: 'Yellowstone Caldera, Wyoming / Lipari, Aeolian Islands, Italy',
  },
  'rock-granite-s-type': {
    earthchemSetting: 'Collisional orogen (Anatexis of pelitic metasedimentary crust)',
    typeLocality: 'Cooma Complex, Lachlan Fold Belt, New South Wales, Australia',
  },
  'rock-granite-i-type': {
    earthchemSetting: 'Continental arc batholith (Subduction-related meta-igneous melting)',
    typeLocality: 'El Capitan, Yosemite Valley, Sierra Nevada Batholith, California, USA',
  },
  'rock-phonolite': {
    earthchemSetting: 'Highly differentiated alkaline volcanic plug / Continental rift',
    typeLocality: 'Devils Tower, Wyoming, USA / Mount Erebus, Antarctica',
  },
  'rock-trachyte': {
    earthchemSetting: 'Post-collisional alkaline caldera / Continental rift volcano',
    typeLocality: 'Campi Flegrei, Naples, Italy / Puy de Dôme, Auvergne, France',
  },
  'rock-lherzolite': {
    earthchemSetting: 'Subcontinental lithospheric mantle (Upper mantle asthenosphere)',
    typeLocality: 'Ronda Peridotite Massif, Andalusia, Spain / Balmuccia, Ivrea Zone, Italy',
  },
  'rock-harzburgite': {
    earthchemSetting: 'Melt-depleted supra-subduction zone ophiolitic mantle section',
    typeLocality: 'Semail Ophiolite, Oman / Troodos Massif, Cyprus',
  },
  'rock-dunite': {
    earthchemSetting: 'Mantle melt-conduit channel / Layered cumulate ultramafic intrusion',
    typeLocality: 'Dun Mountain, Nelson, New Zealand',
  },
  'rock-eclogite': {
    earthchemSetting: 'Ultra-high-pressure (UHP) subduction channel deep crustal suture (P > 1.5 GPa)',
    typeLocality: 'Western Gneiss Region, Norway / Dora-Maira Massif, Western Alps',
  },
};

/** "Forsterite (Mg-Olivine)" -> "Forsterite", as the GEOROC library names it. */
const plainName = (name: string) => name.split(/ [(/]/)[0];

/** What is known about a reference, by its displayed name, with working links to each database. */
export function getDatabaseRefs(name: string): DatabaseReferences {
  const all = [...MINERALS_DATASET, ...ROCKS_DATASET];
  const plain = plainName(name);
  const id = (all.find((r) => r.name === name) ?? all.find((r) => plainName(r.name) === plain))?.id ?? '';
  const known = MINERAL_DATABASE_REFS[id] ?? ROCK_DATABASE_REFS[id];
  const mindatId = MINDAT_IDS[plain.toLowerCase().replace(/-/g, ' ')];
  const query = encodeURIComponent(plain);
  return {
    ...known,
    mindatId,
    mindatUrl: mindatId
      ? `https://www.mindat.org/min-${mindatId}.html`
      : `https://www.mindat.org/search.php?search=${query}`,
    // Webmineral answers an unknown name with its alphabetical list.
    webmineralUrl: `https://webmineral.com/data/${query}.shtml`,
    rruffUrl: `https://rruff.info/${query}`,
  };
}

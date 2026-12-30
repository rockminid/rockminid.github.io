/**
 * Deterministic geochemical classification engine.
 *
 * Everything in this module is a reproducible calculation. No AI is involved
 * in classification: the optional Gemini integration produces interpretation
 * text only, downstream of the numbers computed here.
 */

import {
  ClassificationReport,
  CIPWNorm,
  ElementComposition,
  InputMode,
  MatchScore,
  MineralReference,
  OxideComposition,
  RockReference,
  SampleStoichiometry,
  SampleType,
  DataQualityFlag,
} from '../types/geochem';
import { MINERALS_DATASET } from '../data/mineralsDataset';
import { ROCKS_DATASET } from '../data/rocksDataset';
import { getGeorocMinerals, getGeorocRocks } from '../data/georocReference';
import { elementsToOxides, oxidesToElements } from '../data/stoichiometry';
import { resolveIron, suggestedFe2O3FeORatio } from './iron';
import { calculateCIPWNorm, differentiationIndex, normativeAn, silicaSaturation } from './cipw';
import { classifyTAS, tasApplicability, irvineBaragarBoundary } from './tas';
import { refineTASName, highMgVolcanicName, SubRootResult } from './tasSubRoot';
import { structureSpecFor, structuralFormula, endMembers, StructuralFormula, StructureSpec } from './mineralStoichiometry';

export { resolveIron, suggestedFe2O3FeORatio } from './iron';
export { calculateCIPWNorm, normToPercent, CIPW_PHASE_ORDER, differentiationIndex, normativeAn } from './cipw';
export { classifyTAS, tasApplicability, irvineBaragarBoundary, TAS_VOLCANIC_FIELDS } from './tas';
export { refineTASName, peralkalineIndex, potassiumSeries, isSodic, highMgVolcanicName } from './tasSubRoot';
export { structureSpecFor, structuralFormula, endMembers, STRUCTURE_SPECS } from './mineralStoichiometry';

export const MAJOR_OXIDES = [
  'SiO2',
  'TiO2',
  'Al2O3',
  'Fe2O3',
  'FeO',
  'MnO',
  'MgO',
  'CaO',
  'Na2O',
  'K2O',
  'P2O5',
  'Cr2O3',
  'NiO',
  'LOI',
] as const;

/** Oxides excluded from a volatile-free basis. */
const VOLATILES = ['LOI', 'H2O', 'H2O+', 'H2O-', 'CO2', 'SO3', 'F', 'Cl', 'S'];

/** Iron fields that duplicate other iron fields and must not be summed twice. */
const IRON_TOTALS = ['FeOT', 'Fe2O3T', 'FeO_equiv'];

/**
 * Analytical total of a composition, counting iron exactly once.
 *
 * GEOROC rows routinely carry FeO, Fe2O3, FeOT and FeO_equiv simultaneously.
 * Naively summing every field inflates the total by roughly the iron content
 * and produced spurious "high total" warnings.
 */
export function analyticalTotal(oxides: OxideComposition): number {
  const iron = resolveIron(oxides);
  const hasLoi = typeof oxides.LOI === 'number' && Number.isFinite(oxides.LOI);
  let total = 0;

  for (const [key, v] of Object.entries(oxides)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
    if (key === 'FeO' || key === 'Fe2O3' || IRON_TOTALS.includes(key)) continue;
    // LOI already contains the water and CO2 driven off; count it once.
    if (hasLoi && (key === 'H2O' || key === 'H2O+' || key === 'H2O-' || key === 'CO2')) continue;
    total += v;
  }

  // Add iron once, in whichever form was actually measured.
  if (iron.basis === 'FeO+Fe2O3' || iron.basis === 'FeO' || iron.basis === 'Fe2O3') {
    total += iron.FeO + iron.Fe2O3;
  } else if (iron.basis === 'FeOT') {
    total += oxides.FeOT || 0;
  } else if (iron.basis === 'Fe2O3T') {
    // Fe2O3 reported alone is read as total iron (basis Fe2O3T) and lives in
    // the Fe2O3 field, so fall back to it; reading Fe2O3T alone dropped all
    // of its iron and flagged every such XRF analysis as a low total.
    total += oxides.Fe2O3T ?? oxides.Fe2O3 ?? 0;
  }

  return Number(total.toFixed(3));
}

/**
 * Analytical total without the components a microprobe does not measure:
 * water and CO2. SO3, S and the halogens are measured and stay in, so an
 * anhydrite (CaO + SO3, 100 wt%) is not confused with gypsum (79 wt%).
 */
const UNMEASURED = ['LOI', 'H2O', 'H2O+', 'H2O-', 'CO2'];
export function anhydrousTotal(oxides: OxideComposition): number {
  const solids: OxideComposition = {};
  for (const [k, v] of Object.entries(oxides)) if (!UNMEASURED.includes(k)) solids[k] = v;
  return analyticalTotal(solids);
}

/**
 * Half-width of the band within which an analysis's anhydrous total is taken
 * to agree with a mineral's. Microprobe totals of good analyses scatter by a
 * few wt%, and a partial analysis can miss more; 8 wt% tolerates both while
 * still separating calcite (56 wt% anhydrous) from periclase or lime (100).
 */
const TOTAL_BAND = 8;

/**
 * 0-1 agreement between the analysis's anhydrous total and the mineral's.
 * A carbonate, sulfate or hydrous mineral analysed without its CO2, SO3 or
 * H2O totals well below 100 wt%; once both sides are compared volatile-free
 * that low total is the only thing that separates magnesite from periclase,
 * calcite from lime and kaolinite from an anhydrous aluminosilicate.
 */
function totalAgreement(sampleTotal: number, mineralTotal: number): number {
  const excess = Math.abs(sampleTotal - mineralTotal) - TOTAL_BAND;
  return excess <= 0 ? 1 : Math.exp(-((excess / TOTAL_BAND) ** 2));
}

/** "Ilmenite" (GEOROC) and "Ilmenite (...)" (curated) are one mineral in two libraries. */
const plainName = (name: string) =>
  name.split(/[(/]/)[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/-/g, ' ').trim().toLowerCase();

/** The composition with its iron, however reported, as total FeO. */
function ironAsFeO(oxides: OxideComposition): OxideComposition {
  const { FeO: _2, Fe2O3: _3, FeOT: _t, Fe2O3T: _u, ...rest } = oxides;
  const { FeOT } = resolveIron(oxides);
  return FeOT > 0 ? { ...rest, FeOT } : rest;
}

type Ideal = { oxides: OxideComposition; total: number };
const anhydrousIdeal = new WeakMap<MineralReference, { measured: Ideal; totalIron: Ideal }>();

/**
 * The reference on the same volatile-free basis as the sample, cached. For a sample
 * without both FeO and Fe2O3 the reference's iron is recast as FeO too: a microprobe
 * magnetite (FeO 93) otherwise lay 62 wt% from its own reference (FeO 31, Fe2O3 69).
 * The reverse holds too: a GEOROC titanomagnetite, known by its total iron, is compared with
 * the total iron of a sample that gives both.
 */
function idealVolatileFree(mineral: MineralReference, totalIron: boolean): Ideal {
  let v = anhydrousIdeal.get(mineral);
  if (!v) {
    const on = (o: OxideComposition) => ({ oxides: normalizeOxides(o, true).normalized, total: anhydrousTotal(o) });
    v = { measured: on(mineral.idealOxides), totalIron: on(ironAsFeO(mineral.idealOxides)) };
    anhydrousIdeal.set(mineral, v);
  }
  return totalIron ? v.totalIron : v.measured;
}

/**
 * Normalizes oxides to 100 wt%, optionally on a volatile-free basis.
 *
 * Unlike the previous version this does not round each oxide to 2 dp before
 * summing, so the normalized composition totals exactly 100.
 */
export function normalizeOxides(
  oxides: OxideComposition,
  volatileFree: boolean = true
): { normalized: OxideComposition; rawTotal: number } {
  const rawTotal = analyticalTotal(oxides);
  const iron = resolveIron(oxides);
  const hasLoi = typeof oxides.LOI === 'number' && Number.isFinite(oxides.LOI);

  const cleaned: OxideComposition = {};
  let total = 0;

  for (const [key, val] of Object.entries(oxides)) {
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) continue;
    if (volatileFree && VOLATILES.includes(key)) continue;
    // LOI already contains the H2O and CO2 driven off; count it once.
    if (hasLoi && (key === 'H2O' || key === 'H2O+' || key === 'H2O-' || key === 'CO2')) continue;
    // Every iron field is skipped here and iron is added back exactly once
    // below. Skipping them outright would drop the iron entirely for
    // FeOT-only analyses (the GEOROC norm) and inflate every other oxide:
    // a 50.3 wt% SiO2 MORB normalized to 56 wt% and classified as basaltic
    // andesite.
    if (key === 'FeO' || key === 'Fe2O3' || IRON_TOTALS.includes(key)) continue;
    cleaned[key] = val;
    total += val;
  }

  // Add iron back once, in whichever form was measured.
  if (iron.basis === 'FeO+Fe2O3' || iron.basis === 'FeO' || iron.basis === 'Fe2O3') {
    // From the resolver, so a component found by difference is included.
    if (oxides.FeO !== undefined || iron.FeO > 0) {
      cleaned.FeO = iron.FeO;
      total += iron.FeO;
    }
    if (oxides.Fe2O3 !== undefined || iron.Fe2O3 > 0) {
      cleaned.Fe2O3 = iron.Fe2O3;
      total += iron.Fe2O3;
    }
  } else if (iron.basis === 'FeOT' || iron.basis === 'Fe2O3T') {
    cleaned.FeOT = iron.FeOT;
    total += iron.FeOT;
  }

  if (total <= 0) {
    return { normalized: { ...oxides }, rawTotal };
  }

  const factor = 100 / total;
  const normalized: OxideComposition = {};
  for (const [key, val] of Object.entries(cleaned)) {
    if (val !== undefined) normalized[key] = val * factor;
  }

  // Expose total iron on the normalized basis for downstream consumers,
  // without adding it to the sum.
  const normIron = resolveIron(normalized);
  if (normIron.basis !== 'none') normalized.FeOT = normIron.FeOT;

  return { normalized, rawTotal };
}

/**
 * Data quality assessment, reported as explicit flags rather than one string.
 */
export function assessDataQuality(
  oxides: OxideComposition,
  sampleType: SampleType = 'unknown'
): DataQualityFlag[] {
  const flags: DataQualityFlag[] = [];
  const total = analyticalTotal(oxides);
  const iron = resolveIron(oxides);

  if (total < 95) {
    flags.push({
      code: 'low-total',
      severity: total < 90 ? 'error' : 'warning',
      message: `Low analytical total (${total.toFixed(2)} wt%). Unmeasured volatiles, trace phases, or incomplete analysis.`,
    });
  } else if (total > 105) {
    flags.push({
      code: 'high-total',
      severity: total > 110 ? 'error' : 'warning',
      message: `High analytical total (${total.toFixed(2)} wt%). Check calibration or duplicate reporting.`,
    });
  }

  if (iron.ambiguous) {
    flags.push({
      code: 'iron-ambiguous',
      severity: 'warning',
      message:
        'Reported total iron disagrees with FeO + 0.8998 x Fe2O3 by more than 2%. Component values were used.',
    });
  }

  // A total-only iron basis means the norm WILL estimate a ferric/ferrous
  // split, because it cannot produce magnetite otherwise.
  //
  // This used to test `iron.isSplitEstimated`, which is only ever true when a
  // ratio was passed in — and `assessDataQuality` calls `resolveIron` without
  // one. The flag could therefore never fire, so the single most common
  // caveat in compiled data (the GEOROC norm is FeOT-only) was documented,
  // tested for, and silently never shown.
  // Iron split, missing iron and volatiles matter to the norm and to whole-rock
  // diagrams, none of which apply to one mineral: a calcite is not an altered rock.
  const isMineral = sampleType === 'mineral';

  if (!isMineral && ['FeOT', 'Fe2O3T', 'FeO'].includes(iron.basis)) {
    const ratio = suggestedFe2O3FeORatio(oxides.SiO2);
    flags.push({
      code: 'iron-split-estimated',
      severity: 'info',
      message:
        `${iron.basis === 'FeO' ? 'FeO was reported without Fe2O3, so it was read as total iron' : `Only total iron was reported (as ${iron.basis})`}. Fe2O3/FeO was estimated as ` +
        `${ratio.toFixed(2)} from the silica content (Middlemost 1989) so the norm can ` +
        `allocate magnetite. The oxidation state is assumed, not measured.`,
    });
  }

  if (!isMineral && iron.basis === 'none') {
    flags.push({
      code: 'iron-missing',
      severity: 'warning',
      message: 'No iron reported. Norm, Mg# and AFM projection will be unreliable.',
    });
  }

  const has = (o: string) => typeof oxides[o] === 'number' && Number.isFinite(oxides[o] as number);
  // A total-iron value (FeOT or Fe2O3T) describes the iron as fully as FeO
  // and Fe2O3 do for matching, so it fills both iron slots. Counting only the
  // FeO and Fe2O3 fields flagged every FeOT analysis as sparse.
  const totalIron = has('FeOT') || has('Fe2O3T');
  const measured = MAJOR_OXIDES.filter(
    (o) => has(o) || (totalIron && (o === 'FeO' || o === 'Fe2O3'))
  ).length;
  if (!isMineral && measured < 8) {
    flags.push({
      code: 'sparse-analysis',
      severity: 'warning',
      message: `Only ${measured} of ${MAJOR_OXIDES.length} major oxides reported. Matching uses fewer discriminating analytes.`,
    });
  }

  // Volatile content as a proxy for alteration. LOI already includes H2O+ and
  // CO2 when a laboratory reports it, so it is used on its own when present;
  // otherwise the separately determined volatiles are summed. Summing LOI
  // with them would count the same water twice.
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const loi = oxides.LOI;
  const separateVolatiles = num(oxides['H2O+']) + num(oxides.H2O) + num(oxides.CO2);
  const volatiles = typeof loi === 'number' && Number.isFinite(loi) ? loi : separateVolatiles;
  const volatileLabel =
    typeof loi === 'number' && Number.isFinite(loi) ? 'LOI' : 'Reported H2O and CO2';
  if (!isMineral && volatiles > 3) {
    flags.push({
      code: 'high-loi',
      severity: 'warning',
      message: `${volatileLabel} is ${volatiles.toFixed(2)} wt%. Alteration or hydration may have mobilized alkalis, affecting TAS and normative results.`,
    });
  }

  if (isMineral) {
    flags.push({
      code: 'sample-type-mineral',
      severity: 'info',
      message: 'Whole-rock diagrams (TAS, AFM, QAPF) and the CIPW norm are not defined for single mineral analyses.',
    });
  }

  return flags;
}


/**
 * Maps a weighted compositional distance to a bounded 0-100 similarity score.
 *
 * The previous curve (100 exp(-0.025 d^1.6)) was far too flat: every distance
 * below about 1.5 mapped to 100, so five different reference rocks all
 * reported "100%" and the ranking carried no information. `d0` is the
 * distance at which similarity falls to 1/e (about 37).
 *
 * Only an exact compositional match reaches 100; everything else is capped at
 * 99, so the display never implies certainty.
 */
function similarityFromDistance(distance: number, d0: number): number {
  if (!Number.isFinite(distance)) return 0;
  if (distance < 1e-6) return 100;
  const raw = 100 * Math.exp(-Math.pow(distance / d0, 1.3));
  return Math.max(0, Math.min(99, raw));
}

/**
 * Reference composition recalculated volatile-free, as every sample is. Without this a
 * limestone (CaO 51.5 + CO2 41.2) could not match itself, its CaO being 88 once volatile-free.
 */
const volatileFreeCache = new WeakMap<RockReference, OxideComposition>();
function volatileFreeReference(ref: RockReference): OxideComposition {
  let oxides = volatileFreeCache.get(ref);
  if (!oxides) volatileFreeCache.set(ref, (oxides = normalizeOxides(ref.meanOxides, true).normalized));
  return oxides;
}

/**
 * Similarity of a sample to a reference rock composition.
 *
 * This is a weighted Euclidean distance in oxide space, converted to a
 * bounded 0-100 similarity score. The score is NOT a probability and must
 * never be presented as one; it orders candidates, nothing more.
 */
function scoreRock(
  sample: OxideComposition,
  ref: RockReference,
  tasField: string,
  /** Also list deltas, contributions and criteria; only the candidates shown need them. */
  detail: boolean
): {
  distance: number;
  similarity: number;
  deltas: Record<string, number>;
  criteria: string[];
  analytesUsed: number;
  contributions: Array<{ oxide: string; delta: number; contribution: number }>;
} {
  const criteria: string[] = [];
  const deltas: Record<string, number> = {};
  const contributions: Array<{ oxide: string; delta: number; contribution: number }> = [];

  const weights: Record<string, number> = {
    SiO2: 3.5,
    Na2O: 3.0,
    K2O: 3.0,
    MgO: 2.5,
    CaO: 2.5,
    FeOT: 2.5,
    Al2O3: 2.0,
    TiO2: 1.5,
    P2O5: 1.0,
    Cr2O3: 1.0,
  };

  // An explicit 0 for iron is a measurement; only an absent field is missing.
  const sampleIron = resolveIron(sample);
  const sampleFeOT = sampleIron.basis !== 'none' ? sampleIron.FeOT : undefined;
  const refOxides = volatileFreeReference(ref);
  const refFeOT = resolveIron(refOxides).FeOT;

  let sumWeightedSq = 0;
  let totalWeight = 0;
  let analytesUsed = 0;

  // Iron is compared once, as total iron, whatever fields the reference
  // uses: keying it to an "FeOT" entry skipped iron entirely for curated
  // references that give FeO and Fe2O3 instead.
  const ironKeys = ['FeO', 'Fe2O3', 'FeOT', 'Fe2O3T'];
  const refEntries: Array<[string, number | undefined]> = Object.entries(refOxides).filter(
    ([oxide]) => !ironKeys.includes(oxide)
  );
  if (refFeOT > 0) refEntries.push(['FeOT', refFeOT]);
  // A major oxide the reference does not list counts against it. Skipping it matched a
  // barite with 0.1% CaO to a quartz arenite on its CaO alone.
  for (const [oxide, v] of Object.entries(sample)) {
    if (v !== undefined && v > 5 && !ironKeys.includes(oxide) && refOxides[oxide] === undefined) refEntries.push([oxide, 0]);
  }

  for (const [oxide, refValRaw] of refEntries) {
    if (VOLATILES.includes(oxide)) continue;

    const refVal = refValRaw || 0;
    const sampVal = oxide === 'FeOT' ? sampleFeOT : sample[oxide];

    // Missing analytes are skipped, not treated as zero.
    if (sampVal === undefined || !Number.isFinite(sampVal)) continue;
    analytesUsed++;

    const delta = sampVal - refVal;
    const w = weights[oxide] || 1.0;
    const contribution = w * delta * delta;
    sumWeightedSq += contribution;
    totalWeight += w;
    if (!detail) continue;
    deltas[oxide] = Number(delta.toFixed(2));
    contributions.push({ oxide, delta: Number(delta.toFixed(2)), contribution });

    const minVal = ref.minOxides?.[oxide];
    const maxVal = ref.maxOxides?.[oxide];
    if (minVal !== undefined && maxVal !== undefined && sampVal >= minVal && sampVal <= maxVal) {
      criteria.push(`${oxide} within reference range (${minVal}-${maxVal} wt%)`);
    }
  }

  const distance = totalWeight > 0 ? Math.sqrt(sumWeightedSq / totalWeight) : Infinity;
  let similarity = similarityFromDistance(distance, 3.0);

  if (ref.tasField && tasField.toLowerCase().includes(ref.tasField.toLowerCase())) {
    // A small agreement bonus, capped at 99 so it can never manufacture a
    // perfect score — but it must never LOWER one either. Written as a plain
    // `min(99, s + 3)` the cap bites above s = 96, so a near-perfect match
    // scoring 99.97 was pulled down to 99 by the very agreement that was
    // supposed to reward it, and a reference scored against its own
    // composition came out below 100. Taking the max keeps the bonus
    // one-directional.
    similarity = Math.max(similarity, Math.min(99, similarity + 3));
    criteria.push(`Consistent with TAS field "${tasField}"`);
  }

  contributions.sort((a, b) => b.contribution - a.contribution);

  return {
    distance: Number(distance.toFixed(3)),
    similarity: Math.round(similarity),
    deltas,
    criteria,
    analytesUsed,
    contributions: contributions.slice(0, 8),
  };
}

/**
 * Similarity of a sample to a mineral reference.
 *
 * Combines two independent lines of evidence:
 *
 *  1. Compositional distance in oxide space, as before.
 *  2. STRUCTURAL FIT — the analysis is recast as cations per formula unit on
 *     the candidate's oxygen basis, and judged on whether the cation total
 *     and tetrahedral occupancy come out right.
 *
 * (2) is what a petrologist actually uses, and it is the discriminating one.
 * A forsteritic and a fayalitic olivine are far apart in oxide space yet both
 * give 3.00 cations on 4 oxygens; a pyroxene of similar SiO2 gives 4.00 on 6
 * oxygens and is excluded. Oxide distance alone cannot see that difference,
 * which is why it ranked hornblende and omphacite as the best "mineral"
 * matches for a whole-rock basalt.
 */
function scoreMineral(
  measured: OxideComposition,
  /** The same analysis with its iron as total FeO. */
  asTotalIron: OxideComposition,
  mineral: MineralReference,
  sampleAnhydrousTotal: number,
  /** Formulae of this sample already worked out, by structure: many references share one. */
  formulae: Map<StructureSpec, StructuralFormula>,
  detail: boolean
): {
  distance: number;
  similarity: number;
  deltas: Record<string, number>;
  criteria: string[];
  analytesUsed: number;
  contributions: Array<{ oxide: string; delta: number; contribution: number }>;
  structural?: ReturnType<typeof structuralFormula>;
  structuralFit?: number;
  totalGap: number;
} {
  const criteria: string[] = [];
  const deltas: Record<string, number> = {};
  const contributions: Array<{ oxide: string; delta: number; contribution: number }> = [];

  let sumWeightedSq = 0;
  let totalWeight = 0;
  let analytesUsed = 0;

  // Compare like with like: the sample has been made volatile-free, so the
  // reference is too. A calcite reference of CaO 56 + CO2 44 against a
  // measured calcite (CaO 100 once volatile-free) otherwise never matched.
  const totalIron = !(measured.FeO && measured.Fe2O3) || IRON_TOTALS.some((k) => mineral.idealOxides[k]);
  const sample = totalIron ? asTotalIron : measured;
  const ideal = idealVolatileFree(mineral, totalIron);
  const totalFactor = totalAgreement(sampleAnhydrousTotal, ideal.total);
  for (const [oxide, idealVal] of Object.entries(ideal.oxides)) {
    const sampVal = sample[oxide];
    if (sampVal === undefined || !Number.isFinite(sampVal)) continue;
    analytesUsed++;

    const delta = sampVal - (idealVal || 0);
    const w = (idealVal || 0) > 10 ? 3.0 : 1.5;
    const contribution = w * delta * delta;
    sumWeightedSq += contribution;
    totalWeight += w;
    if (!detail) continue;
    deltas[oxide] = Number(delta.toFixed(2));
    contributions.push({ oxide, delta: Number(delta.toFixed(2)), contribution });

    const rangeMin = mineral.typicalRange?.min?.[oxide];
    const rangeMax = mineral.typicalRange?.max?.[oxide];
    if (rangeMin !== undefined && rangeMax !== undefined && sampVal >= rangeMin && sampVal <= rangeMax) {
      criteria.push(`${oxide} within observed solid-solution range (${rangeMin}-${rangeMax} wt%)`);
    }
  }

  // Penalize oxides present in the sample but absent from the ideal formula.
  for (const [oxide, val] of Object.entries(sample)) {
    if (!val || val <= 3.0) continue;
    if (oxide in ideal.oxides) continue;
    // Iron counts once: as the total, or as the two measured oxides.
    if (VOLATILES.includes(oxide) || (totalIron ? oxide === 'FeO' || oxide === 'Fe2O3' : IRON_TOTALS.includes(oxide))) continue;
    const w = 2.0;
    const contribution = w * val * val;
    sumWeightedSq += contribution;
    totalWeight += w;
    contributions.push({ oxide, delta: val, contribution });
  }

  const distance = totalWeight > 0 ? Math.sqrt(sumWeightedSq / totalWeight) : Infinity;

  // --- Structural test ---------------------------------------------------
  const spec = structureSpecFor(mineral.name, mineral.group);
  let structural: ReturnType<typeof structuralFormula> | undefined;
  let structuralFit: number | undefined;

  // Structure is weighted far above composition, because that is the way
  // round these two pieces of evidence actually work for minerals. Solid
  // solution moves oxide weights a long way (Fo90 against an Fo80 reference
  // is 4.95 units of distance) while leaving the structure untouched, so a
  // composition-led score buries correct identifications. Structure, by
  // contrast, excludes wrong candidates cleanly.
  const compositional = similarityFromDistance(distance, 6.0) / 100;
  let similarity: number;

  if (spec) {
    structural = formulae.get(spec);
    if (!structural) formulae.set(spec, (structural = structuralFormula(measured, spec)));
    structuralFit = structural.fit;
    similarity = 100 * Math.pow(structuralFit, 0.7) * Math.pow(Math.max(compositional, 1e-6), 0.3);

    if (!detail) {
      // Nothing to explain for a candidate that is not shown.
    } else if (structuralFit > 0.6) {
      criteria.push(
        `Normalizes to ${structural.cationSum.toFixed(2)} cations on ${spec.oxygenBasis} oxygens ` +
          `(ideal ${spec.idealCations}), so the structural formula fits.`
      );
      const em = endMembers(mineral.name, structural);
      if (em) criteria.push(`${em.label}: ${em.value}`);
    } else if (structuralFit < 0.2) {
      criteria.push(
        `Does NOT normalize to this structure: ${structural.cationSum.toFixed(2)} cations on ` +
          `${spec.oxygenBasis} oxygens against an ideal of ${spec.idealCations}.`
      );
    }
  } else {
    // No structural expectation on file; fall back to composition alone and
    // discount it, since the identification rests on weaker evidence.
    similarity = 100 * compositional * 0.8;
  }

  similarity *= totalFactor;
  if (totalFactor < 0.5) {
    criteria.push(
      `Analytical total without volatiles (${sampleAnhydrousTotal.toFixed(1)} wt%) is far from this mineral's ` +
        `(${ideal.total.toFixed(1)} wt%).`
    );
  }

  contributions.sort((a, b) => b.contribution - a.contribution);

  return {
    distance: Number(distance.toFixed(3)),
    similarity: Math.max(0, Math.min(99, similarity)),
    deltas,
    criteria,
    analytesUsed,
    contributions: contributions.slice(0, 8),
    structural,
    structuralFit,
    totalGap: Math.abs(sampleAnhydrousTotal - ideal.total),
  };
}

export interface IdentifyOptions {
  sampleType?: SampleType;
  /** 'volcanic' or 'plutonic' TAS nomenclature. */
  regime?: 'volcanic' | 'plutonic';
  /** Override the Fe2O3/FeO ratio used for the norm. */
  fe2o3FeoRatio?: number;
  /**
   * What the user knows from the field or thin section. Bulk chemistry cannot
   * separate a basalt from a gabbro or an amphibolite; this can. Candidates
   * of the stated kind are ranked first, the rest follow in score order.
   */
  rockContext?: RockContext;
}

export type RockContext = 'volcanic' | 'plutonic' | 'metamorphic' | 'sedimentary';

const CONTEXT_CLASSES: Record<RockContext, string[]> = {
  volcanic: ['Igneous Volcanic'],
  plutonic: ['Igneous Plutonic', 'Ultramafic / Mantle'],
  metamorphic: ['Metamorphic'],
  sedimentary: ['Sedimentary'],
};

/** Broad kind of a rock reference, for spotting isochemical equivalents. */
function rockKind(category: string | undefined): RockContext | undefined {
  for (const [kind, classes] of Object.entries(CONTEXT_CLASSES)) {
    if (classes.includes(category ?? '')) return kind as RockContext;
  }
  return undefined;
}

/**
 * Score window within which a rock of another kind counts as chemically
 * indistinguishable from the leader. Ten points is roughly a 1 wt% change in
 * the weighted RMS distance near the top of the scale (d0 = 3 wt%), well
 * inside the natural spread of any one rock type.
 */
const ISOCHEMICAL_WINDOW = 10;

/** Below this similarity (0-100) the nearest library entry is not offered as a name. */
export const CLOSE_MATCH_MIN = 10;
export const NO_CLOSE_MATCH = 'No close match';

/** TAS field reported for a mineral, peridotite or cumulate. */
export const TAS_NOT_APPLICABLE = 'Not applicable';

/**
 * Main identification entry point. Ranks rock and mineral candidates and
 * computes TAS, CIPW norm, stoichiometry and data quality flags.
 */
export function identifyGeochemicalSample(
  input: OxideComposition,
  sampleName: string = 'Sample',
  inputMode: InputMode = 'oxide',
  options: IdentifyOptions = {}
): ClassificationReport {
  const stated = options.sampleType ?? 'unknown';
  // A sample with a rock context is a rock, whatever mineral formula it may fit.
  const sampleType = stated === 'unknown' && options.rockContext ? 'whole_rock' : stated;
  const { normalized, rawTotal } = normalizeOxides(input, true);
  const inputAnhydrousTotal = anhydrousTotal(input.FeO && input.Fe2O3 ? input : ironAsFeO(input));
  const elements = oxidesToElements(normalized);

  const sio2 = normalized.SiO2 || 0;
  const mgo = normalized.MgO || 0;
  const na2o = normalized.Na2O || 0;
  const k2o = normalized.K2O || 0;
  const iron = resolveIron(normalized);
  const feot = iron.FeOT;
  const totalAlkalis = na2o + k2o;

  const tas = classifyTAS(sio2, totalAlkalis, { regime: options.regime });
  const isUltramafic = sio2 < 45 && (mgo > 18 || mgo + feot > 32);

  let alkaliAffinity: ClassificationReport['alkaliAffinity'] = 'Unclassified';
  if (tas.isAlkaline) {
    alkaliAffinity = k2o > na2o ? 'High-K' : 'Alkaline';
  } else {
    alkaliAffinity = 'Subalkaline';
  }

  let cipwNorm = calculateCIPWNorm(normalized, {
    fe2o3FeoRatio: options.fe2o3FeoRatio,
  });

  // Refine the TAS root name into the sub-root name the IUGS defines for
  // that field (Le Maitre 2002, sections 2.12.2 and Le Bas et al. 1986,
  // Table 1): alkali vs subalkali basalt, basanite vs tephrite, hawaiite vs
  // potassic trachybasalt, trachyte vs trachydacite, peralkaline varieties,
  // and the low-K / medium-K / high-K series.
  const subRoot: SubRootResult | undefined = tas.code
    ? refineTASName(tas.code, tas.field, normalized, cipwNorm)
    : undefined;

  // Curated references plus, once loaded, the GEOROC-derived library.
  const rockLibrary = [...ROCKS_DATASET, ...getGeorocRocks()];
  const mineralLibrary = [...MINERALS_DATASET, ...getGeorocMinerals()];

  const defaultTasField = classifyTAS(sio2, totalAlkalis).field;
  const rockScores: MatchScore[] = rockLibrary.map((ref) => {
    const s = scoreRock(normalized, ref, defaultTasField, false);
    return {
      reference: ref,
      type: 'rock' as const,
      similarity: Math.round(s.similarity),
      confidence: Math.round(s.similarity),
      distance: s.distance,
      analytesUsed: s.analytesUsed,
      contributions: s.contributions,
      deltaOxides: s.deltas,
      matchedCriteria: s.criteria,
      notes: `${ref.category} - ${ref.description}`,
    };
  }).sort((a, b) => b.similarity - a.similarity);

  if (options.rockContext) {
    // Stable partition: candidates of the stated kind first, each group
    // still in score order.
    const wanted = CONTEXT_CLASSES[options.rockContext];
    const inContext = (m: MatchScore) => wanted.includes((m.reference as any).category);
    const head = rockScores.filter(inContext);
    const tail = rockScores.filter((m) => !inContext(m));
    rockScores.splice(0, rockScores.length, ...head, ...tail);
  }

  // Two names rest on evidence major elements do not give. An arkose is weathered granite and
  // scores like one (21 of 166 held-out rhyolites and granites came out as arkose); an adakite
  // is a dacite or andesite with high Sr/Y. Within the window the plain igneous name leads.
  const needsMoreEvidence = /sandstone|adakite/i;
  if (!options.rockContext && needsMoreEvidence.test((rockScores[0]?.reference as RockReference | undefined)?.name ?? '')) {
    const i = rockScores.findIndex(
      (m) => /^Igneous/.test((m.reference as RockReference).category) && !needsMoreEvidence.test(m.reference.name)
    );
    if (i > 0 && rockScores[i].similarity >= rockScores[0].similarity - ISOCHEMICAL_WINDOW) {
      rockScores.unshift(...rockScores.splice(i, 1));
    }
  }

  // Komatiite, picrite and boninite are defined by MgO, alkalis and TiO2 (Le Maitre 2002), so
  // among those names the definition decides, not a point or two of similarity.
  const highMgName = highMgVolcanicName(normalized);
  const highMgLava = /komatiite|picrite|oceanite|boninite/i;
  const leadRock = rockScores[0]?.reference.name ?? '';
  if (highMgName && highMgLava.test(leadRock)) {
    const agrees = highMgName === 'Komatiite' ? /komatiite/i : highMgName === 'Boninite' ? /boninite/i : /picrite|oceanite/i;
    const i = rockScores.findIndex((m) => agrees.test(m.reference.name));
    if (i > 0 && rockScores[i].similarity >= Math.max(CLOSE_MATCH_MIN, rockScores[0].similarity - ISOCHEMICAL_WINDOW)) {
      rockScores.unshift(...rockScores.splice(i, 1));
    }
  }

  // Without a context, name the best candidate of each OTHER kind that the
  // chemistry cannot tell apart from the leader (e.g. gabbro for a basalt).
  const isochemicalAlternatives: string[] = [];
  if (!options.rockContext && rockScores[0]) {
    const leadKind = rockKind((rockScores[0].reference as any).category);
    const seen = new Set<string>(leadKind ? [leadKind] : []);
    for (const m of rockScores.slice(1, 15)) {
      if (m.similarity < rockScores[0].similarity - ISOCHEMICAL_WINDOW) break;
      const kind = rockKind((m.reference as any).category);
      if (kind && !seen.has(kind)) {
        seen.add(kind);
        isochemicalAlternatives.push(m.reference.name);
      }
    }
  }

  const formulae = new Map<StructureSpec, StructuralFormula>();
  const asTotalIron = normalizeOxides(ironAsFeO(input), true).normalized;
  let mineralScores = mineralLibrary.map((ref) => {
    const s = scoreMineral(normalized, asTotalIron, ref, inputAnhydrousTotal, formulae, false);
    return {
      reference: ref,
      type: 'mineral' as const,
      similarity: Math.round(s.similarity),
      confidence: Math.round(s.similarity),
      distance: s.distance,
      analytesUsed: s.analytesUsed,
      contributions: s.contributions,
      structuralFormula: s.structural,
      structuralFit: s.structuralFit,
      totalGap: s.totalGap,
      deltaOxides: s.deltas,
      matchedCriteria: s.criteria,
      notes: `${ref.formula} (${ref.group})`,
    };
    // Equal scores are settled by composition, then by the analytical total, which is all
    // that separates hematite (90 wt% as FeO) from magnetite (93).
  }).sort((a, b) => b.similarity - a.similarity || a.distance - b.distance || a.totalGap - b.totalGap);

  // GEOROC also has populations labelled only "Pyroxene" or "Feldspar". When a species of
  // the same group scores about as well, the bare label adds nothing and is left out.
  const umbrella = /^(pyroxene|feldspar|mica|carbonate|feldspathoid)$/i;
  const lead = mineralScores[0];
  if (lead && umbrella.test(lead.reference.name)) {
    const species = mineralScores.filter((m) => !umbrella.test(m.reference.name));
    const next = species.find((m) => m.reference.group === lead.reference.group);
    if (next && next.similarity >= lead.similarity - 5) mineralScores = species;
  }

  // The explanations are written for the candidates that are shown, five of each.
  const explain = (m: MatchScore, s: ReturnType<typeof scoreRock>) =>
    Object.assign(m, { contributions: s.contributions, deltaOxides: s.deltas, matchedCriteria: s.criteria });
  for (const m of rockScores.slice(0, 5)) explain(m, scoreRock(normalized, m.reference as RockReference, defaultTasField, true));
  for (const m of mineralScores.slice(0, 5)) {
    explain(m, scoreMineral(normalized, asTotalIron, m.reference as MineralReference, inputAnhydrousTotal, formulae, true));
  }

  const topRock = rockScores[0];
  const topMineral = mineralScores[0];

  // Whether the analysis is a whole rock or a single mineral grain.
  //
  // When the user has declared it, that decides. Otherwise the STRUCTURAL
  // test decides, which is what it is good for: a single mineral normalizes
  // cleanly to its formula, a whole rock does not normalize to any mineral
  // formula at all. Compositional similarity cannot make this call — a pure
  // olivine analysis is compositionally almost identical to a dunite.
  const topMineralFit = topMineral?.structuralFit ?? 0;
  // Silicates and oxides hold next to no phosphorus; a basalt has 0.1-0.5 wt% P2O5, in its
  // apatite. A rock must be a real alternative, though: quartz with 0.2% P2O5 is still quartz.
  // On held-out GEOROC data this took rocks read as minerals from 63 to 21 per 1000.
  // From 1% the phosphorus is decisive by itself.
  const rockPhosphorus =
    (normalized.P2O5 ?? 0) >= 0.1 &&
    ((normalized.P2O5 ?? 0) >= 1 || (topRock?.similarity ?? 0) >= 0.5 * (topMineral?.similarity ?? 0)) &&
    !(topMineral?.reference as MineralReference | undefined)?.idealOxides.P2O5;
  // A rock below 70% SiO2 has mafic minerals: of 5,317 GEOROC rocks one, itself a feldspar,
  // had under 1.5% Fe + Mg + Ti + Mn oxides. Without them a feldspar or feldspathoid is just
  // that, even when its cation total is off.
  const feldspathic =
    (topMineral?.reference as MineralReference | undefined)?.group === 'Tectosilicate' &&
    sio2 < 70 &&
    feot + mgo + (normalized.TiO2 ?? 0) + (normalized.MnO ?? 0) < 1 &&
    topMineralFit >= 0.2;
  const rockSimilarity = topRock?.similarity ?? 0;
  let inferredType: SampleType = sampleType;
  let bestOverall: MatchScore = topRock;

  if (sampleType === 'mineral') {
    bestOverall = topMineral;
  } else if (sampleType === 'whole_rock' || sampleType === 'glass' || sampleType === 'melt_inclusion') {
    bestOverall = topRock;
  } else if (
    topMineral && !rockPhosphorus &&
    (feldspathic || (topMineralFit >= 0.75 && topMineral.similarity >= rockSimilarity))
  ) {
    // Normalizes cleanly to a mineral formula and scores at least as well as
    // the best rock, so treat it as a mineral grain. This used to allow the
    // mineral to trail the rock by 12 points; on held-out GEOROC data that
    // called 19% of whole rocks minerals (mostly basalts as omphacite or
    // mica) for a gain of under 1% in minerals recognized.
    bestOverall = topMineral;
    inferredType = 'mineral';
  } else if (topMineral && topMineral.similarity >= 40 && topMineral.similarity >= 2 * rockSimilarity && rockSimilarity < 30) {
    // No rock in the library is anywhere near, but a mineral is. This covers minerals
    // without a formula test (pyrite, barite, gypsum) or with a looser fit (epidote,
    // staurolite), which used to be reported as a basalt of similarity 0.
    bestOverall = topMineral;
    inferredType = 'mineral';
  }

  // Score separation: how clearly the leader is ahead of the next different name.
  const pool = bestOverall?.type === 'mineral' ? mineralScores : rockScores;
  const runnerUp = pool.find((m) => plainName(m.reference.name) !== plainName(pool[0].reference.name));
  const separation = runnerUp ? Math.max(0, Number((pool[0].similarity - runnerUp.similarity).toFixed(1))) : undefined;

  const qualityFlags = assessDataQuality(input, inferredType);

  // A silica deficit that survives the whole desilication sequence means the
  // norm could not accommodate the composition: the phases it reports are
  // short of silica and the allocation is incomplete. The residual was always
  // reported as a number (silicaBalance); it is now also raised as a flag so
  // it cannot go unnoticed. Units: moles SiO2 per 100 g, shown as wt% SiO2.
  const deficitWt = ((cipwNorm.silicaBalance as number) || 0) * 60.084;
  if (inferredType !== 'mineral' && deficitWt > 0.05) {
    qualityFlags.push({
      code: 'silica-deficit',
      severity: deficitWt > 1 ? 'error' : 'warning',
      message: `The CIPW norm is short of ${deficitWt.toFixed(2)} wt% SiO2 even after full desilication, so the normative assemblage is incomplete. Check SiO2 and the alkalis for transcription errors, or whether the sample is a carbonatite or other non-silicate rock for which the norm is not designed.`,
    });
  }
  // TAS and the high-Mg names are for volcanic rocks. A peridotite, pyroxenite or
  // serpentinite would otherwise be called a picrite or a foidite.
  const bestRock = topRock?.reference as RockReference | undefined;
  const volcanic =
    options.rockContext === 'volcanic' ||
    (!options.rockContext && bestRock?.category === 'Igneous Volcanic');
  const isMantleOrCumulate = inferredType !== 'mineral' && !volcanic && options.rockContext !== 'sedimentary' && mgo > 18 && sio2 >= 30; // below 30% SiO2: dolostone, carbonatite
  const tasApplies = inferredType !== 'mineral' && !isMantleOrCumulate && options.rockContext !== 'sedimentary';
  const applicability = tasApplicability({
    sampleType: inferredType,
    loi: input.LOI,
    analyticalTotal: rawTotal,
  });
  if (tasApplies && !options.rockContext && bestRock?.category === 'Sedimentary') {
    applicability.warnings.push('The closest match is a sedimentary rock. TAS and IUGS names are for igneous rocks, so use the name only if the sample is igneous.');
  }

  // FeO alone is total iron in a rock, but the iron of a mineral as analysed: no magnetite in a fayalite.
  if (inferredType === 'mineral' && iron.basis === 'FeO' && options.fe2o3FeoRatio === undefined) {
    cipwNorm = calculateCIPWNorm(normalized, { fe2o3FeoRatio: 0 });
  }
  const stoichiometry = calculateStoichiometry(normalized, isUltramafic ? 4 : 6, inferredType, cipwNorm);

  const legacyWarning = qualityFlags.find(
    (f) => f.code === 'low-total' || f.code === 'high-total'
  )?.message;

  return {
    sampleName,
    sampleType: inferredType,
    sampleTypeWasInferred: inferredType !== sampleType,
    inputMode,
    rawTotal,
    normalizedOxides: normalized,
    normalizedElements: elements,
    isVolatileFree: true,
    tasField: tasApplies ? tas.field : TAS_NOT_APPLICABLE,
    tasSubRootName: tasApplies ? (volcanic && highMgName) || subRoot?.name : undefined,
    tasSubRoot: tasApplies ? subRoot : undefined,
    isMantleOrCumulate,
    tasCode: tasApplies ? tas.code : undefined,
    tasOutOfRange: tas.outOfRange,
    tasWarnings: isMantleOrCumulate
      ? [
          'More than 18 wt% MgO and no volcanic match: TAS does not apply to peridotites, pyroxenites and other cumulates.' +
            // Above about 36 wt% MgO nothing erupts as a liquid, so the lava name would mislead.
            (!options.rockContext && highMgName && mgo < 36 ? ` If this sample is a lava, its IUGS name is ${highMgName.toLowerCase()}: state that it is volcanic.` : ''),
          ...applicability.warnings,
        ]
      : applicability.warnings,
    alkaliAffinity,
    isUltramafic,
    ironBasis: iron.basis,
    topRocks: rockScores.slice(0, 5),
    rockContext: options.rockContext,
    isochemicalAlternatives,
    topMinerals: mineralScores.slice(0, 5),
    bestOverall,
    scoreSeparation: separation,
    runnerUp,
    cipwNorm,
    differentiationIndex: differentiationIndex(cipwNorm),
    normativeAn: normativeAn(cipwNorm),
    stoichiometry,
    qualityFlags,
    referenceLibrarySize: { rocks: rockLibrary.length, minerals: mineralLibrary.length },
    dataQualityWarning: legacyWarning,
  };
}

/**
 * Petrogenetic indices and, for mineral analyses, structural formula.
 *
 * Atoms-per-formula-unit is only meaningful for a single mineral analysis.
 * For whole rocks it is computed but marked as not applicable, so the UI can
 * suppress it rather than presenting a meaningless formula.
 */
export function calculateStoichiometry(
  oxides: OxideComposition,
  targetOxygenBasis: number = 6,
  sampleType: SampleType = 'unknown',
  /** The norm already computed for this sample, so silica saturation uses
   *  the same Fe2O3/FeO choice instead of a second, default-ratio norm. */
  precomputedNorm?: ReturnType<typeof calculateCIPWNorm>
): SampleStoichiometry {
  const factors: Record<string, { mw: number; cat: number; oxy: number; el: string }> = {
    SiO2: { mw: 60.084, cat: 1, oxy: 2, el: 'Si' },
    TiO2: { mw: 79.866, cat: 1, oxy: 2, el: 'Ti' },
    Al2O3: { mw: 101.961, cat: 2, oxy: 3, el: 'Al' },
    Fe2O3: { mw: 159.688, cat: 2, oxy: 3, el: 'Fe3+' },
    FeO: { mw: 71.844, cat: 1, oxy: 1, el: 'Fe2+' },
    MnO: { mw: 70.937, cat: 1, oxy: 1, el: 'Mn' },
    MgO: { mw: 40.304, cat: 1, oxy: 1, el: 'Mg' },
    CaO: { mw: 56.077, cat: 1, oxy: 1, el: 'Ca' },
    Na2O: { mw: 61.979, cat: 2, oxy: 1, el: 'Na' },
    K2O: { mw: 94.196, cat: 2, oxy: 1, el: 'K' },
    P2O5: { mw: 141.945, cat: 2, oxy: 5, el: 'P' },
    Cr2O3: { mw: 151.99, cat: 2, oxy: 3, el: 'Cr' },
    NiO: { mw: 74.693, cat: 1, oxy: 1, el: 'Ni' },
  };

  let totalOxygenMoles = 0;
  const cationMoles: Record<string, number> = {};

  for (const [ox, wt] of Object.entries(oxides)) {
    if (wt === undefined || !Number.isFinite(wt) || wt <= 0) continue;
    if (IRON_TOTALS.includes(ox)) continue; // counted via FeO/Fe2O3
    const factor = factors[ox];
    if (!factor) continue;
    const moles = wt / factor.mw;
    totalOxygenMoles += moles * factor.oxy;
    cationMoles[factor.el] = (cationMoles[factor.el] || 0) + moles * factor.cat;
  }

  // If only total iron was reported, carry it as Fe2+ for the formula.
  if (!cationMoles['Fe2+'] && !cationMoles['Fe3+']) {
    const iron = resolveIron(oxides);
    if (iron.FeOT > 0) {
      const moles = iron.FeOT / 71.844;
      totalOxygenMoles += moles;
      cationMoles['Fe2+'] = moles;
    }
  }

  const scale = totalOxygenMoles > 0 ? targetOxygenBasis / totalOxygenMoles : 1;
  const cations: Record<string, number> = {};
  let totalCations = 0;
  for (const [el, m] of Object.entries(cationMoles)) {
    const apfu = Math.round(m * scale * 1000) / 1000;
    cations[el] = apfu;
    totalCations += apfu;
  }

  // --- Petrogenetic indices (molar, on oxide basis) ----------------------
  const iron = resolveIron(oxides);
  const mgoMol = (oxides.MgO || 0) / 40.304;
  const feoMol = iron.FeOT / 71.844;
  const mgNumber = mgoMol + feoMol > 0 ? (mgoMol / (mgoMol + feoMol)) * 100 : undefined;

  // ASI (Shand's index, A/CNK) = molar Al2O3 / (CaO - 10/3 x P2O5 + Na2O + K2O)
  // The apatite correction removes Ca locked in Ca5(PO4)3: 1.67 Ca per P atom,
  // which is 3.33 CaO per P2O5, as in the norm. The previous
  // implementation used cation ratios without doubling Ca, systematically
  // under-reporting ASI for calcic rocks.
  const alOx = (oxides.Al2O3 || 0) / 101.961;
  const caOx = (oxides.CaO || 0) / 56.077;
  const naOx = (oxides.Na2O || 0) / 61.979;
  const kOx = (oxides.K2O || 0) / 94.196;
  const pOx = (oxides.P2O5 || 0) / 141.945;

  const caCorrected = Math.max(0, caOx - (10 / 3) * pOx);
  const cnk = caCorrected + naOx + kOx;
  const nk = naOx + kOx;

  const asi = cnk > 0 ? alOx / cnk : undefined;
  const ank = nk > 0 ? alOx / nk : undefined;

  const feTotWt = iron.FeOT;
  const mgWt = oxides.MgO || 0;
  const feIndex = feTotWt + mgWt > 0 ? feTotWt / (feTotWt + mgWt) : undefined;
  const totalAlkalis = (oxides.Na2O || 0) + (oxides.K2O || 0);

  // Silica saturation from the norm (computed once).
  const norm = precomputedNorm ?? calculateCIPWNorm(oxides);

  let alumina: SampleStoichiometry['aluminaSaturation'];
  if (asi !== undefined) {
    if (asi > 1.0 && (norm.C || 0) > 0) alumina = 'Peraluminous';
    else if (nk > 0 && alOx < nk) alumina = 'Peralkaline';
    else alumina = 'Metaluminous';
  }

  return {
    oxygenBasis: targetOxygenBasis,
    cations,
    totalCations: Math.round(totalCations * 1000) / 1000,
    apfuApplicable: sampleType === 'mineral',
    mgNumber: mgNumber !== undefined ? Math.round(mgNumber * 10) / 10 : undefined,
    asi: asi !== undefined ? Math.round(asi * 100) / 100 : undefined,
    ank: ank !== undefined ? Math.round(ank * 100) / 100 : undefined,
    feIndex: feIndex !== undefined ? Math.round(feIndex * 1000) / 1000 : undefined,
    totalAlkalis: Math.round(totalAlkalis * 100) / 100,
    silicaSaturation: silicaSaturation(norm),
    aluminaSaturation: alumina,
  };
}

/** Re-exported for call sites that still import it from here. */
export { elementsToOxides, oxidesToElements };
export type { CIPWNorm, ElementComposition, OxideComposition };

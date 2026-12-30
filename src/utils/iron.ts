/**
 * Canonical iron handling for the whole application.
 *
 * Every module that needs iron MUST go through `resolveIron`. Previously the
 * engine, the AFM projection and the batch processor each had their own
 * conversion, which disagreed with one another and silently double-counted
 * FeOT against component FeO/Fe2O3 in GEOROC rows.
 *
 * Conventions:
 *   FeO*  (total iron expressed as FeO) = FeO + 0.8998 x Fe2O3
 *   Fe2O3 = FeO x 1.1113
 */

import { OxideComposition } from '../types/geochem';

/** Fe2O3 -> FeO mass conversion factor (2 x 71.844 / 159.688). */
export const FE2O3_TO_FEO = 0.8998;

/** FeO -> Fe2O3 mass conversion factor. */
export const FEO_TO_FE2O3 = 1 / FE2O3_TO_FEO;

export type IronBasis =
  | 'FeO+Fe2O3'
  | 'FeOT'
  | 'Fe2O3T'
  | 'FeO'
  | 'Fe2O3'
  | 'none';

export interface ResolvedIron {
  /** Total iron as FeO (FeO*). Always defined. */
  FeOT: number;
  /** Total iron as Fe2O3. */
  Fe2O3T: number;
  /** Ferrous iron to use downstream (may be an estimated split). */
  FeO: number;
  /** Ferric iron to use downstream (may be an estimated split). */
  Fe2O3: number;
  /** Which input fields the total was derived from. */
  basis: IronBasis;
  /** True when the source reported both components and a total that disagree. */
  ambiguous: boolean;
  /** True when FeO/Fe2O3 were estimated from a total rather than measured. */
  isSplitEstimated: boolean;
}

export interface IronOptions {
  /**
   * Fe2O3/FeO weight ratio used to split a reported total into ferric and
   * ferrous iron when only a total is available.
   *
   * Common choices (Middlemost 1989): 0.2 for basalt/gabbro, 0.35 for
   * andesite/diorite, 0.4 for dacite, 0.5 for rhyolite/granite.
   * Le Maitre (1976) offers a silica-dependent alternative.
   */
  fe2o3FeoRatio?: number;
  /** Relative tolerance for declaring a reported total inconsistent. */
  tolerance?: number;
}

/**
 * Middlemost (1989) recommended Fe2O3/FeO ratios, by the silica ranges of the
 * subalkaline TAS fields. Used when a caller asks for an automatic split.
 * ponytail: silica only; his alkaline fields run up to 0.15 higher (phonolite
 * 0.50), so classify in TAS first if a finer split is ever needed.
 */
export function suggestedFe2O3FeORatio(sio2: number | undefined): number {
  if (sio2 === undefined || !Number.isFinite(sio2)) return 0.2;
  if (sio2 < 45) return 0.15; // ultrabasic
  if (sio2 < 52) return 0.2; // basalt / gabbro
  if (sio2 < 57) return 0.3; // basaltic andesite
  if (sio2 < 63) return 0.35; // andesite / diorite
  if (sio2 < 69) return 0.4; // dacite / granodiorite
  return 0.5; // rhyolite / granite
}

/**
 * Resolves any combination of iron fields into a single consistent set.
 *
 * Precedence: measured components (FeO + Fe2O3) win over a reported total,
 * because they carry the oxidation state. A reported total is used only when
 * no components are present. The two are never added together.
 *
 * Fe2O3 reported on its own, with no FeO and no total, is read as total
 * iron: that is how XRF reports it, and taking it as measured ferric iron
 * turned such basalts into hematite-normative rocks. FeO on its own is total
 * iron too when a split is asked for: no rock is free of ferric iron, and
 * taking it as measured left the norm without magnetite and short of silica.
 * An Fe2O3 of 0 is a measurement and is kept.
 *
 * One component beside a larger total (titrated FeO with an XRF Fe2O3T) gives
 * the other by difference; using the component alone lost the rest of the iron.
 */
export function resolveIron(
  oxides: OxideComposition,
  options: IronOptions = {}
): ResolvedIron {
  const tolerance = options.tolerance ?? 0.02;

  let feo = num(oxides.FeO);
  let fe2o3 = num(oxides.Fe2O3);
  const feot = num(oxides.FeOT);
  const loneFe2O3 =
    num(oxides.Fe2O3) !== undefined && feo === undefined && feot === undefined && num(oxides.Fe2O3T) === undefined;
  const fe2o3t = loneFe2O3 ? num(oxides.Fe2O3) : num(oxides.Fe2O3T);

  const total = feot ?? (fe2o3t !== undefined ? FE2O3_TO_FEO * fe2o3t : undefined);
  const hasTotal = total !== undefined;
  let hasComponents = !loneFe2O3 && (feo !== undefined || fe2o3 !== undefined);

  if (hasComponents && total) {
    const partial = (feo ?? 0) + FE2O3_TO_FEO * (fe2o3 ?? 0);
    const agrees = Math.abs(total - partial) / total <= tolerance;
    if (partial === 0 || (feo === undefined && agrees)) {
      hasComponents = false; // blanks filled with 0, or Fe2O3 and the total both stating all the iron
    } else if (!agrees && total > partial) {
      if (!fe2o3) fe2o3 = (total - partial) / FE2O3_TO_FEO;
      else if (!feo) feo = total - partial;
    }
  }

  let FeOT: number;
  let basis: IronBasis;
  let ambiguous = false;
  let isSplitEstimated = false;
  let outFeO = 0;
  let outFe2O3 = 0;
  // Split FeO* into FeO + Fe2O3 such that Fe2O3/FeO = ratio by weight
  // and FeO + 0.8998 x Fe2O3 reproduces FeO*.
  const splitTotal = (ratio: number) => {
    outFeO = FeOT / (1 + FE2O3_TO_FEO * ratio);
    outFe2O3 = outFeO * ratio;
    isSplitEstimated = true;
  };

  if (hasComponents) {
    const f2 = feo ?? 0;
    const f3 = fe2o3 ?? 0;
    FeOT = f2 + FE2O3_TO_FEO * f3;
    basis = feo !== undefined && fe2o3 !== undefined ? 'FeO+Fe2O3' : feo !== undefined ? 'FeO' : 'Fe2O3';
    outFeO = f2;
    outFe2O3 = f3;
    if (basis === 'FeO' && options.fe2o3FeoRatio) splitTotal(options.fe2o3FeoRatio);

    // If a total was ALSO reported, check it rather than adding it.
    if (hasTotal) {
      if (FeOT > 0 && Math.abs(total - FeOT) / Math.max(FeOT, 1e-9) > tolerance) {
        ambiguous = true;
      }
    }
  } else if (hasTotal) {
    FeOT = total;
    basis = feot !== undefined ? 'FeOT' : 'Fe2O3T';

    const ratio = options.fe2o3FeoRatio;
    if (ratio !== undefined && ratio > 0) splitTotal(ratio);
    else {
      outFeO = FeOT;
      outFe2O3 = 0;
    }
  } else {
    FeOT = 0;
    basis = 'none';
    outFeO = 0;
    outFe2O3 = 0;
  }

  return {
    FeOT: round(FeOT),
    Fe2O3T: round(FeOT * FEO_TO_FE2O3),
    FeO: round(outFeO),
    Fe2O3: round(outFe2O3),
    basis,
    ambiguous,
    isSplitEstimated,
  };
}

/**
 * Total iron as FeO. Thin wrapper kept for call sites that only need the number.
 */
export function totalIronAsFeO(oxides: OxideComposition): number {
  return resolveIron(oxides).FeOT;
}

/** Oxide keys that represent iron in any form. */
export const IRON_KEYS = ['FeO', 'Fe2O3', 'FeOT', 'Fe2O3T', 'FeO_equiv'] as const;

function num(v: number | undefined): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

function round(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

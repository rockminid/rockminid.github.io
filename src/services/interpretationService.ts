/**
 * Petrological interpretation.
 *
 * Two sources, in priority order:
 *   1. A configured backend (VITE_API_BASE_URL) that holds the Gemini key
 *      server-side. This is the right setup for a public deployment.
 *   2. A deterministic rule-based summary computed entirely in the browser.
 *
 * The rule-based path means a purely static deployment (GitHub Pages, or the
 * offline Android build) still produces an interpretation rather than a
 * connection error. No API key is ever read from or stored in the browser.
 *
 * Nothing here participates in classification. All identification, TAS
 * assignment, normative mineralogy and index calculation happens in the
 * deterministic engine; this only narrates results already computed.
 */

import { ClassificationReport, RockReference } from '../types/geochem';
import { CLOSE_MATCH_MIN, TAS_NOT_APPLICABLE } from '../utils/geochemEngine';
import { apiBaseUrl, isAiBackendConfigured } from '../lib/firebaseConfig';

export interface InterpretationResult {
  interpretation: string;
  /** Which engine produced the text. */
  source: 'gemini' | 'rule-engine';
  /** True when the deterministic fallback was used. */
  isFallback: boolean;
}

export async function generateInterpretation(
  report: ClassificationReport,
  inputMode: string
): Promise<InterpretationResult> {
  if (isAiBackendConfigured) {
    try {
      const res = await fetch(`${apiBaseUrl}/api/georoc/interpret`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sampleName: report.sampleName,
          composition: report.normalizedOxides,
          inputType: inputMode,
          identifiedRock: report.topRocks[0]
            ? {
                name: report.topRocks[0].reference.name,
                similarity: report.topRocks[0].similarity,
              }
            : null,
          identifiedMineral: report.topMinerals[0]
            ? {
                name: report.topMinerals[0].reference.name,
                similarity: report.topMinerals[0].similarity,
              }
            : null,
          tasCategory: report.tasField,
          cipwNorm: report.cipwNorm,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.interpretation) {
          return {
            interpretation: data.interpretation,
            source: 'gemini',
            isFallback: false,
          };
        }
      }
    } catch {
      // Fall through to the deterministic summary.
    }
  }

  return {
    interpretation: buildRuleBasedInterpretation(report),
    source: 'rule-engine',
    isFallback: true,
  };
}

/**
 * Deterministic petrological summary assembled from values the engine has
 * already computed. Every statement traces to a number in the report.
 */
export function buildRuleBasedInterpretation(report: ClassificationReport): string {
  const ox = report.normalizedOxides;
  const st = report.stoichiometry;
  const norm = report.cipwNorm;

  const sio2 = ox.SiO2 || 0;
  const alk = (ox.Na2O || 0) + (ox.K2O || 0);
  const lines: string[] = [];

  lines.push(`### 1. Classification summary`);
  lines.push(
    `**${report.sampleName}** contains ${sio2.toFixed(2)} wt% SiO₂ with ${alk.toFixed(2)} wt% total alkalis (anhydrous basis), ${
      report.sampleType === 'mineral'
        ? 'and was read as a single mineral, so the TAS diagram does not apply'
        : report.isMantleOrCumulate
        ? 'and has the high MgO of a peridotite, pyroxenite or cumulate, for which the TAS diagram is not meant'
        : report.tasOutOfRange
        ? 'which lies outside the TAS diagram'
        : report.tasField === TAS_NOT_APPLICABLE
        ? 'for which the TAS diagram is not used, since the sample was given as sedimentary'
        : `placing it in the **${report.tasField}** field of the TAS diagram${report.tasCode ? ` (Le Bas field ${report.tasCode})` : ''}`
    }.`
  );
  const closeMatch = (report.bestOverall?.similarity ?? 0) >= CLOSE_MATCH_MIN;
  if (!closeMatch) {
    lines.push('Nothing in the reference library resembles this analysis, so no name is proposed.');
  } else lines.push(
    `The closest reference composition is **${report.bestOverall?.reference.name ?? 'none'}** (similarity ${report.bestOverall?.similarity ?? 0}/100 over ${plural(report.bestOverall?.analytesUsed ?? 0, 'analyte')}${report.scoreSeparation !== undefined ? `, ${report.scoreSeparation.toFixed(0)} points clear of ${report.runnerUp?.reference.name ?? 'the runner-up'}` : ''}). Similarity ranks candidates; it is not a probability.`
  );
  if (report.tasWarnings?.length) {
    lines.push(`\n> ⚠ ${report.tasWarnings.join(' ')}`);
  }

  // Saturation, differentiation and melt statements describe rocks, not one crystal.
  if (report.sampleType === 'mineral') {
    const m = report.bestOverall;
    if (m?.structuralFormula) {
      lines.push(`\n### 2. Structural formula`);
      lines.push(
        `Recast on ${plural(m.structuralFormula.oxygenBasis, 'oxygen')} the analysis gives **${m.structuralFormula.text}**, with ${m.structuralFormula.cationSum.toFixed(3)} cations (structural fit ${(100 * (m.structuralFit ?? 0)).toFixed(0)}%).`
      );
    }
    lines.push(...dataQualityLines(report, m?.structuralFormula ? 3 : 2));
    return lines.join('\n');
  }

  // Differentiation and melting describe igneous rocks; a limestone or a schist has no such history.
  const rockClass = closeMatch ? (report.bestOverall?.reference as RockReference | undefined)?.category : undefined;
  const igneous = !!rockClass && rockClass !== 'Sedimentary' && rockClass !== 'Metamorphic';
  const undersaturated = st?.silicaSaturation === 'Undersaturated';

  lines.push(`\n### 2. Silica and alumina saturation`);
  lines.push(
    `The norm is **${st?.silicaSaturation ?? 'undetermined'}**${
      (norm?.Q || 0) > 0
        ? ` with ${(norm?.Q as number).toFixed(1)} wt% normative quartz`
        : undersaturated && (norm?.Ne || 0) > 0
        ? ` with ${(norm?.Ne as number).toFixed(1)} wt% normative nepheline`
        : ''
    }, and **${st?.aluminaSaturation ?? 'undetermined'}** (ASI ${st?.asi?.toFixed(2) ?? 'n/a'}, A/NK ${st?.ank?.toFixed(2) ?? 'n/a'}).`
  );
  const corundum = (norm?.C as number) || 0;
  if (corundum >= 0.1) {
    lines.push(
      `Normative corundum (${corundum.toFixed(1)} wt%) indicates aluminium in excess of the feldspar components.${
        rockClass === 'Sedimentary' || rockClass === 'Metamorphic'
          ? ' In sediments and their metamorphic equivalents this reflects clay, that is, loss of Ca and Na by weathering.'
          : igneous && sio2 > 63
          ? corundum > 1
            ? ' More than 1 wt% is the usual guide to S-type (sediment-derived) granitic magma, although fractionated I-type granites can also reach it.'
            : ' Below about 1 wt% it is within the range of I-type granites.'
          : ''
      }`
    );
  }
  if ((norm?.Ac || 0) > 0) {
    lines.push(
      `Normative acmite (${(norm?.Ac as number).toFixed(1)} wt%) indicates alkalis in excess of aluminium, characteristic of peralkaline ${undersaturated ? 'phonolites and nepheline syenites' : 'magmas such as comendite and pantellerite'}.`
    );
  }

  lines.push(`\n### 3. Mafic character and differentiation`);
  lines.push(
    `Mg# is ${st?.mgNumber?.toFixed(1) ?? 'n/a'} and the Fe-index (FeO*/(FeO*+MgO)) is ${st?.feIndex?.toFixed(3) ?? 'n/a'}. The Thornton-Tuttle differentiation index is ${report.differentiationIndex?.toFixed(1) ?? 'n/a'}${
      !igneous || report.isMantleOrCumulate
        ? ''
        : (report.differentiationIndex ?? 0) > 70
        ? ', indicating a highly evolved, felsic composition'
        : (report.differentiationIndex ?? 0) > 35
        ? ', indicating a moderately fractionated composition'
        : ', indicating a mafic, weakly fractionated composition'
    }.`
  );
  // A trace of normative feldspar does not deserve a name.
  if (report.normativeAn !== undefined && ((norm?.An as number) || 0) + ((norm?.Ab as number) || 0) > 5) {
    lines.push(
      `Normative plagioclase is An${report.normativeAn.toFixed(0)}, i.e. ${plagName(report.normativeAn)}.`
    );
  }
  if (report.isMantleOrCumulate && igneous && (st?.mgNumber ?? 0) > 68) {
    lines.push('The high Mg# reflects abundant olivine and pyroxene (a mantle residue, a cumulate or crystals carried by the magma), so it is not by itself evidence of a primary melt.');
  } else if (igneous && sio2 < 55 && (st?.mgNumber ?? 0) > 68) {
    lines.push(
      `An Mg# above about 68 is consistent with a near-primary melt in equilibrium with mantle olivine; consider whether accumulation of olivine or pyroxene could also produce this value.`
    );
  }

  lines.push(...dataQualityLines(report, 4));
  return lines.join('\n');
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function plagName(an: number): string {
  if (an < 10) return 'albite';
  if (an < 30) return 'oligoclase';
  if (an < 50) return 'andesine';
  if (an < 70) return 'labradorite';
  if (an < 90) return 'bytownite';
  return 'anorthite';
}

function dataQualityLines(report: ClassificationReport, section: number): string[] {
  const lines: string[] = [];
  lines.push(`\n### ${section}. Data quality`);
  lines.push(
    `Analytical total: ${report.rawTotal.toFixed(2)} wt%. Iron basis: ${report.ironBasis ?? 'unknown'}.${
      report.sampleType === 'mineral' ? '' : ` Normative total: ${(report.cipwNorm?.normSum as number)?.toFixed(2) ?? 'n/a'} wt%.`
    }`
  );
  if (report.qualityFlags?.length) {
    for (const f of report.qualityFlags) {
      lines.push(`- **${f.severity}**: ${f.message}`);
    }
  } else {
    lines.push(`- No data quality flags were raised.`);
  }

  lines.push(
    `\n*Written by fixed rules from the values above; no AI was used.*`
  );

  return lines;
}

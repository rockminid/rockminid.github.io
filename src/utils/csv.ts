import { mapHeaderToTrace, TRACE_INPUTS, traceFromSaved } from './traceElements';
import { BatchRowResult, DeclaredAs, OxideComposition, SavedSample } from '../types/geochem';
import { elementsToOxides } from '../data/stoichiometry';
import { CLOSE_MATCH_MIN, identifyGeochemicalSample, NO_CLOSE_MATCH, TAS_NOT_APPLICABLE } from './geochemEngine';
import { CIPW_PHASE_ORDER } from './cipw';
import { TERNARY_SYSTEMS_MAP } from './ternaryCalculations';

/** The text of an uploaded file: Excel also saves CSV in the Windows code page and as UTF-16. */
export function decodeText(bytes: ArrayBuffer): string {
  const [a, b] = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * The delimiter that splits a line near the top into the most known column names. When none
 * does (samples in columns), the one that is most frequent there.
 */
function detectDelimiter(content: string): string {
  const lines = content.split(/\r\n|\r|\n/, 12);
  const best = (score: (line: string, d: string) => number) => {
    // The comma last: in "SiO2;40,8;50,1" it is as frequent as the semicolon.
    const scores = ['\t', ';', ','].map((d) => ({ d, n: Math.max(...lines.map((l) => score(l, d))) }));
    return scores.reduce((x, y) => (y.n > x.n ? y : x));
  };
  const named = best((l, d) => l.split(d).filter((h) => mapHeaderToGeochem(h.replace(/"/g, ''))).length);
  return named.n >= 2 ? named.d : best((l, d) => l.split(d).length).d;
}

/**
 * RFC 4180 CSV parser (comma, semicolon or tab), in one character-level pass.
 *
 * Only the double quote quotes a field; "" inside a quoted field is a
 * literal quote. The previous two-pass version also treated the apostrophe
 * as a quote, so a name like Devil's Tower swallowed the rest of the file,
 * and it removed the quotes before splitting, so a quoted comma
 * ("Etna, Sicily") still split the field.
 *
 * Published tables usually have the samples in columns and the oxides in rows;
 * such a table is turned round, so the caller always sees one sample per row.
 */
export function parseCSV(content: string): { headers: string[]; rows: Record<string, string>[] } {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  const delimiter = detectDelimiter(text);
  let records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;

  const endField = () => {
    record.push(field.trim());
    field = '';
  };
  const endRecord = () => {
    endField();
    if (record.some((v) => v !== '')) records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      endField();
    } else if (c === '\n' || c === '\r') {
      endRecord();
      if (c === '\r' && text[i + 1] === '\n') i++;
    } else {
      field += c;
    }
  }
  if (field !== '' || record.length) endRecord();

  if (records.length === 0) return { headers: [], rows: [] };
  // Titles or notes may stand above the header, so it is the first line with three known columns.
  const isOxide = (h: string) => (mapHeaderToGeochem(h)?.key ?? 'sample_id') !== 'sample_id';
  const known = records.slice(0, 10).findIndex((r) => r.filter((h) => mapHeaderToGeochem(h)).length >= 3);
  const turned = known < 0 && records.filter((r) => isOxide(r[0])).length >= 3;
  if (turned) {
    const firstOxide = records.findIndex((r) => isOxide(r[0]));
    // The sample names stand above the oxides, often with nothing to say so in the first column.
    // The fullest row holds them: a title can contain the delimiter too.
    const filled = (r: string[]) => r.slice(1).filter(Boolean).length;
    const names = records.slice(0, firstOxide).reduce((a, r) => (filled(r) > filled(a) ? r : a), [] as string[]);
    if (filled(names) > 0 && !records.some((r) => mapHeaderToGeochem(r[0])?.key === 'sample_id')) names[0] = 'Sample';
    const width = Math.max(...records.map((r) => r.length));
    const labelled = records.filter((r) => r[0] !== '');
    records = Array.from({ length: width }, (_, k) => labelled.map((r) => r[k] ?? '')).filter((r) => r.some(Boolean));
  }
  const headerRow = Math.max(known, 0);
  // Microprobe exports repeat the names (a wt% block, then a cation block): keep both apart.
  const seen: Record<string, number> = {};
  const headers = records[headerRow].map((h) => {
    seen[h] = (seen[h] ?? 0) + 1;
    return h && seen[h] > 1 ? `${h} (${seen[h]})` : h;
  });
  const rows = records.slice(headerRow + 1).map((vals) => {
    const row: Record<string, string> = {};
    headers.forEach((h, k) => {
      row[h] = vals[k] ?? '';
    });
    return row;
  });
  return { headers, rows };
}

const ELEMENT_NAMES = [
  ['Si', 'silicon'], ['Ti', 'titanium'], ['Al', 'aluminum', 'aluminium'], ['Fe', 'iron'], ['Mn', 'manganese'],
  ['Mg', 'magnesium'], ['Ca', 'calcium'], ['Na', 'sodium'], ['K', 'potassium'], ['P', 'phosphorus'],
  ['Cr', 'chromium'], ['Ni', 'nickel'],
];

/** Columns that name an oxide but do not hold its wt%: errors, detection limits, molar values, ppm, sums, ratios. */
const NOT_WT_PERCENT =
  /err|std|sigma|[σ±]|rsd|mol|detect|ppm|\b(\d?\s?s\.?[de]|[123]\s?s|d\.?l|lod|unc\w*)\b|\+\s*[a-z]+\d?o|\/\s*\(?[a-z]{1,2}\d?o|#/i;

/**
 * Standardizes messy CSV column headers into recognized oxide or element keys
 */
export function mapHeaderToGeochem(rawHeader: string): { key: string; isElement: boolean } | null {
  const plain = rawHeader
    .normalize('NFKC') // SiO₂ -> SiO2
    .trim()
    .replace(/^[Σ∑]\s*/, 'total ')
    .replace(/_/g, ' ');
  const clean = plain
    .toLowerCase()
    .replace(/[\s_\-%().\[\]\/\\]/g, '')
    .replace(/^(wt|mass|weight)(percent|pct)?(?=.)/, '')
    // FeO(Mass%) from a JEOL probe, FeO..wt.. from R, FeO_raw from the full results file
    .replace(/(wt|weight|mass|pct|percent|raw).*$/, '');

  // Sample ID
  if (
    clean === 'sample' ||
    clean === 'sampleid' ||
    clean === 'id' ||
    clean === 'name' ||
    clean === 'samplename' ||
    clean === 'specimen' ||
    /^(sample|analysis|spot)(no|nr|number|#)$/.test(clean)
  ) {
    return { key: 'sample_id', isElement: false };
  }

  if (NOT_WT_PERCENT.test(plain)) return null;

  // Oxides
  if (clean.startsWith('sio2')) return { key: 'SiO2', isElement: false };
  if (clean.startsWith('tio2')) return { key: 'TiO2', isElement: false };
  if (clean.startsWith('al2o3')) return { key: 'Al2O3', isElement: false };
  // Total iron is tested BEFORE the FeO / Fe2O3 prefixes. Otherwise
  // "Fe2O3T" and "Fe2O3(T)" start with "fe2o3" and are read as MEASURED
  // ferric iron, making every sample appear fully oxidized, while GEOROC's
  // own "FEOT(WT%)" header matched nothing and its iron was silently dropped.
  if (/^fe2o3(t|tot|total|\*)/.test(clean) || /^(t|tot|total)fe2o3/.test(clean)) return { key: 'Fe2O3T', isElement: false };
  if (
    /^feo(t|tot|total|\*)/.test(clean) ||
    /^(t|tot|total)feo/.test(clean) ||
    clean === 'totalfe' ||
    clean === 'fetotal' ||
    clean === 'fet'
  ) {
    return { key: 'FeOT', isElement: false };
  }
  if (clean.startsWith('fe2o3')) return { key: 'Fe2O3', isElement: false };
  if (clean === 'feo') return { key: 'FeO', isElement: false };
  if (/^mno(?!2)/.test(clean)) return { key: 'MnO', isElement: false };
  if (clean.startsWith('mgo')) return { key: 'MgO', isElement: false };
  if (clean.startsWith('cao')) return { key: 'CaO', isElement: false };
  if (clean.startsWith('na2o')) return { key: 'Na2O', isElement: false };
  if (clean.startsWith('k2o')) return { key: 'K2O', isElement: false };
  if (clean.startsWith('p2o5')) return { key: 'P2O5', isElement: false };
  if (clean.startsWith('cr2o3')) return { key: 'Cr2O3', isElement: false };
  if (clean.startsWith('nio')) return { key: 'NiO', isElement: false };
  const extra = clean.match(/^(so3|bao|sro|zro2)$/);
  if (extra) return { key: { so3: 'SO3', bao: 'BaO', sro: 'SrO', zro2: 'ZrO2' }[extra[1]]!, isElement: false };
  if (clean.startsWith('loi') || clean.startsWith('lossonignition')) {
    return { key: 'LOI', isElement: false };
  }
  // Volatiles keep their own identity: the engine excludes all of them from
  // the volatile-free basis, but CO2 also drives normative calcite, and
  // H2O+ / H2O- feed the alteration check. Previously H2O+ and CO2 were
  // dropped and bare H2O was relabelled as LOI.
  // The cleaner above strips hyphens, so "H2O-" arrives as "h2o" and is kept
  // as generic H2O; "+" survives, so H2O+ is distinguishable.
  if (/^h2o(\+|p(lus)?$)/.test(clean)) return { key: 'H2O+', isElement: false };
  if (/^h2o[tm]?$/.test(clean)) return { key: 'H2O', isElement: false };
  if (clean === 'co2') return { key: 'CO2', isElement: false };

  // Elements (pure wt%)
  for (const [symbol, ...names] of ELEMENT_NAMES) {
    if (clean === symbol.toLowerCase() || names.includes(clean)) return { key: symbol, isElement: true };
  }

  return null;
}

/** Everything a column can be assigned to, for the column-mapping panel. */
export const MAPPABLE_OXIDES = [
  'SiO2', 'TiO2', 'Al2O3', 'Fe2O3', 'FeO', 'FeOT', 'Fe2O3T', 'MnO', 'MgO', 'CaO', 'Na2O', 'K2O',
  'P2O5', 'Cr2O3', 'NiO', 'LOI', 'H2O+', 'H2O', 'CO2', 'SO3', 'BaO', 'SrO', 'ZrO2',
] as const;
export const MAPPABLE_ELEMENTS = ['Si', 'Ti', 'Al', 'Fe', 'Mn', 'Mg', 'Ca', 'Na', 'K', 'P', 'Cr', 'Ni'] as const;
const ELEMENT_KEYS = new Set<string>(MAPPABLE_ELEMENTS);

/** Header -> target key ('sample_id', an oxide, an element, 'trace:<El>' for a
 * trace element in ppm) or null to ignore. */
export type ColumnMap = Record<string, string | null>;

/** The automatic header mapping, which the user can then correct. */
export function autoColumnMap(headers: string[]): ColumnMap {
  const map: ColumnMap = {};
  const taken = new Set<string>();
  // Each quantity is read from one column, the first; a normalized one only when there is no other.
  // A bare ID beside a sample name is usually a row number, so it waits too.
  const isNorm = (h: string) => /norm|anhydrous|volatile.?free|^\s*id\s*$/i.test(h);
  for (const h of [...headers.filter((h) => !isNorm(h)), ...headers.filter(isNorm)]) {
    const trace = mapHeaderToTrace(h);
    const key = mapHeaderToGeochem(h)?.key ?? (trace ? `trace:${trace}` : null);
    map[h] = key && taken.has(key) ? null : key;
    if (key) taken.add(key);
  }
  if (!taken.has('sample_id')) {
    // JEOL probes put the name of the point under "Comment".
    const label = [/sample|specimen|label|name|\bid\b/i, /comment|grain|spot|point|analysis/i]
      .map((re) => headers.find((h) => !map[h] && re.test(h.replace(/_/g, ' '))))
      .find((h) => h !== undefined);
    if (label !== undefined) map[label] = 'sample_id';
  }
  return map;
}

/**
 * Reads one cell. Below-detection entries ("<0.01", "bdl", "b.d.l.", "n.d.",
 * "<LOD", or a negative number, the usual "not detected" code) are returned
 * as 'bdl' and treated as missing: setting them to zero would invent a
 * measurement, and a negative value would be read as a real one.
 * An uncertainty or footnote mark behind the number is left out: 52.3(4), 52.3 ± 0.2, 52.3*.
 */
export function parseCellValue(raw: string, commaIsThousands = false): number | 'bdl' | undefined {
  const v = raw.trim().replace(/(\d)\s*(\(\d+\)|±.*|[*†‡%]+)$/, '$1');
  if (v === '') return undefined;
  if (/^</.test(v) || /^(b\.?d\.?l?\.?|n\.?d\.?|lod|tr\.?|trace|below detection|not detected|-+)$/i.test(v)) return 'bdl';
  // A lone comma is a decimal separator ("0,52"), unless the file writes its decimals
  // with a point: then "1,250" is a thousand and more (ppm).
  const thousands = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v) && (commaIsThousands || v.includes('.'));
  const num = Number((thousands ? v.replace(/,/g, '') : v.replace(',', '.')).replace('−', '-'));
  if (!Number.isFinite(num)) return undefined;
  return num < 0 ? 'bdl' : num;
}

/**
 * Rows processed per batch in the browser. This is an interface limit, not a
 * computational one: the engine runs on the page's main thread at about 4-5 ms
 * per analysis, so 1,000 rows keep the page blocked for a few seconds at most.
 * scripts/classify-csv.ts runs the same engine in Node.js with no limit.
 */
export const BATCH_LIMIT = 1000;

/** Classifies one analysis into a results row; shared by the upload and the row editor. */
export function classifyBatchRow(
  rowNumber: number,
  sampleId: string,
  rawOxides: OxideComposition,
  opts: { mode?: 'oxide' | 'element'; trace?: Record<string, number>; belowDetection?: string[]; declaredAs?: DeclaredAs } = {}
): BatchRowResult {
  const { mode = 'oxide', trace, belowDetection = [], declaredAs } = opts;
  const report = identifyGeochemicalSample(rawOxides, sampleId, mode, {
    sampleType: !declaredAs ? 'unknown' : declaredAs === 'mineral' ? 'mineral' : 'whole_rock',
    rockContext: declaredAs === 'mineral' || declaredAs === 'whole_rock' ? undefined : declaredAs,
  });

  // A blank row, a row of units or a trace-element-only row: nothing to classify.
  if (report.rawTotal <= 0) {
    return {
      rowNumber,
      sampleId,
      rawOxides,
      normalizedOxides: {},
      totalWt: 0,
      identifiedCategory: 'None',
      primaryName: 'No oxide data',
      primaryConfidence: 0,
      secondaryName: 'None',
      secondaryConfidence: 0,
      tasField: TAS_NOT_APPLICABLE,
      qualityStatus: 'Low Total (<95%)',
      notes: 'No major oxide value was read from this row',
      traceElements: trace && Object.keys(trace).length ? trace : undefined,
      belowDetection,
      declaredAs,
    };
  }

  // Quality check on total wt%
  let qualityStatus: BatchRowResult['qualityStatus'] = 'Acceptable (95-105%)';
  if (report.rawTotal >= 98.0 && report.rawTotal <= 102.0) {
    qualityStatus = 'Good (98-102%)';
  } else if (report.rawTotal < 95.0) {
    qualityStatus = 'Low Total (<95%)';
  } else if (report.rawTotal > 105.0) {
    qualityStatus = 'High Total (>105%)';
  }

  const primary = report.bestOverall;
  const isRock = primary?.type === 'rock';
  const nearest = primary?.reference?.name || 'Unknown Specimen';
  const closeMatch = (primary?.similarity ?? 0) >= CLOSE_MATCH_MIN;
  const primaryName = closeMatch ? nearest : NO_CLOSE_MATCH;
  const primaryConfidence = primary?.confidence ?? 0;

  // Secondary candidate
  // A runner-up to nothing is not worth naming either.
  const secondary = closeMatch ? report.runnerUp : undefined;
  const secondaryName = secondary?.reference.name ?? 'None';
  const secondaryConfidence = secondary?.confidence ?? 0;

  return {
    rowNumber,
    sampleId,
    rawOxides,
    normalizedOxides: report.normalizedOxides,
    totalWt: report.rawTotal,
    identifiedCategory: isRock ? 'Rock' : 'Mineral',
    primaryName,
    primaryConfidence,
    secondaryName,
    secondaryConfidence,
    tasField: report.tasField,
    iugsName: report.isMantleOrCumulate
      ? TERNARY_SYSTEMS_MAP.ultramafic.projectOxides(report.normalizedOxides).fieldName
      : report.tasSubRootName,
    rockClass: isRock ? (primary.reference as any).category : undefined,
    mineralGroup: !isRock ? (primary.reference as any).group : undefined,
    qualityStatus,
    notes:
      `${report.alkaliAffinity}; ${report.dataQualityWarning || 'Good analytical fit'}` +
      (declaredAs ? `; stated by the user to be ${declaredAs.replace('_', ' ')}` : '') +
      (closeMatch ? '' : `; nearest library entry: ${nearest}`) +
      (belowDetection.length ? `; below detection (treated as missing): ${belowDetection.join(', ')}` : ''),
    cipwNorm: report.cipwNorm,
    stoichiometry: report.stoichiometry,
    alkaliAffinity: report.alkaliAffinity,
    traceElements: trace && Object.keys(trace).length ? trace : undefined,
    belowDetection,
    declaredAs,
  };
}

/**
 * Processes parsed CSV rows in batch through the geochemical identification engine
 */
export function processBatchCSV(
  rows: Record<string, string>[],
  limit: number = BATCH_LIMIT,
  columnMap?: ColumnMap,
  declaredAs?: DeclaredAs
): BatchRowResult[] {
  const targetRows = rows.slice(0, limit);
  const auto = autoColumnMap(Object.keys(rows[0] ?? {}));
  const mapFor = (hdr: string): { key: string; isElement: boolean } | null => {
    const key = columnMap && hdr in columnMap ? columnMap[hdr] : auto[hdr];
    return key ? { key, isElement: ELEMENT_KEYS.has(key) } : null;
  };

  const pointDecimals = targetRows.some((row) => Object.values(row).some((v) => /^\d*\.\d+$/.test(v.trim())));

  return targetRows.map((row, index) => {
    const rawOxides: OxideComposition = {};
    const rawElements: Record<string, number> = {};
    let sampleId = `Sample_${index + 1}`;
    let hasElements = false;
    const belowDetection: string[] = [];
    const trace: Record<string, number> = {};

    for (const [rawHdr, valStr] of Object.entries(row)) {
      if (!valStr || valStr.trim() === '') continue;
      const mapping = mapFor(rawHdr);
      if (mapping?.key === 'sample_id') {
        sampleId = valStr.trim().replace(/^'(?=\s*[=+@-])/, '').trim();
        continue;
      }
      const parsed = parseCellValue(valStr, pointDecimals);
      if (parsed === 'bdl') {
        if (mapping) belowDetection.push(mapping.key.replace(/^trace:/, ''));
        continue;
      }
      if (parsed === undefined) continue;
      const num = parsed;
      if (!mapping) continue;
      if (mapping.key.startsWith('trace:')) {
        trace[mapping.key.slice(6)] = num;
        continue;
      }

      if (mapping.isElement) {
        rawElements[mapping.key] = num;
        hasElements = true;
      } else {
        rawOxides[mapping.key] = num;
      }
    }

    // If elements are present and oxides are scarce, convert elements to oxides
    let finalOxides = { ...rawOxides };
    // Above 100 the bare Cr or Ni column is a trace element in ppm, not wt%.
    const elementSum = Object.values(rawElements).reduce((a, v) => a + v, 0);
    const useElements = hasElements && Object.keys(rawOxides).length <= 2 && elementSum <= 105;
    if (useElements) {
      const converted = elementsToOxides(rawElements);
      for (const k in converted) converted[k] = Number(converted[k]!.toFixed(3));
      finalOxides = { ...converted, ...rawOxides };
    }

    return classifyBatchRow(index + 1, sampleId, finalOxides, {
      mode: useElements ? 'element' : 'oxide',
      trace,
      belowDetection,
      // Our own export records what the user stated in its Notes column.
      declaredAs: declaredAs ?? (row.Notes?.match(/stated by the user to be ([a-z ]+)/)?.[1].trim().replace(' ', '_') as DeclaredAs | undefined),
    });
  });
}

/**
 * One CSV cell. Text that a spreadsheet would run as a formula (a sample named =A1 or
 * +cmd) gets a leading apostrophe, which the importer takes off again; -5 stays a number.
 */
export const escapeCSV = (val: any) => {
  if (val === undefined || val === null) return '';
  const raw = String(val);
  const str = typeof val === 'string' && /^\s*[=+@-]/.test(raw) && !/^\s*-?[\d.]+\s*$/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/** ppm columns for the trace elements that occur in at least one row. */
const traceColumns = (rows: Array<Record<string, number> | undefined>) =>
  TRACE_INPUTS.filter((el) => rows.some((t) => t?.[el] !== undefined));

/**
 * Generates an exportable CSV string with classified outcomes
 */
export function exportBatchToCSV(results: BatchRowResult[]): string {
  const headers = [
    'Sample_ID',
    'Identified_Type',
    'Primary_Classification',
    'Similarity_Score',
    'Secondary_Match',
    'Secondary_Similarity_Score',
    'TAS_Field',
    'IUGS_Name',
    'Quality_Status',
    'Total_wt%',
    'SiO2_norm',
    'TiO2_norm',
    'Al2O3_norm',
    'FeOT_norm',
    'MnO_norm',
    'MgO_norm',
    'CaO_norm',
    'Na2O_norm',
    'K2O_norm',
    'P2O5_norm',
    'Notes',
  ];

  const rows = results.map((r) => [
    escapeCSV(r.sampleId),
    escapeCSV(r.identifiedCategory),
    escapeCSV(r.primaryName),
    r.primaryConfidence,
    escapeCSV(r.secondaryName),
    r.secondaryConfidence,
    escapeCSV(r.tasField),
    escapeCSV(r.iugsName),
    escapeCSV(r.qualityStatus),
    r.totalWt,
    r.normalizedOxides.SiO2 ?? '',
    r.normalizedOxides.TiO2 ?? '',
    r.normalizedOxides.Al2O3 ?? '',
    r.normalizedOxides.FeOT ?? r.normalizedOxides.FeO ?? '',
    r.normalizedOxides.MnO ?? '',
    r.normalizedOxides.MgO ?? '',
    r.normalizedOxides.CaO ?? '',
    r.normalizedOxides.Na2O ?? '',
    r.normalizedOxides.K2O ?? '',
    r.normalizedOxides.P2O5 ?? '',
    escapeCSV(r.notes),
  ]);

  return [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
}

/**
 * Generates a comprehensive CSV export containing full geochemical analysis,
 * including classification results, calculated stoichiometry (APFU), petrological indices,
 * and CIPW normative mineralogy.
 */
export function exportBatchComprehensiveCSV(results: BatchRowResult[]): string {
  const traces = traceColumns(results.map((r) => r.traceElements));
  const headers = [
    'Sample_ID',
    'Classification_Primary',
    'Type',
    'Similarity_Score',
    'Classification_Secondary',
    'Secondary_Similarity_Score',
    'TAS_Field',
    'IUGS_Name',
    'Alkali_Affinity',
    'Quality_Status',
    'Raw_Total_wt%',
    // Raw Input Oxides
    'SiO2_raw',
    'TiO2_raw',
    'Al2O3_raw',
    'Fe2O3_raw',
    'FeO_raw',
    'FeOT_raw',
    'Fe2O3T_raw',
    'MnO_raw',
    'MgO_raw',
    'CaO_raw',
    'Na2O_raw',
    'K2O_raw',
    'P2O5_raw',
    'Cr2O3_raw',
    'NiO_raw',
    'CO2_raw',
    'H2O_raw',
    'H2O+_raw',
    'SO3_raw',
    'BaO_raw',
    'SrO_raw',
    'ZrO2_raw',
    'LOI_raw',
    // Normalized Anhydrous Oxides (100% Volatile-Free)
    'SiO2_norm',
    'TiO2_norm',
    'Al2O3_norm',
    'FeOT_norm',
    'MnO_norm',
    'MgO_norm',
    'CaO_norm',
    'Na2O_norm',
    'K2O_norm',
    'P2O5_norm',
    // Calculated Stoichiometry (APFU)
    'Oxygen_Basis',
    'Si_apfu',
    'Ti_apfu',
    'Al_apfu',
    'Fe_apfu',
    'Mn_apfu',
    'Mg_apfu',
    'Ca_apfu',
    'Na_apfu',
    'K_apfu',
    'P_apfu',
    'Total_Cations',
    // Petrological & Geochemical Indices
    'Mg_Number_Mg#',
    'ASI_A_CNK_mol',
    'A_NK_mol',
    'Fe_Index',
    'Total_Alkalis_wt%',
    'Silica_Saturation',
    // CIPW Normative Minerals (wt%)
    // All 23 normative phases, in allocation order, and the unrescaled total.
    ...CIPW_PHASE_ORDER.map(([key]) => `CIPW_${key}`),
    'CIPW_Total',
    ...traces.map((el) => `${el}_ppm`),
    'Notes',
  ];

  const rows = results.map((r) => {
    const raw = r.rawOxides || {};
    const norm = r.normalizedOxides || {};
    const stoich = r.stoichiometry || { cations: {}, oxygenBasis: 6, totalCations: 0, apfuApplicable: false };
    const cipw = r.cipwNorm || {};
    // Atoms per formula unit mean nothing for a whole rock, so they are left
    // blank unless the analysis is a single mineral.
    const cats = stoich.apfuApplicable === false ? {} : stoich.cations || {};

    return [
      escapeCSV(r.sampleId),
      escapeCSV(r.primaryName),
      escapeCSV(r.identifiedCategory),
      r.primaryConfidence,
      escapeCSV(r.secondaryName),
      r.secondaryConfidence,
      escapeCSV(r.tasField),
      escapeCSV(r.iugsName),
      escapeCSV(r.alkaliAffinity || ''),
      escapeCSV(r.qualityStatus),
      r.totalWt,
      // Raw Oxides
      raw.SiO2 ?? '',
      raw.TiO2 ?? '',
      raw.Al2O3 ?? '',
      raw.Fe2O3 ?? '',
      raw.FeO ?? '',
      raw.FeOT ?? '',
      raw.Fe2O3T ?? '',
      raw.MnO ?? '',
      raw.MgO ?? '',
      raw.CaO ?? '',
      raw.Na2O ?? '',
      raw.K2O ?? '',
      raw.P2O5 ?? '',
      raw.Cr2O3 ?? '',
      raw.NiO ?? '',
      raw.CO2 ?? '',
      raw.H2O ?? '',
      raw['H2O+'] ?? '',
      raw.SO3 ?? '',
      raw.BaO ?? '',
      raw.SrO ?? '',
      raw.ZrO2 ?? '',
      raw.LOI ?? '',
      // Norm Oxides
      norm.SiO2 ?? '',
      norm.TiO2 ?? '',
      norm.Al2O3 ?? '',
      norm.FeOT ?? norm.FeO ?? '',
      norm.MnO ?? '',
      norm.MgO ?? '',
      norm.CaO ?? '',
      norm.Na2O ?? '',
      norm.K2O ?? '',
      norm.P2O5 ?? '',
      // Stoichiometry APFU
      stoich.apfuApplicable === false ? '' : stoich.oxygenBasis,
      cats.Si ?? '',
      cats.Ti ?? '',
      cats.Al ?? '',
      cats.Fe ?? cats['Fe2+'] ?? '',
      cats.Mn ?? '',
      cats.Mg ?? '',
      cats.Ca ?? '',
      cats.Na ?? '',
      cats.K ?? '',
      cats.P ?? '',
      stoich.apfuApplicable === false ? '' : stoich.totalCations ?? '',
      // Petrogenetic Indices
      stoich.mgNumber ?? '',
      stoich.asi ?? '',
      stoich.ank ?? '',
      stoich.feIndex ?? '',
      stoich.totalAlkalis ?? '',
      escapeCSV(stoich.silicaSaturation || ''),
      // CIPW Norm
      ...CIPW_PHASE_ORDER.map(([key]) => cipw[key] ?? ''),
      cipw.normSum ?? '',
      ...traces.map((el) => r.traceElements?.[el] ?? ''),
      escapeCSV(r.notes),
    ];
  });

  return [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
}

/**
 * My Collection as CSV. Every oxide gets a column (total iron included) and one
 * that was not measured stays blank, so the file loads back through Bulk CSV unchanged.
 */
export function exportCollectionToCSV(samples: SavedSample[]): string {
  const saved = samples.map((s) => traceFromSaved(s.elements));
  const traces = traceColumns(saved);
  const headers = ['Name', 'Type', 'IdentifiedAs', 'Similarity', ...MAPPABLE_OXIDES, ...traces.map((el) => `${el}_ppm`), 'Tags', 'Notes', 'SavedAt'];
  const rows = samples.map((s, i) =>
    [
      s.name,
      s.type || s.sampleType || 'custom',
      s.identifiedAs || s.identifiedName,
      s.confidence,
      ...MAPPABLE_OXIDES.map((ox) => s.oxides[ox]),
      ...traces.map((el) => saved[i]?.[el]),
      s.tags?.join('; '),
      s.notes,
      s.savedAt || s.createdAt,
    ].map(escapeCSV).join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

/**
 * Pre-compiled benchmark datasets for 1-click loading and testing
 */
export const SAMPLE_BENCHMARK_CSVS = {
  georocVolcanicSuite: `Sample_ID,SiO2,TiO2,Al2O3,FeOT,MnO,MgO,CaO,Na2O,K2O,P2O5,LOI
MORB-EPR-01,50.32,1.52,15.41,9.85,0.18,7.82,11.45,2.68,0.15,0.14,0.48
OIB-KILAUEA-83,51.12,2.71,13.82,11.55,0.17,7.15,10.42,2.35,0.52,0.28,0.35
ANDESITE-FUJI-09,58.85,0.92,16.92,6.85,0.14,3.48,6.45,3.62,1.88,0.22,0.85
RHYOLITE-YELLOWSTONE,74.15,0.24,13.48,2.15,0.06,0.38,1.25,3.72,4.42,0.05,0.65
PICRITE-REUNION,44.82,1.48,9.45,12.50,0.19,21.20,8.15,1.38,0.32,0.18,1.20
TRACHYTE-CAMPANIA,62.15,0.68,17.42,4.55,0.13,0.98,1.98,5.75,5.65,0.24,0.92
PHONOLITE-DEVILS,56.70,0.52,19.92,4.12,0.15,0.68,1.82,8.55,5.78,0.15,1.85
KOMATIITE-BARBERTON,46.15,0.45,6.85,11.40,0.19,28.20,5.55,0.42,0.09,0.04,2.85`,

  epmaMineralsSuite: `Sample_ID,SiO2,TiO2,Al2O3,FeO,MnO,MgO,CaO,Na2O,K2O,Cr2O3
OLIVINE_FO90,41.25,0.02,0.05,9.85,0.15,48.60,0.25,0.01,0.00,0.15
AUGITE_CPX,51.20,1.15,4.60,8.20,0.18,15.40,18.90,0.68,0.02,0.45
LABRADORITE_AN60,52.90,0.08,29.60,0.45,0.01,0.12,12.20,4.40,0.25,0.00
K_FELDSPAR_OR90,64.60,0.02,18.45,0.10,0.00,0.02,0.15,1.20,15.60,0.00
GARNET_PYROPE,44.20,0.35,24.80,8.50,0.45,21.50,4.80,0.02,0.01,1.85
DIOPSIDE_SKARN,54.80,0.12,0.85,1.40,0.08,18.20,25.40,0.15,0.01,0.02
QUARTZ_VEIN,99.85,0.02,0.08,0.02,0.00,0.01,0.01,0.01,0.01,0.00`,

  crustalAndSedimentarySuite: `Sample_ID,SiO2,TiO2,Al2O3,Fe2O3,MnO,MgO,CaO,Na2O,K2O,P2O5,LOI
PAAS_SHALE_STANDARD,62.80,1.00,18.90,7.20,0.11,2.20,1.30,1.20,3.70,0.16,5.50
QUARTZ_ARENITE_STPETER,96.40,0.15,1.75,0.60,0.02,0.12,0.22,0.08,0.32,0.02,0.55
ARKOSE_FOUNTAIN,76.20,0.38,12.10,2.65,0.04,0.82,1.35,2.10,3.95,0.08,1.20
LIMESTONE_MICRITE,3.50,0.08,0.92,0.45,0.03,1.25,51.80,0.05,0.15,0.04,41.80
DOLOSTONE_LOCKPORT,4.10,0.09,1.05,0.62,0.04,19.60,30.40,0.06,0.18,0.03,43.70
GRANITE_S_VARISCAN,73.40,0.24,14.65,2.10,0.04,0.52,0.92,3.10,4.90,0.20,0.75
DUNITE_MANTLE_XENO,40.60,0.04,0.85,9.15,0.14,48.20,0.60,0.04,0.01,0.01,0.85`,
};

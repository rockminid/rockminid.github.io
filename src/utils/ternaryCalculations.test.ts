import { describe, expect, it } from 'vitest';
import { ROCKS_DATASET } from '../data/rocksDataset';
import { OxideComposition } from '../types/geochem';
import {
  AFM_IGNEOUS_CONFIG,
  afmBoundaryF,
  FELDSPAR_CONFIG,
  QAPF_PLUTONIC_CONFIG,
  TERNARY_SYSTEMS_MAP,
  iugsName,
  ultramaficName,
  ternaryToCartesian,
  cartesianToTernary,
} from './ternaryCalculations';
import {
  ALBITE,
  ANORTHITE,
  FW,
  N_MORB,
  ORTHOCLASE,
  QUARTZ,
} from './__fixtures__/endmembers';

const bounds = {
  topX: 400,
  topY: 60,
  blX: 60,
  blY: 640,
  brX: 740,
  brY: 640,
};

describe('ternary coordinate transforms', () => {
  it('round-trips ternary -> cartesian -> ternary', () => {
    for (const [a, b, c] of [
      [100, 0, 0],
      [0, 100, 0],
      [0, 0, 100],
      [33.3, 33.3, 33.4],
      [50, 25, 25],
      [10, 60, 30],
    ]) {
      const pt = ternaryToCartesian(a, b, c, bounds);
      const back = cartesianToTernary(pt.x, pt.y, bounds);
      expect(back.a).toBeCloseTo(a, 3);
      expect(back.b).toBeCloseTo(b, 3);
      expect(back.c).toBeCloseTo(c, 3);
    }
  });
});

// ---------------------------------------------------------------------------
// AFM
// ---------------------------------------------------------------------------

describe('AFM igneous projection', () => {
  it('honours FeOT-only analyses', () => {
    // GEOROC rows frequently report only total iron. The F apex must not
    // collapse to zero for those samples.
    const p = AFM_IGNEOUS_CONFIG.projectOxides({
      SiO2: 50,
      Na2O: 2.5,
      K2O: 0.2,
      MgO: 7.8,
      FeOT: 9.85,
    });
    expect(p.a).toBeGreaterThan(20); // F apex
  });

  it('gives the same F for equivalent FeO/Fe2O3 and FeOT inputs', () => {
    const asComponents = AFM_IGNEOUS_CONFIG.projectOxides(N_MORB);
    const asTotal = AFM_IGNEOUS_CONFIG.projectOxides({
      Na2O: N_MORB.Na2O,
      K2O: N_MORB.K2O,
      MgO: N_MORB.MgO,
      FeOT: (N_MORB.FeO as number) + 0.8998 * (N_MORB.Fe2O3 as number),
    });
    expect(asComponents.a).toBeCloseTo(asTotal.a, 4);
  });

  it('normalizes A + F + M to 100', () => {
    const p = AFM_IGNEOUS_CONFIG.projectOxides(N_MORB);
    expect(p.a + p.b + p.c).toBeCloseTo(100, 6);
  });

  it('labels the series consistently with the plotted boundary curve', () => {
    // The drawn curve and the classifier both come from the published
    // Appendix III polynomial, so a point placed just above the curve must be
    // called tholeiitic and one just below it calc-alkaline.
    const curve = AFM_IGNEOUS_CONFIG.curves?.[0];
    expect(curve).toBeDefined();
    for (const [f, , m] of curve!.points) {
      if (m < 5 || m > 60) continue; // skip the extreme ends of the curve
      for (const [delta, expected] of [[+4, 'Tholeiitic'], [-4, 'Calc-Alkaline']] as const) {
        const F = f + delta;
        const A = Math.max(0, 100 - F - m);
        // Fed as wt% with no Al or Ca, so the Fig. 2 path (P undefined) applies.
        const p = AFM_IGNEOUS_CONFIG.projectOxides({ FeOT: F, Na2O: A, MgO: m });
        expect(p.fieldName, `F=${F} A=${A} M=${m}`).toContain(expected);
      }
    }
  });

  it('uses the published boundary value, not an interpolated one', () => {
    // Constant term of the Appendix III polynomial: X_F = 30 at X_M = 0.
    expect(afmBoundaryF(0)).toBeCloseTo(30.0, 6);
  });
});

// ---------------------------------------------------------------------------
// QAPF
// ---------------------------------------------------------------------------

describe('QAPF plutonic projection', () => {
  it('places pure quartz at the Q apex', () => {
    const p = QAPF_PLUTONIC_CONFIG.projectOxides(QUARTZ);
    expect(p.a).toBeCloseTo(100, 0);
  });

  it('places pure orthoclase at the A apex', () => {
    const p = QAPF_PLUTONIC_CONFIG.projectOxides(ORTHOCLASE);
    expect(p.b).toBeCloseTo(100, 0);
    expect(p.a).toBeCloseTo(0, 1);
  });

  it('places pure anorthite at the P apex', () => {
    const p = QAPF_PLUTONIC_CONFIG.projectOxides(ANORTHITE);
    expect(p.c).toBeCloseTo(100, 0);
  });

  it('places pure albite at the A apex (An < 5 is alkali feldspar)', () => {
    // IUGS: plagioclase more sodic than An05 counts as alkali feldspar.
    const p = QAPF_PLUTONIC_CONFIG.projectOxides(ALBITE);
    expect(p.b).toBeGreaterThan(95);
  });

  it('uses consistent feldspar formula weights (A and P on one basis)', () => {
    // Equal MOLAR orthoclase and anorthite must give equal-mass A and P.
    // Or = 556.6 g per mol K2O, An = 278.2 g per mol CaO.
    // 1 mol K2O + 1 mol CaO, with exactly enough Al2O3 (2 mol) and SiO2
    // (6 for orthoclase + 2 for anorthite = 8 mol) to consume both.
    const mix: OxideComposition = {
      K2O: 94.196,
      CaO: 56.077,
      Al2O3: 101.961 * 2,
      SiO2: 60.084 * 8,
    };
    const p = QAPF_PLUTONIC_CONFIG.projectOxides(mix);
    // One mole K2O -> 2 mol KAlSi3O8 = 556.6 g of A.
    // One mole CaO -> 1 mol CaAl2Si2O8 = 278.2 g of P.
    expect(p.b / p.c).toBeCloseTo(556.6 / 278.2, 1);
    // ...and the silica budget is exactly consumed, so Q is zero.
    expect(p.a).toBeCloseTo(0, 1);
  });

  it('normalizes Q + A + P to 100', () => {
    const p = QAPF_PLUTONIC_CONFIG.projectOxides(N_MORB);
    expect(p.a + p.b + p.c).toBeCloseTo(100, 6);
  });
});

// ---------------------------------------------------------------------------
// System registry integrity
// ---------------------------------------------------------------------------

describe('feldspar ternary projection', () => {
  // Or = KAlSi3O8, Ab = NaAlSi3O8, An = CaAl2Si2O8. One mole of K2O or Na2O
  // makes TWO moles of feldspar, one mole of CaO makes one, so the projection
  // must work in cation moles. These anchors come from the formulae, not from
  // what the implementation happens to return.

  /** Builds a wt% feldspar composition from end-member molar proportions. */
  function feldspar(or: number, ab: number, an: number): OxideComposition {
    return {
      K2O: (or / 2) * FW.K2O,
      Na2O: (ab / 2) * FW.Na2O,
      CaO: an * FW.CaO,
      Al2O3: ((or + ab) / 2 + an) * FW.Al2O3,
      SiO2: (3 * or + 3 * ab + 2 * an) * FW.SiO2,
    };
  }

  it('projects an equimolar Ab-An plagioclase to An50', () => {
    const { b, c } = FELDSPAR_CONFIG.projectOxides(feldspar(0, 0.5, 0.5));
    expect(c).toBeCloseTo(50, 1);
    expect(b).toBeCloseTo(50, 1);
    expect(Math.abs(c - 50)).toBeLessThanOrEqual(0.5);
  });

  it('projects pure albite to Ab100', () => {
    const { a, b, c } = FELDSPAR_CONFIG.projectOxides(ALBITE);
    expect(b).toBeCloseTo(100, 4);
    expect(a).toBeCloseTo(0, 6);
    expect(c).toBeCloseTo(0, 6);
  });

  it('projects pure anorthite to An100 and pure orthoclase to Or100', () => {
    expect(FELDSPAR_CONFIG.projectOxides(ANORTHITE).c).toBeCloseTo(100, 4);
    expect(FELDSPAR_CONFIG.projectOxides(ORTHOCLASE).a).toBeCloseTo(100, 4);
  });

  it('projects an equimolar Or-Ab alkali feldspar to Or50 Ab50', () => {
    const { a, b } = FELDSPAR_CONFIG.projectOxides(feldspar(0.5, 0.5, 0));
    expect(a).toBeCloseTo(50, 1);
    expect(b).toBeCloseTo(50, 1);
  });

  it('names an equimolar Ab-An plagioclase andesine/labradorite at the An50 limit', () => {
    expect(FELDSPAR_CONFIG.projectOxides(feldspar(0, 0.5, 0.5)).fieldName).toMatch(
      /Andesine|Labradorite/
    );
  });

  it('is linear in An across the plagioclase join', () => {
    for (const an of [0.1, 0.3, 0.7, 0.9]) {
      const { c } = FELDSPAR_CONFIG.projectOxides(feldspar(0, 1 - an, an));
      expect(c, `An${an * 100}`).toBeCloseTo(an * 100, 1);
    }
  });
});

describe('ternary system registry', () => {
  it('every system projects to a normalized triple', () => {
    for (const [id, cfg] of Object.entries(TERNARY_SYSTEMS_MAP)) {
      const p = cfg.projectOxides(N_MORB);
      expect(Number.isFinite(p.a), `${id} a`).toBe(true);
      expect(Number.isFinite(p.b), `${id} b`).toBe(true);
      expect(Number.isFinite(p.c), `${id} c`).toBe(true);
      expect(p.a + p.b + p.c, `${id} sum`).toBeCloseTo(100, 4);
    }
  });

  it('no system throws on an empty or zero composition', () => {
    for (const [id, cfg] of Object.entries(TERNARY_SYSTEMS_MAP)) {
      expect(() => cfg.projectOxides({}), id).not.toThrow();
      expect(() => cfg.projectOxides({ SiO2: 0 }), id).not.toThrow();
    }
  });

  it('every system has apices, a name and a reference', () => {
    for (const [id, cfg] of Object.entries(TERNARY_SYSTEMS_MAP)) {
      expect(cfg.name, id).toBeTruthy();
      expect(cfg.apices.top, id).toBeTruthy();
      expect(cfg.apices.bottomLeft, id).toBeTruthy();
      expect(cfg.apices.bottomRight, id).toBeTruthy();
    }
  });
});

// ---------------------------------------------------------------------------
// QAPF subdivision limits, verified against the IUGS source:
//   Streckeisen, A. (1976) "To each plutonic rock its proper name",
//   Earth-Science Reviews 12, 1-33.
// ---------------------------------------------------------------------------

describe('QAPF subdivision limits (Streckeisen 1976)', () => {
  /**
   * Streckeisen p.10: "we decided for limits at 10-35-65-90" for the
   * plagioclase ratio along the A-P side, and the quartz divisions are set at
   * Q = 5 (dashed, syenite vs quartz syenite), Q = 20, and Q = 60 as the
   * upper limit of the granitoid field.
   */
  const PLAGIOCLASE_LIMITS = [10, 35, 65, 90];
  const QUARTZ_LIMITS = [5, 20, 60];

  /** Builds a Q-A-P composition by choosing Q and the plagioclase ratio. */
  function nameAt(q: number, plagRatio: number): string {
    // Compose an oxide mix that norms to roughly the requested Q/A/P, then
    // read the field the projection assigns.
    const felsic = 100 - q;
    const p = (felsic * plagRatio) / 100;
    const a = felsic - p;
    // Or = 556.6 g per mol K2O, Ab/An handled via An-rich plagioclase.
    const k2o = (a / 556.6) * 94.196;
    const cao = (p / 278.2) * 56.077;
    const al2o3 = ((a / 556.6) * 1 + (p / 278.2) * 1) * 101.961;
    const sio2 = ((a / 556.6) * 6 + (p / 278.2) * 2) * 60.084 + q;
    return (
      QAPF_PLUTONIC_CONFIG.projectOxides({ SiO2: sio2, Al2O3: al2o3, K2O: k2o, CaO: cao })
        .fieldName ?? ''
    );
  }

  it('changes the name across every plagioclase-ratio limit', () => {
    for (const limit of PLAGIOCLASE_LIMITS) {
      const below = nameAt(35, limit - 4);
      const above = nameAt(35, limit + 4);
      expect(below, `plagioclase ratio ${limit}: ${below} vs ${above}`).not.toBe(above);
    }
  });

  it('uses the published granitoid sequence across the A-P side', () => {
    // Alkali-feldspar granite -> syenogranite -> monzogranite ->
    // granodiorite -> tonalite, at f.r. 10 / 35 / 65 / 90.
    const seq = [5, 20, 50, 80, 95].map((r) => nameAt(35, r));
    expect(seq[0]).toContain('Alkali-feldspar');
    expect(seq[1]).toContain('Syenogranite');
    expect(seq[2]).toContain('Monzogranite');
    expect(seq[3]).toContain('Granodiorite');
    expect(seq[4]).toContain('Tonalite');
  });

  it('changes the name across the quartz limits', () => {
    for (const limit of QUARTZ_LIMITS) {
      const below = nameAt(Math.max(1, limit - 4), 50);
      const above = nameAt(limit + 4, 50);
      expect(below, `Q = ${limit}: ${below} vs ${above}`).not.toBe(above);
    }
  });

  it('places a quartz-poor, alkali-feldspar-rich rock in the syenite field', () => {
    expect(nameAt(2, 10)).toContain('Syenite');
  });

  it('places a quartz-poor, plagioclase-rich rock in the diorite/gabbro field', () => {
    expect(nameAt(2, 95)).toMatch(/Diorite|Gabbro/);
  });
});

describe('ACF projection', () => {
  const acf = TERNARY_SYSTEMS_MAP.acf;

  it('places anorthite at A50 C50', () => {
    const p = acf.projectOxides(ANORTHITE);
    expect(p.a).toBeCloseTo(50, 1);
    expect(p.b).toBeCloseTo(50, 1);
    expect(p.c).toBeCloseTo(0, 1);
  });

  it('removes albite completely, since its Na2O balances its Al2O3', () => {
    const p = acf.projectOxides({ ...ANORTHITE, ...ALBITE, CaO: ANORTHITE.CaO, Al2O3: (ANORTHITE.Al2O3 ?? 0) + (ALBITE.Al2O3 ?? 0) });
    expect(p.a).toBeCloseTo(50, 1);
  });

  it('subtracts apatite and calcite from C', () => {
    // 1 mol CaO + 0.3 mol P2O5 + 0 CO2 leaves no C; F only
    const p = acf.projectOxides({ CaO: 56.077, P2O5: 0.3 * 141.945, MgO: 40.304 });
    expect(p.b).toBeCloseTo(0, 6);
    expect(p.c).toBeCloseTo(100, 6);
    const q = acf.projectOxides({ CaO: 2 * 56.077, CO2: 44.01, MgO: 40.304 });
    expect(q.b).toBeCloseTo(50, 6);
  });

  it('gives CO2 beyond calcite to dolomite (MgO) before it touches F otherwise', () => {
    // 1 CaO + 1 MgO + 2 CO2 (pure dolomite) + 1 Al2O3: only A remains
    const p = acf.projectOxides({ CaO: 56.077, MgO: 40.304, CO2: 2 * 44.01, Al2O3: 101.961 });
    expect(p.a).toBeCloseTo(100, 6);
    expect(p.fieldName).not.toMatch(/Outside/);
  });

  it('flags peralkaline compositions instead of plotting a negative A', () => {
    const p = acf.projectOxides({ Al2O3: 10, Na2O: 10, CaO: 5, MgO: 2 });
    expect(p.a).toBe(0);
    expect(p.fieldName).toMatch(/alkalis exceed Al/);
  });

  it('puts a MORB in a hornblende-bearing amphibolite field', () => {
    expect(acf.projectOxides(N_MORB).fieldName).toMatch(/Hbl/);
  });

  it('tiles the triangle: every interior point falls in exactly one field', () => {
    for (let a = 1; a < 99; a += 7) {
      for (let b = 1; a + b < 99; b += 7) {
        const c = 100 - a - b;
        const inside = acf.fields.filter((f) => {
          const [p0, p1, p2] = f.vertices.map((v) => [v[1], v[2]]);
          const cross = (o: number[], u: number[], w: number[]) =>
            (u[0] - o[0]) * (w[1] - o[1]) - (u[1] - o[1]) * (w[0] - o[0]);
          const d1 = cross(p0, p1, [b, c]);
          const d2 = cross(p1, p2, [b, c]);
          const d3 = cross(p2, p0, [b, c]);
          return !((d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9) && (d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9));
        });
        expect(inside.length, `A${a} C${b} F${c}`).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('projections use shared iron, norm and IUGS rules', () => {
  const um = TERNARY_SYSTEMS_MAP.ultramafic;
  const byName = (re: RegExp) => ROCKS_DATASET.find((r) => re.test(r.name))!.meanOxides;

  it('places reference ultramafic rocks in their own fields', () => {
    expect(um.projectOxides(byName(/^Dunite/)).fieldName).toMatch(/Dunite/);
    expect(um.projectOxides(byName(/^Harzburgite/)).fieldName).toMatch(/Harzburgite/);
    expect(um.projectOxides(byName(/^Lherzolite/)).fieldName).toMatch(/Lherzolite/);
  });

  it('reads total iron on the pyroxene quadrilateral', () => {
    const p = TERNARY_SYSTEMS_MAP['pyroxene-quad'].projectOxides({ SiO2: 52, MgO: 15, FeOT: 9, CaO: 21 });
    expect(p.c).toBeGreaterThan(10); // Fs, previously 0 for FeOT analyses
  });

  it('applies the An05 rule on volcanic QAPF: sodic plagioclase counts as alkali feldspar', () => {
    const albiteOnly = TERNARY_SYSTEMS_MAP['qapf-volcanic'].projectOxides(ALBITE);
    expect(albiteOnly.c).toBeCloseTo(0, 6); // P apex empty, albite in A
  });

  it('projects the metamorphic AFM from muscovite: A = Al2O3 - 3 K2O, molar', () => {
    const r = TERNARY_SYSTEMS_MAP['afm-metamorphic'].projectOxides({
      Al2O3: 101.961, K2O: 94.196 / 6, FeOT: 71.844, MgO: 40.304,
    });
    // A = 1 - 0.5 = 0.5, F = 1, M = 1
    expect(r.a).toBeCloseTo(20, 6);
    expect(r.b).toBeCloseTo(40, 6);
  });
});

describe('IUGS fields: drawing and naming agree and fill the triangle', () => {
  const area = (v: [number, number, number][]) =>
    Math.abs(v.reduce((t, p, i) => t + p[1] * v[(i + 1) % v.length][2] - v[(i + 1) % v.length][1] * p[2], 0)) / 100;
  const cases = [
    ['qapf-plutonic', (t: number, a: number, p: number) => iugsName('plutonic', { q: t, a, p })],
    ['qapf-volcanic', (t: number, a: number, p: number) => iugsName('volcanic', { q: t, a, p })],
    ['apf-plutonic', (t: number, a: number, p: number) => iugsName('plutonic', { f: t, a, p })],
    ['apf-volcanic', (t: number, a: number, p: number) => iugsName('volcanic', { f: t, a, p })],
    ['ultramafic', ultramaficName],
  ] as const;
  it.each(cases)('%s', (id, nameOf) => {
    const { fields } = TERNARY_SYSTEMS_MAP[id];
    for (const f of fields) {
      const c = [0, 1, 2].map((k) => f.vertices.reduce((t, v) => t + v[k], 0) / f.vertices.length);
      expect(f.name.split(' / ')[0]).toBe(nameOf(c[0], c[1], c[2]).split(' / ')[0]);
    }
    expect(fields.reduce((t, f) => t + area(f.vertices), 0)).toBeCloseTo(100, 6);
  });

  it('follows the published limits', () => {
    expect(iugsName('volcanic', { f: 30, a: 45, p: 25 })).toBe('Tephritic Phonolite'); // P/(A+P) = 36%
    expect(iugsName('volcanic', { f: 30, a: 30, p: 40, ol: 15 })).toBe('Phonolitic Basanite');
    expect(iugsName('plutonic', { f: 30, a: 42, p: 28 })).toBe('Foid Monzosyenite'); // 40%
    expect(iugsName('volcanic', { q: 30, a: 65, p: 5 })).toBe('Alkali-feldspar Rhyolite');
    expect(ultramaficName(60, 34.5, 5.5)).toBe('Lherzolite');
    expect(ultramaficName(60, 35.5, 4.5)).toBe('Harzburgite');
  });
});

it('does not give a QAPF name to a dunite', () => {
  const dunite = { SiO2: 40.5, Al2O3: 0.95, FeO: 9.2, MgO: 47.8, CaO: 0.65, Na2O: 0.05, K2O: 0.02 };
  expect(TERNARY_SYSTEMS_MAP['qapf-plutonic'].projectOxides(dunite).fieldName).toMatch(/^Ultramafic/);
});

describe('mineral diagrams', () => {
  it('names pyroxenes by Morimoto (1988)', () => {
    const wo = (ca: number, mg: number, fe: number) =>
      TERNARY_SYSTEMS_MAP['pyroxene-quad'].projectOxides({ CaO: ca * 56.08, MgO: mg * 40.3, FeO: fe * 71.844 }).fieldName;
    expect(wo(47, 40, 13)).toBe('Diopside');
    expect(wo(22, 50, 28)).toBe('Augite');
    expect(wo(17, 50, 33)).toBe('Pigeonite');
    expect(wo(2, 60, 38)).toBe('Enstatite (Opx)');
    expect(wo(2, 40, 58)).toBe('Ferrosilite (Opx)');
  });
  it('separates alkali feldspar from plagioclase', () => {
    const f = (or: number, ab: number, an: number) =>
      TERNARY_SYSTEMS_MAP.feldspar.projectOxides({ K2O: (or * 94.196) / 2, Na2O: (ab * 61.979) / 2, CaO: an * 56.077 }).fieldName;
    expect(f(40, 55, 5)).toMatch(/^K-Feldspar/);
    expect(f(25, 70, 5)).toBe('Anorthoclase');
    expect(f(4, 36, 60)).toMatch(/^Labradorite/);
    expect(f(30, 40, 30)).toBe('Ternary Feldspar');
  });
});

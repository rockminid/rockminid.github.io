import { describe, expect, it } from 'vitest';
import { AFM_IGNEOUS_CONFIG, afmBoundaryF } from './ternaryCalculations';

/** Even-odd test in (A, M) coordinates. */
function inside(vertices: number[][], a: number, m: number) {
  let hit = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [, ai, mi] = vertices[i];
    const [, aj, mj] = vertices[j];
    if (mi > m !== mj > m && a < ((aj - ai) * (m - mi)) / (mj - mi) + ai) hit = !hit;
  }
  return hit;
}

describe('AFM shaded fields', () => {
  it('cover the triangle once and agree with the Irvine & Baragar equation', () => {
    const [th, ca] = AFM_IGNEOUS_CONFIG.fields;
    for (let m = 1.3; m < 98; m += 2) {
      for (let f = 0.7; f < 99 - m; f += 2) {
        if (Math.abs(f - afmBoundaryF(m)) < 0.5) continue; // on the line
        const a = 100 - f - m;
        const tholeiitic = f > afmBoundaryF(m);
        expect([inside(th.vertices, a, m), inside(ca.vertices, a, m)], `F${f} A${a} M${m}`).toEqual([tholeiitic, !tholeiitic]);
      }
    }
  });
});

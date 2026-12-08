import { describe, it, expect } from 'vitest';
import { matchExportColors } from './exportColors';

describe('matchExportColors', () => {
  it('swaps accents in the modern look and leaves classic untouched', () => {
    const svg = '<circle fill="#F59E0B" stroke="#fbbf24"/><path stroke="#38bdf8"/>';
    expect(matchExportColors(svg, true)).toBe('<circle fill="#007aff" stroke="#007aff"/><path stroke="#30b0c7"/>');
    expect(matchExportColors(svg, false)).toBe(svg);
  });
});

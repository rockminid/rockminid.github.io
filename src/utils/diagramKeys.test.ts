import { describe, expect, it } from 'vitest';
import { nextPointIndex, tabStopId } from './diagramKeys';

describe('diagram keyboard navigation', () => {
  it('moves and wraps with arrows, jumps with Home and End', () => {
    expect(nextPointIndex('ArrowRight', 2, 3)).toBe(0);
    expect(nextPointIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(nextPointIndex('End', 0, 3)).toBe(2);
    expect(nextPointIndex('Tab', 0, 3)).toBeNull();
  });
  it('always leaves one reachable point, even if the selected one is not plotted', () => {
    const pts = [{ id: 'a' }, { id: 'b', isPrimary: true }];
    expect(tabStopId(pts, undefined, 'a')).toBe('a');
    expect(tabStopId(pts, 'gone')).toBe('b');
    expect(tabStopId([{ id: 'a' }], 'gone')).toBe('a');
    expect(tabStopId([])).toBeUndefined();
  });
});

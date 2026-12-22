import { expect, it } from 'vitest';
import { plainColor } from './figureSvg';

it('writes mixed colours in a form drawing programs read', () => {
  expect(plainColor('color(srgb 0.2 0.4 1)')).toBe('rgb(51, 102, 255)');
  expect(plainColor('color(srgb 0 0 0 / 0.5)')).toBe('rgba(0, 0, 0, 0.5)');
  expect(plainColor('rgb(1, 2, 3)')).toBe('rgb(1, 2, 3)');
});

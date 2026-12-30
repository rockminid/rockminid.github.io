import { expect, it } from 'vitest';
import { plainColor, splitPaint } from './figureSvg';

it('writes mixed colours in a form drawing programs read', () => {
  expect(plainColor('color(srgb 0.2 0.4 1)')).toBe('rgb(51, 102, 255)');
  expect(plainColor('color(srgb 0 0 0 / 0.5)')).toBe('rgba(0, 0, 0, 0.5)');
  expect(plainColor('rgb(1, 2, 3)')).toBe('rgb(1, 2, 3)');
});

it('separates a colour from its opacity, because drawing programs paint rgba() solid black', () => {
  expect(splitPaint('rgba(239, 68, 68, 0.08)', '1')).toEqual({ paint: 'rgb(239, 68, 68)', opacity: '0.08' });
  expect(splitPaint('color(srgb 0 0 0 / 0.5)', '0.5')).toEqual({ paint: 'rgb(0, 0, 0)', opacity: '0.25' });
  expect(splitPaint('rgba(0, 0, 0, 0)', '1').paint).toBe('none');
  expect(splitPaint('none', '1')).toEqual({ paint: 'none', opacity: '1' });
});

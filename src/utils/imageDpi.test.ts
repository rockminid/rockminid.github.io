import { expect, it } from 'vitest';
import { withDpi } from './imageDpi';

it('writes 300 dpi into a PNG without touching the rest', () => {
  const png = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
    (c) => c.charCodeAt(0)
  );
  const out = withDpi(png, 300);
  // 300 dpi = 11811 px/m; the CRC is the one zlib.crc32 gives for this chunk.
  expect(Array.from(out.subarray(33, 54), (b) => b.toString(16).padStart(2, '0')).join('')).toBe(
    '000000097048597300002e2300002e230178a53f76'
  );
  expect([...out.subarray(0, 33), ...out.subarray(54)]).toEqual([...png]);
});

it('writes the resolution into a JFIF header', () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  expect([...withDpi(jpg, 600).subarray(13, 18)]).toEqual([1, 2, 88, 2, 88]);
});

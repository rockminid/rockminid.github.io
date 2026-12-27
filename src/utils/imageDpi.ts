/** CRC-32 as PNG chunks use it. */
function crc32(bytes: Uint8Array): number {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

/**
 * Writes the print resolution into a PNG (a pHYs chunk after the 33-byte signature and
 * header) or a JPEG (its JFIF header). A canvas records none, so Word and journal
 * systems take the figure for a screen image. The pixels are not touched.
 */
export function withDpi(image: Uint8Array, dpi: number): Uint8Array {
  if (image[0] === 0x89 && image[1] === 0x50) {
    const chunk = new Uint8Array(21);
    const view = new DataView(chunk.buffer);
    const perMetre = Math.round(dpi / 0.0254);
    view.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
    view.setUint32(8, perMetre);
    view.setUint32(12, perMetre);
    chunk[16] = 1; // unit: metre
    view.setUint32(17, crc32(chunk.subarray(4, 17)));
    const out = new Uint8Array(image.length + chunk.length);
    out.set(image.subarray(0, 33));
    out.set(chunk, 33);
    out.set(image.subarray(33), 33 + chunk.length);
    return out;
  }
  if (image[0] === 0xff && image[1] === 0xd8 && String.fromCharCode(...image.subarray(6, 10)) === 'JFIF') {
    const out = image.slice();
    out[13] = 1; // unit: dots per inch
    new DataView(out.buffer).setUint16(14, dpi);
    new DataView(out.buffer).setUint16(16, dpi);
    return out;
  }
  return image;
}

// TGA decode (RLE + raw, 24/32bpp) and encode (uncompressed 32bpp BGRA).
// iRacing helmet paints are 1024x1024 or 2048x2048 TGA in the paint folder.

export function decodeTGA(buffer) {
  const d = new DataView(buffer);
  const u8 = new Uint8Array(buffer);
  const idLen = d.getUint8(0);
  const cmapType = d.getUint8(1);
  const imgType = d.getUint8(2);
  const cmapLen = d.getUint16(3, true);
  const cmapDepth = d.getUint8(7);
  const width = d.getUint16(12, true);
  const height = d.getUint16(14, true);
  const bpp = d.getUint8(16);
  const desc = d.getUint8(17);
  const topOrigin = (desc & 0x20) !== 0;

  if (![2, 3, 10, 11].includes(imgType)) throw new Error('Unsupported TGA image type ' + imgType);
  if (![8, 24, 32].includes(bpp)) throw new Error('Unsupported TGA depth ' + bpp);

  let p = 18 + idLen + (cmapType ? cmapLen * (cmapDepth >> 3) : 0);
  const bytes = bpp >> 3;
  const px = width * height;
  const out = new Uint8ClampedArray(px * 4);

  const put = (i, b, g, r, a) => { const o = i * 4; out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a; };

  if (imgType === 2 || imgType === 3) {
    for (let i = 0; i < px; i++) {
      if (bytes === 1) { const v = u8[p++]; put(i, v, v, v, 255); }
      else { const b = u8[p], g = u8[p + 1], r = u8[p + 2]; const a = bytes === 4 ? u8[p + 3] : 255; p += bytes; put(i, b, g, r, a); }
    }
  } else {
    let i = 0;
    while (i < px) {
      const hdr = u8[p++];
      const count = (hdr & 0x7f) + 1;
      if (hdr & 0x80) { // RLE packet
        let b, g, r, a;
        if (bytes === 1) { b = g = r = u8[p++]; a = 255; }
        else { b = u8[p]; g = u8[p + 1]; r = u8[p + 2]; a = bytes === 4 ? u8[p + 3] : 255; p += bytes; }
        for (let k = 0; k < count && i < px; k++) put(i++, b, g, r, a);
      } else { // raw packet
        for (let k = 0; k < count && i < px; k++) {
          if (bytes === 1) { const v = u8[p++]; put(i++, v, v, v, 255); }
          else { const b = u8[p], g = u8[p + 1], r = u8[p + 2]; const a = bytes === 4 ? u8[p + 3] : 255; p += bytes; put(i++, b, g, r, a); }
        }
      }
    }
  }

  // TGA default origin is bottom-left; flip unless the top-origin bit is set.
  if (!topOrigin) {
    const row = width * 4;
    const tmp = new Uint8ClampedArray(row);
    for (let y = 0; y < (height >> 1); y++) {
      const a0 = y * row, b0 = (height - 1 - y) * row;
      tmp.set(out.subarray(a0, a0 + row));
      out.copyWithin(a0, b0, b0 + row);
      out.set(tmp, b0);
    }
  }
  return new ImageData(out, width, height);
}

// Uncompressed 32-bit BGRA, top-left origin — iRacing reads this fine and it
// avoids every RLE-encoder edge case.
export function encodeTGA(imageData) {
  const { width: w, height: h, data } = imageData;
  const buf = new ArrayBuffer(18 + w * h * 4);
  const d = new DataView(buf);
  const u8 = new Uint8Array(buf);
  d.setUint8(2, 2);          // uncompressed true-colour
  d.setUint16(12, w, true);
  d.setUint16(14, h, true);
  d.setUint8(16, 32);        // 32 bpp
  d.setUint8(17, 0x28);      // top-left origin, 8 alpha bits
  let p = 18;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    u8[p++] = data[o + 2];
    u8[p++] = data[o + 1];
    u8[p++] = data[o];
    u8[p++] = data[o + 3];
  }
  return buf;
}

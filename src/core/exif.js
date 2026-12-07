/* ==========================================================================
   SPATIA — the one EXIF field the measuring maths needs
   --------------------------------------------------------------------------
   FocalLengthIn35mmFilm (0xA405) from a JPEG. Returns null for anything else;
   callers then fall back to estimating focal from the quad or asking for a
   second scale reference. Never a default.
   ========================================================================== */

/**
 * @param {ArrayBuffer} buffer the JPEG file
 * @returns {number|null} 35mm-equivalent focal length in mm
 */
export function focal35FromJpeg(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;

  let p = 2;
  while (p + 4 <= v.byteLength) {
    const marker = v.getUint16(p);
    const size = v.getUint16(p + 2);
    // APP1 carrying "Exif\0\0"
    if (marker === 0xffe1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) {
      return readTiff(v, p + 10, Math.min(v.byteLength, p + 2 + size));
    }
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null; // image data: no EXIF ahead
    p += 2 + size;
  }
  return null;
}

function readTiff(v, tiff, end) {
  if (tiff + 8 > end) return null;
  const le = v.getUint16(tiff) === 0x4949;
  const u16 = (o) => (o + 2 <= end ? v.getUint16(o, le) : 0);
  const u32 = (o) => (o + 4 <= end ? v.getUint32(o, le) : 0);

  /** Value of a tag in the IFD at `ifd`, or null. */
  const find = (ifd, tag) => {
    const count = u16(ifd);
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12;
      if (entry + 12 > end) return null;
      if (u16(entry) === tag) return u16(entry + 2) === 3 ? u16(entry + 8) : u32(entry + 8);
    }
    return null;
  };

  const exifIfd = find(tiff + u32(tiff + 4), 0x8769);
  if (!exifIfd) return null;
  return find(tiff + exifIfd, 0xa405) || null; // 0 means "unknown" in the spec
}

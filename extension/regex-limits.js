// Bound the deduplicated text sent to the extension, not the number of
// selected videos. Count UTF-8 bytes before sending and again at the boundary.
export const maxPattern = 512;
export const maxTexts = 20000;
export const maxBytes = 4 * 1024 * 1024;

export function fitsSearch(texts) {
  if ((texts.size ?? texts.length) > maxTexts) return false;
  let remaining = maxBytes;
  const encoder = new TextEncoder();
  for (const text of texts) {
    if (text.length > remaining) return false;
    remaining -= encoder.encode(text).byteLength;
    if (remaining < 0) return false;
  }
  return true;
}

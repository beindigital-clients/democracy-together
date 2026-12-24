// PREPARING A KOHOP PHOTOGRAPH, browser-side.
//
// Two reasons, both decided with the client:
//   - PRIVACY. A phone photo carries the place, the time and the device in its
//     metadata (EXIF). Drawing it on a canvas and encoding it again writes a
//     new file WITHOUT any of that. When the browser cannot do it, the photo is
//     refused: sending the original would send the metadata with it.
//   - LOW BANDWIDTH. A 4,000 px photo is brought down to 2,000 px before it
//     leaves, which cuts the upload on a slow connection.
//
// The server judges the result all the same (type from the first bytes, 5 MB):
// this step is a courtesy and a privacy measure, never the only check.
//
// The geometry is a pure function (tested in tests/unit); the drawing, which
// needs a canvas, is merely its application.

import { KOHOP_IMAGE_BOUNDS } from '@convex/lib/kohopImages';

/** The size to draw: the longest side at most `max`, never enlarged. */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } | null {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export type PreparedImage = { blob: Blob; contentType: string };

/**
 * Decodes the photo, shrinks it, and encodes it again without its metadata.
 * A PNG stays a PNG (it may be a diagram or have transparency); everything else
 * becomes a JPEG. Returns `null` when the browser cannot read the file.
 */
export async function prepareImage(file: Blob): Promise<PreparedImage | null> {
  if (typeof createImageBitmap !== 'function') return null;
  let bitmap: ImageBitmap;
  try {
    // `from-image`: the camera's rotation is applied to the pixels, since the
    // orientation tag will not travel with the new file.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  try {
    const size = fitWithin(
      bitmap.width,
      bitmap.height,
      KOHOP_IMAGE_BOUNDS.maxSidePx,
    );
    if (!size) return null;
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const keepPng = file.type === 'image/png';
    if (!keepPng) {
      // JPEG has no transparency: a cut-out would turn black.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size.width, size.height);
    }
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    const contentType = keepPng ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), contentType, 0.88),
    );
    return blob ? { blob, contentType } : null;
  } finally {
    bitmap.close();
  }
}

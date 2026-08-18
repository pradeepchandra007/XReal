import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * Downscale a picked photo before upload.
 *
 * ImagePicker's `quality` option only re-compresses — it does not change
 * dimensions, so a 4032×3024 phone photo still uploads as several megabytes.
 * Resizing is where the real saving is; the codec matters far less.
 *
 * Nothing in the app or on the website renders an image wider than ~1200 px,
 * so anything beyond MAX_EDGE is invisible weight: slower uploads for agents
 * on mobile data, slower listing pages for buyers.
 *
 * On any failure the original URI is returned. An oversized photo is a much
 * better outcome than a listing that cannot be created.
 */

/** Longest edge, in pixels, after resize. */
const MAX_EDGE = 1920;
/** 0.8 is visually indistinguishable at these sizes. */
const COMPRESS = 0.8;

export interface ResizedImage {
  uri: string;
  /** True when the original was returned untouched. */
  skipped: boolean;
}

/**
 * Which dimension to constrain, and to what. Returns null when the image is
 * already small enough to leave alone.
 *
 * Only one dimension is passed to resize() — the library derives the other and
 * preserves the aspect ratio. Passing both would risk rounding the image into
 * a slightly different shape.
 */
export function resizeTarget(
  width: number,
  height: number,
  maxEdge = MAX_EDGE,
): { width: number } | { height: number } | null {
  if (!width || !height) return null;
  if (Math.max(width, height) <= maxEdge) return null;
  return width >= height ? { width: maxEdge } : { height: maxEdge };
}

export async function resizeImage(
  uri: string,
  width?: number,
  height?: number,
): Promise<ResizedImage> {
  try {
    // Dimensions come from the picker asset. Without them we can't tell
    // whether a resize is needed, so leave the photo alone.
    const target = resizeTarget(width ?? 0, height ?? 0);
    if (!target) return { uri, skipped: true };

    const context = ImageManipulator.manipulate(uri).resize(target);
    const rendered = await context.renderAsync();
    const result = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: COMPRESS,
    });

    return { uri: result.uri, skipped: false };
  } catch (err) {
    console.warn('[imageResize] falling back to the original photo:', err);
    return { uri, skipped: true };
  }
}

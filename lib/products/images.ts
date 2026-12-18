export interface ImageTransformOptions {
  width?: number;
  height?: number;
  quality?: number;
  resize?: "cover" | "contain" | "fill";
}

const STORAGE_PUBLIC_SEGMENT = "/storage/v1/object/public/";
const STORAGE_RENDER_SEGMENT = "/storage/v1/render/image/public/";

/**
 * Rewrites a Supabase Storage public object URL to use Supabase Image Transformations
 * so grids and thumbnails never download full-resolution assets.
 */
export function getOptimizedImageUrl(
  url: string | null | undefined,
  options: ImageTransformOptions = {}
): string | null {
  if (!url || typeof url !== "string") return null;

  const trimmed = url.trim();
  if (!trimmed) return null;

  const { width = 400, height, quality = 75, resize = "cover" } = options;

  try {
    const parsed = new URL(trimmed);

    if (parsed.pathname.includes(STORAGE_PUBLIC_SEGMENT)) {
      parsed.pathname = parsed.pathname.replace(
        STORAGE_PUBLIC_SEGMENT,
        STORAGE_RENDER_SEGMENT
      );
      parsed.searchParams.set("width", String(width));
      if (height) parsed.searchParams.set("height", String(height));
      parsed.searchParams.set("quality", String(quality));
      parsed.searchParams.set("resize", resize);
      return parsed.toString();
    }

    if (parsed.pathname.includes(STORAGE_RENDER_SEGMENT)) {
      parsed.searchParams.set("width", String(width));
      if (height) parsed.searchParams.set("height", String(height));
      parsed.searchParams.set("quality", String(quality));
      parsed.searchParams.set("resize", resize);
      return parsed.toString();
    }

    return trimmed;
  } catch {
    return trimmed;
  }
}

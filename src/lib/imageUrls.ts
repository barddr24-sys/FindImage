/**
 * Pure URL helpers safe for both Server & Client components.
 * - Gallery previews use Cloudinary on-the-fly WebP/AVIF optimization (f_auto,q_auto)
 * - Social OG cards use 1200x630 smart-cropped preview
 * - Downloads use the 100% ORIGINAL file with fl_attachment (no compression or resize)
 */

const UPLOAD_SEGMENT = "/image/upload/";

function injectTransform(secureUrl: string, transform: string): string {
  const idx = secureUrl.indexOf(UPLOAD_SEGMENT);
  if (idx === -1) return secureUrl;
  const prefix = secureUrl.slice(0, idx + UPLOAD_SEGMENT.length);
  const rest = secureUrl.slice(idx + UPLOAD_SEGMENT.length);
  return `${prefix}${transform}/${rest}`;
}

export function buildThumbnailUrl(
  secureUrl: string,
  width = 640,
  quality: "good" | "eco" | "auto" = "good"
): string {
  const qParam = quality === "auto" ? "q_auto" : `q_auto:${quality}`;
  return injectTransform(secureUrl, `f_auto,${qParam},w_${width},c_limit`);
}

export function buildResponsiveSrcSet(secureUrl: string): string {
  return [360, 600, 960]
    .map((w) => `${buildThumbnailUrl(secureUrl, w, "good")} ${w}w`)
    .join(", ");
}

export function buildOgImageUrl(secureUrl: string): string {
  return injectTransform(secureUrl, "f_auto,q_auto,w_1200,h_630,c_fill,g_auto");
}

export function sanitizeDownloadFilename(name: string): string {
  // Cloudinary fl_attachment expects URL-safe ASCII filename without extension
  const base = name
    .replace(/\.[^/.]+$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return base || "findimage-original";
}

export function buildOriginalDownloadUrl(
  secureUrl: string,
  filename?: string
): string {
  const safeName = filename ? sanitizeDownloadFilename(filename) : "";
  const flag = safeName ? `fl_attachment:${safeName}` : "fl_attachment";
  return injectTransform(secureUrl, flag);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[unitIndex]}`;
}


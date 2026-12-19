/**
 * Pure URL helpers safe for both Server & Client components.
 * - Gallery previews use Cloudinary on-the-fly WebP/AVIF optimization (f_auto,q_auto)
 * - Social OG cards use 1200x630 smart-cropped preview
 * - Downloads use the 100% ORIGINAL file with fl_attachment (no compression or resize)
 */

const IMAGE_UPLOAD_SEGMENT = "/image/upload/";
const VIDEO_UPLOAD_SEGMENT = "/video/upload/";

function injectTransform(
  secureUrl: string,
  transform: string,
  segment = IMAGE_UPLOAD_SEGMENT
): string {
  const idx = secureUrl.indexOf(segment);
  if (idx === -1) return secureUrl;
  const prefix = secureUrl.slice(0, idx + segment.length);
  const rest = secureUrl.slice(idx + segment.length);
  return `${prefix}${transform}/${rest}`;
}

export function buildThumbnailUrl(
  secureUrl: string,
  width = 640,
  quality: "good" | "eco" | "auto" = "good"
): string {
  const qParam = quality === "auto" ? "q_auto" : `q_auto:${quality}`;
  return injectTransform(
    secureUrl,
    `f_auto,${qParam},w_${width},c_limit`,
    IMAGE_UPLOAD_SEGMENT
  );
}

/**
 * Generates an automatic JPG video poster thumbnail directly from a Cloudinary video URL.
 */
export function buildVideoPosterUrl(secureUrl: string, width = 640): string {
  if (!secureUrl.includes(VIDEO_UPLOAD_SEGMENT)) return secureUrl;
  const withTransform = injectTransform(
    secureUrl,
    `so_auto,f_jpg,q_auto:good,w_${width},c_limit`,
    VIDEO_UPLOAD_SEGMENT
  );
  return withTransform.replace(/\.[a-zA-Z0-9]+(\?.*)?$/, ".jpg$1");
}

export function buildResponsiveSrcSet(secureUrl: string): string {
  return [360, 600, 960]
    .map((w) => `${buildThumbnailUrl(secureUrl, w, "good")} ${w}w`)
    .join(", ");
}

export function buildOgImageUrl(secureUrl: string): string {
  if (secureUrl.includes(VIDEO_UPLOAD_SEGMENT)) {
    return buildVideoPosterUrl(secureUrl, 1200);
  }
  return injectTransform(
    secureUrl,
    "f_auto,q_auto,w_1200,h_630,c_fill,g_auto",
    IMAGE_UPLOAD_SEGMENT
  );
}

export function sanitizeDownloadFilename(name: string): string {
  const base = name
    .replace(/\.[^/.]+$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return base || "findimage-file";
}

export function buildOriginalDownloadUrl(
  secureUrl: string,
  filename?: string,
  resourceType: "image" | "video" | "raw" = "image"
): string {
  if (resourceType === "raw") {
    return secureUrl;
  }
  const safeName = filename ? sanitizeDownloadFilename(filename) : "";
  const flag = safeName ? `fl_attachment:${safeName}` : "fl_attachment";
  const segment =
    resourceType === "video" ? VIDEO_UPLOAD_SEGMENT : IMAGE_UPLOAD_SEGMENT;
  return injectTransform(secureUrl, flag, segment);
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


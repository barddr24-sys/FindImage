export type CloudinaryResourceType = "image" | "video" | "raw";

export type FileCategory =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "document"
  | "archive"
  | "other";

export const MAX_BYTES_BY_RESOURCE: Record<CloudinaryResourceType, number> = {
  image: 10 * 1024 * 1024, // 10 MB (auto-optimized when > 10 MB)
  video: 100 * 1024 * 1024, // 100 MB Cloudinary Free limit for video & audio
  raw: 10 * 1024 * 1024, // 10 MB Cloudinary Free limit (PDF auto-optimized when > 10 MB)
};

const IMAGE_EXTS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
  "bmp",
  "svg",
  "heic",
  "heif",
  "ico",
  "tiff",
  "tif",
]);

const VIDEO_EXTS = new Set([
  "mp4",
  "mov",
  "webm",
  "mkv",
  "avi",
  "m4v",
  "3gp",
  "mpeg",
  "mpg",
]);

const AUDIO_EXTS = new Set([
  "mp3",
  "wav",
  "m4a",
  "ogg",
  "aac",
  "flac",
  "opus",
  "wma",
]);

const DOCUMENT_EXTS = new Set([
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "odt",
  "ods",
  "odp",
  "txt",
  "csv",
  "md",
  "rtf",
  "json",
  "xml",
]);

const ARCHIVE_EXTS = new Set(["zip", "rar", "7z", "tar", "gz", "bz2"]);

export function getExtensionFromFilename(filename: string): string {
  const clean = filename.trim();
  const lastDot = clean.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === clean.length - 1) return "";
  return clean.slice(lastDot + 1).toLowerCase();
}

export function classifyFileMeta(
  filename: string,
  mimeType = ""
): {
  resourceType: CloudinaryResourceType;
  fileCategory: FileCategory;
  format: string;
} {
  const ext = getExtensionFromFilename(filename);
  const mime = mimeType.toLowerCase().trim();

  if (mime === "application/pdf" || ext === "pdf") {
    return { resourceType: "raw", fileCategory: "pdf", format: "pdf" };
  }

  if (mime.startsWith("image/") || IMAGE_EXTS.has(ext)) {
    const fmt =
      ext ||
      mime.split("/")[1]?.replace("jpeg", "jpg").replace("svg+xml", "svg") ||
      "jpg";
    return { resourceType: "image", fileCategory: "image", format: fmt };
  }

  if (mime.startsWith("video/") || VIDEO_EXTS.has(ext)) {
    const fmt = ext || mime.split("/")[1] || "mp4";
    return { resourceType: "video", fileCategory: "video", format: fmt };
  }

  if (mime.startsWith("audio/") || AUDIO_EXTS.has(ext)) {
    const fmt = ext || mime.split("/")[1]?.replace("mpeg", "mp3") || "mp3";
    // Cloudinary stores audio files under resource_type "video"
    return { resourceType: "video", fileCategory: "audio", format: fmt };
  }

  if (DOCUMENT_EXTS.has(ext) || mime.startsWith("text/")) {
    return {
      resourceType: "raw",
      fileCategory: "document",
      format: ext || "txt",
    };
  }

  if (ARCHIVE_EXTS.has(ext)) {
    return {
      resourceType: "raw",
      fileCategory: "archive",
      format: ext || "zip",
    };
  }

  return {
    resourceType: "raw",
    fileCategory: "other",
    format: ext || "bin",
  };
}

export function getFileCategoryLabel(category: FileCategory): string {
  switch (category) {
    case "image":
      return "Ảnh";
    case "video":
      return "Video";
    case "audio":
      return "Âm thanh";
    case "pdf":
      return "PDF";
    case "document":
      return "Tài liệu";
    case "archive":
      return "Tệp nén";
    default:
      return "Tệp khác";
  }
}

export function formatDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "";
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}


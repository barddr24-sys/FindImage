import JSZip from "jszip";
import type { ImageDTO } from "@/lib/types";

export type FileShareResult =
  | { status: "shared"; count: number }
  | { status: "cancelled" }
  | { status: "needs_https"; message: string }
  | { status: "unsupported"; message: string }
  | { status: "error"; message: string };

function mimeFromFormat(format: string, fallbackType?: string): string {
  const f = (format || "").toLowerCase();
  if (f === "jpg" || f === "jpeg") return "image/jpeg";
  if (f === "png") return "image/png";
  if (f === "webp") return "image/webp";
  if (f === "gif") return "image/gif";
  if (f === "avif") return "image/avif";
  if (fallbackType && fallbackType.startsWith("image/")) return fallbackType;
  return "image/jpeg";
}

function sanitizeAsciiBase(raw: string): string {
  return (
    raw
      .replace(/\.[^/.]+$/, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "image"
  );
}

function buildOrderedAsciiFilename(
  image: ImageDTO,
  index: number,
  total: number
): string {
  const ext = (image.format || "jpg").toLowerCase();
  const base = sanitizeAsciiBase(image.originalFilename || image.title || "img");
  if (total <= 1) return `${base}.${ext}`;
  const prefix = String(index + 1).padStart(2, "0");
  return `${prefix}_${base}.${ext}`;
}

export function canBrowserShareFiles(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  return (
    window.isSecureContext &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  );
}

/**
 * Fetches selected original images first, THEN constructs File objects synchronously
 * in strict sequential order with:
 * - Zero-padded ASCII filenames (`01_...`, `02_...`)
 * - Deterministic `lastModified` (image #1 newest, stepping down by 2s) so apps like Zalo
 *   that sort incoming shared media by newest timestamp OR by filename OR by array order
 *   all preserve the exact user-selected sequence.
 */
export async function fetchImagesAsFiles(
  images: ImageDTO[],
  onProgress?: (loaded: number, total: number) => void,
  options?: { reverseOrder?: boolean }
): Promise<File[]> {
  let completed = 0;
  const total = images.length;

  // Step 1: Download all blobs in parallel for speed (keeps iOS user gesture alive)
  const downloaded = await Promise.all(
    images.map(async (image) => {
      const response = await fetch(image.secureUrl, { mode: "cors" });
      if (!response.ok) {
        throw new Error(`Không thể tải file ảnh "${image.title}".`);
      }
      const blob = await response.blob();
      completed += 1;
      onProgress?.(completed, total);
      return { image, blob };
    })
  );

  // Step 2: Build File[] sequentially with deterministic timestamps & ASCII filenames
  const indexed = downloaded.map((entry, origIndex) => ({
    ...entry,
    origIndex,
  }));

  const ordered = options?.reverseOrder ? [...indexed].reverse() : indexed;
  const baseTimestamp = Date.now();

  return ordered.map(({ image, blob, origIndex }) => {
    const mimeType = mimeFromFormat(image.format, blob.type);
    const filename = buildOrderedAsciiFilename(image, origIndex, total);
    const lastModified = baseTimestamp - origIndex * 2000;
    return new File([blob], filename, { type: mimeType, lastModified });
  });
}

/**
 * Triggers native OS photo sharing (sending actual image files, NOT a link).
 */
export async function shareImageFilesDirectly(
  images: ImageDTO[],
  onProgress?: (loaded: number, total: number) => void,
  options?: { reverseOrder?: boolean }
): Promise<FileShareResult> {
  if (images.length === 0) {
    return { status: "error", message: "Vui lòng chọn ít nhất 1 ảnh để gửi." };
  }

  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      status: "unsupported",
      message: "Trình duyệt hiện tại không hỗ trợ gửi file ảnh trực tiếp.",
    };
  }

  if (!window.isSecureContext) {
    return {
      status: "needs_https",
      message:
        "Trình duyệt điện thoại yêu cầu HTTPS (ví dụ link Vercel) để mở bảng gửi thẳng file ảnh sang Zalo. Trên mạng LAN HTTP, bạn hãy dùng nút 'Lưu ảnh' hoặc 'Ghép 1 ảnh' nhé.",
    };
  }

  if (
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function"
  ) {
    return {
      status: "unsupported",
      message:
        "Trình duyệt này chưa hỗ trợ gửi file trực tiếp (hãy mở bằng Safari trên iPhone / Chrome trên Android, hoặc bấm Copy ảnh / Lưu về máy).",
    };
  }

  try {
    const files = await fetchImagesAsFiles(images, onProgress, options);

    if (!navigator.canShare({ files })) {
      return {
        status: "unsupported",
        message:
          "Thiết bị không hỗ trợ gửi cùng lúc số lượng hoặc định dạng ảnh này. Thử gửi từng ảnh hoặc ghép thành 1 ảnh.",
      };
    }

    await navigator.share({ files });

    void Promise.allSettled(
      images.map((img) =>
        fetch(`/api/images/${img.id}/share`, { method: "POST" })
      )
    );

    return { status: "shared", count: files.length };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return { status: "cancelled" };
    }
    if (err instanceof Error && err.name === "NotAllowedError") {
      return {
        status: "error",
        message:
          "Trình duyệt vừa đóng quyền chia sẻ do tải ảnh hơi lâu — bấm lại nút Gửi một lần nữa (ảnh đã lưu tạm nên sẽ mở Zalo ngay).",
      };
    }
    return {
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "Không thể mở bảng gửi ảnh hệ thống.",
    };
  }
}

/**
 * Stitches multiple selected images vertically in strict exact order (1 -> 2 -> 3...)
 * into a single sharp HD JPEG file. Guarantees Zalo NEVER scrambles front/back or multi-page order!
 */
export async function mergeImagesVerticallyToFile(
  images: ImageDTO[],
  outputName = "FindImage-ghep"
): Promise<File> {
  if (images.length === 0) {
    throw new Error("Cần chọn ít nhất 1 ảnh để ghép.");
  }

  // Load all bitmaps in exact order
  const bitmaps = await Promise.all(
    images.map(async (image) => {
      const res = await fetch(image.secureUrl, { mode: "cors" });
      if (!res.ok) {
        throw new Error(`Không tải được ảnh "${image.title}" để ghép.`);
      }
      const blob = await res.blob();
      return createImageBitmap(blob);
    })
  );

  try {
    // Choose a crisp target width (up to 2000px for Zalo HD while staying mobile-memory safe)
    const maxNaturalWidth = Math.max(...bitmaps.map((b) => b.width));
    const targetWidth = Math.min(2000, Math.max(1000, maxNaturalWidth));
    const gap = 20;
    const padding = 20;

    const scaledDimensions = bitmaps.map((bmp) => {
      const scale = targetWidth / bmp.width;
      return {
        bmp,
        width: targetWidth,
        height: Math.round(bmp.height * scale),
      };
    });

    const totalHeight =
      padding * 2 +
      scaledDimensions.reduce((sum, item) => sum + item.height, 0) +
      gap * Math.max(0, scaledDimensions.length - 1);

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth + padding * 2;
    canvas.height = totalHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ ghép ảnh Canvas.");
    }

    // Clean light studio background so certificates/documents look neat
    ctx.fillStyle = "#f4f5f7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let y = padding;
    for (const item of scaledDimensions) {
      ctx.drawImage(item.bmp, padding, y, item.width, item.height);
      y += item.height + gap;
    }

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Không thể xuất file ảnh ghép."));
        },
        "image/jpeg",
        0.92
      );
    });

    const safeName = `${sanitizeAsciiBase(outputName)}.jpg`;
    return new File([jpegBlob], safeName, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    bitmaps.forEach((bmp) => bmp.close());
  }
}

export async function shareOrDownloadMergedImage(
  images: ImageDTO[],
  outputName: string
): Promise<FileShareResult & { downloaded?: boolean }> {
  try {
    const mergedFile = await mergeImagesVerticallyToFile(images, outputName);

    if (
      typeof window !== "undefined" &&
      window.isSecureContext &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [mergedFile] })
    ) {
      await navigator.share({ files: [mergedFile] });
      return { status: "shared", count: 1 };
    }

    // Graceful fallback: save merged HD photo directly to device
    const url = URL.createObjectURL(mergedFile);
    const link = document.createElement("a");
    link.href = url;
    link.download = mergedFile.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    return {
      status: "shared",
      count: 1,
      downloaded: true,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return { status: "cancelled" };
    }
    return {
      status: "error",
      message:
        err instanceof Error ? err.message : "Không thể ghép ảnh gửi đi.",
    };
  }
}

/**
 * Copies the actual image pixels to the system clipboard (as PNG),
 * so users can paste (Ctrl+V / Paste) directly into Zalo PC, Messenger, Word, etc.
 */
export async function copyActualImageToClipboard(
  image: ImageDTO
): Promise<{ ok: boolean; message: string }> {
  if (
    typeof window === "undefined" ||
    !window.isSecureContext ||
    typeof navigator === "undefined" ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === "undefined"
  ) {
    return {
      ok: false,
      message:
        "Copy trực tiếp file ảnh cần kết nối HTTPS (Vercel/localhost) và trình duyệt hỗ trợ Clipboard ảnh.",
    };
  }

  try {
    const response = await fetch(image.secureUrl, { mode: "cors" });
    if (!response.ok) throw new Error("Không tải được dữ liệu ảnh.");
    const blob = await response.blob();

    let pngBlob: Blob;
    if (blob.type === "image/png") {
      pngBlob = blob;
    } else {
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Không khởi tạo được bộ chuyển đổi ảnh.");
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error("Chuyển đổi PNG thất bại."));
        }, "image/png");
      });
    }

    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": pngBlob }),
    ]);

    void fetch(`/api/images/${image.id}/share`, { method: "POST" }).catch(
      () => {}
    );

    return {
      ok: true,
      message:
        "Đã copy ảnh gốc — bạn có thể Dán (Ctrl+V) thẳng vào khung chat Zalo!",
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Không thể copy ảnh vào bộ nhớ tạm.",
    };
  }
}

/**
 * Downloads 1 selected image directly or packages 2+ selected images in exact order into a ZIP file.
 */
export async function downloadSelectedImageFiles(
  images: ImageDTO[],
  zipBaseName: string,
  onProgress?: (percent: number) => void
): Promise<void> {
  if (images.length === 0) return;

  if (images.length === 1) {
    window.location.href = `/api/images/${images[0].id}/download`;
    return;
  }

  const zip = new JSZip();
  const folderInZip = zip.folder(zipBaseName) || zip;

  for (let i = 0; i < images.length; i += 1) {
    const img = images[i];
    const res = await fetch(img.secureUrl, { mode: "cors" });
    if (!res.ok) {
      throw new Error(`Không thể tải ảnh "${img.title}".`);
    }
    const blob = await res.blob();
    const filename = buildOrderedAsciiFilename(img, i, images.length);
    folderInZip.file(filename, blob);
    onProgress?.(Math.round(((i + 1) / images.length) * 100));
  }

  const content = await zip.generateAsync({ type: "blob" });
  const blobUrl = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = `${zipBaseName}.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(blobUrl);
}

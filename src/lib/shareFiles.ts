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
  if (f === "svg") return "image/svg+xml";
  if (f === "pdf") return "application/pdf";
  if (f === "mp4" || f === "m4v") return "video/mp4";
  if (f === "mov") return "video/quicktime";
  if (f === "webm") return "video/webm";
  if (f === "mp3") return "audio/mpeg";
  if (f === "wav") return "audio/wav";
  if (f === "m4a") return "audio/mp4";
  if (f === "ogg") return "audio/ogg";
  if (f === "doc") return "application/msword";
  if (f === "docx")
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (f === "xls") return "application/vnd.ms-excel";
  if (f === "xlsx")
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (f === "ppt") return "application/vnd.ms-powerpoint";
  if (f === "pptx")
    return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  if (f === "txt" || f === "md") return "text/plain";
  if (f === "csv") return "text/csv";
  if (f === "json") return "application/json";
  if (f === "zip") return "application/zip";
  if (f === "rar") return "application/vnd.rar";
  if (f === "7z") return "application/x-7z-compressed";
  if (fallbackType) return fallbackType;
  return "application/octet-stream";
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
function resolveFetchableUrl(image: ImageDTO): string {
  if (image.resourceType === "raw") {
    return `/api/images/${image.id}/preview?mode=blob`;
  }
  return image.secureUrl;
}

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
      const response = await fetch(resolveFetchableUrl(image), {
        mode: image.resourceType === "raw" ? "same-origin" : "cors",
      });
      if (!response.ok) {
        throw new Error(`Không thể tải tệp "${image.title}".`);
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

async function blobToJpegBytes(blob: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Không khởi tạo được Canvas chuyển đổi ảnh.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Chuyển đổi ảnh sang JPEG thất bại."));
        },
        "image/jpeg",
        0.94
      );
    });
    return new Uint8Array(await jpegBlob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

/**
 * Generates a crisp multi-page PDF where Page 1 -> Page 2 -> Page N strictly follow
 * the exact order of `images`. Native JPEG/PNG bytes are embedded directly without re-compression;
 * WebP/AVIF/GIF are converted to high-quality JPEG. Each page fits the image's exact orientation.
 */
export async function buildMultiPagePdfFile(
  images: ImageDTO[],
  outputName = "FindImage-document",
  onProgress?: (current: number, total: number) => void
): Promise<File> {
  if (images.length === 0) {
    throw new Error("Cần chọn ít nhất 1 ảnh để tạo file PDF.");
  }

  const { PDFDocument } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(outputName);
  pdfDoc.setCreator("FindImage");
  pdfDoc.setProducer("FindImage (pdf-lib)");

  for (let i = 0; i < images.length; i += 1) {
    const image = images[i];
    const response = await fetch(image.secureUrl, { mode: "cors" });
    if (!response.ok) {
      throw new Error(`Không thể tải ảnh "${image.title}" để đưa vào PDF.`);
    }

    const blob = await response.blob();
    const mime = mimeFromFormat(image.format, blob.type);

    let embeddedImage;
    try {
      if (mime === "image/jpeg") {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        embeddedImage = await pdfDoc.embedJpg(bytes);
      } else if (mime === "image/png") {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        embeddedImage = await pdfDoc.embedPng(bytes);
      } else {
        const jpegBytes = await blobToJpegBytes(blob);
        embeddedImage = await pdfDoc.embedJpg(jpegBytes);
      }
    } catch {
      // Fallback if a JPEG/PNG has an unusual color profile (e.g. CMYK/progressive edge case)
      const jpegBytes = await blobToJpegBytes(blob);
      embeddedImage = await pdfDoc.embedJpg(jpegBytes);
    }

    // Scale page cleanly to A4-scale long edge (~842 pt) matching exact image aspect ratio
    const maxEdgePt = 842;
    const scale = maxEdgePt / Math.max(embeddedImage.width, embeddedImage.height);
    const pageWidth = Math.max(100, Math.round(embeddedImage.width * scale));
    const pageHeight = Math.max(100, Math.round(embeddedImage.height * scale));

    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    page.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
    });

    onProgress?.(i + 1, images.length);
  }

  const pdfBytes = await pdfDoc.save();
  const safeName = `${sanitizeAsciiBase(outputName)}.pdf`;
  const pdfBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;

  return new File([pdfBuffer], safeName, {
    type: "application/pdf",
    lastModified: Date.now(),
  });
}

/**
 * Exports selected/folder images into 1 ordered multi-page PDF and either:
 * - Shares directly via OS Share Sheet (Zalo, Messenger, AirDrop, Mail) on supported HTTPS devices
 * - Or downloads the `.pdf` file cleanly to the device.
 */
export async function shareOrDownloadPdf(
  images: ImageDTO[],
  outputName: string,
  options?: {
    forceDownload?: boolean;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<FileShareResult & { downloaded?: boolean; filename?: string }> {
  try {
    const pdfFile = await buildMultiPagePdfFile(
      images,
      outputName,
      options?.onProgress
    );

    if (
      !options?.forceDownload &&
      typeof window !== "undefined" &&
      window.isSecureContext &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [pdfFile] })
    ) {
      await navigator.share({ files: [pdfFile] });
      void Promise.allSettled(
        images.map((img) =>
          fetch(`/api/images/${img.id}/share`, { method: "POST" })
        )
      );
      return { status: "shared", count: images.length, filename: pdfFile.name };
    }

    // Download the crisp multi-page PDF directly to disk
    const url = URL.createObjectURL(pdfFile);
    const link = document.createElement("a");
    link.href = url;
    link.download = pdfFile.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    return {
      status: "shared",
      count: images.length,
      downloaded: true,
      filename: pdfFile.name,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return { status: "cancelled" };
    }
    if (err instanceof Error && err.name === "NotAllowedError") {
      return {
        status: "error",
        message:
          "Trình duyệt vừa đóng hộp thoại chia sẻ do tạo PDF hơi lâu — bấm lại nút Gửi PDF một lần nữa nhé.",
      };
    }
    return {
      status: "error",
      message:
        err instanceof Error ? err.message : "Không thể tạo file PDF nhiều trang.",
    };
  }
}

async function fetchImageAsPngBlob(secureUrl: string): Promise<Blob> {
  const response = await fetch(secureUrl, { mode: "cors" });
  if (!response.ok) throw new Error("Không tải được dữ liệu ảnh.");
  const blob = await response.blob();

  if (blob.type === "image/png") {
    return blob;
  }

  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Không khởi tạo được bộ chuyển đổi ảnh.");
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error("Chuyển đổi PNG thất bại."));
      }, "image/png");
    });
  } finally {
    bitmap.close();
  }
}

async function mergeImagesVerticallyToPngBlob(images: ImageDTO[]): Promise<Blob> {
  const bitmaps = await Promise.all(
    images.map(async (image) => {
      const res = await fetch(image.secureUrl, { mode: "cors" });
      if (!res.ok) throw new Error(`Không tải được ảnh "${image.title}".`);
      const blob = await res.blob();
      return createImageBitmap(blob);
    })
  );

  try {
    const maxNaturalWidth = Math.max(...bitmaps.map((b) => b.width));
    const targetWidth = Math.min(1800, Math.max(1000, maxNaturalWidth));
    const gap = 20;
    const padding = 20;

    const scaled = bitmaps.map((bmp) => {
      const scale = targetWidth / bmp.width;
      return {
        bmp,
        width: targetWidth,
        height: Math.round(bmp.height * scale),
      };
    });

    const totalHeight =
      padding * 2 +
      scaled.reduce((sum, item) => sum + item.height, 0) +
      gap * Math.max(0, scaled.length - 1);

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth + padding * 2;
    canvas.height = totalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Không khởi tạo được Canvas.");

    ctx.fillStyle = "#f4f5f7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let y = padding;
    for (const item of scaled) {
      ctx.drawImage(item.bmp, padding, y, item.width, item.height);
      y += item.height + gap;
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error("Không xuất được ảnh ghép PNG."));
      }, "image/png");
    });
  } finally {
    bitmaps.forEach((bmp) => bmp.close());
  }
}

/**
 * Copies the actual image pixels to the system clipboard (as PNG) using a Promise-backed
 * ClipboardItem so it preserves the synchronous user gesture on Safari (iOS/macOS), Chrome, and Edge.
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
        "Sao chép trực tiếp ảnh cần kết nối HTTPS (Vercel) hoặc localhost. Trên HTTP LAN, hãy mở qua localhost hoặc bản deploy Vercel.",
    };
  }

  try {
    // Pass Promise<Blob> directly inside ClipboardItem so Safari doesn't expire the click gesture
    const pngPromise = fetchImageAsPngBlob(image.secureUrl);
    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": pngPromise }),
    ]);

    void fetch(`/api/images/${image.id}/share`, { method: "POST" }).catch(
      () => {}
    );

    return {
      ok: true,
      message:
        `Đã sao chép ảnh "${image.title}" — bấm Dán (Ctrl+V) thẳng vào Zalo / Messenger / Word!`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Không thể sao chép ảnh vào bộ nhớ tạm.",
    };
  }
}

/**
 * Stitches multiple selected images vertically in exact order (1 -> 2 -> ...)
 * and copies the combined HD image directly to clipboard so you can Ctrl+V straight into Zalo!
 */
export async function copyMergedImagesToClipboard(
  images: ImageDTO[]
): Promise<{ ok: boolean; message: string }> {
  if (images.length === 0) {
    return { ok: false, message: "Chưa chọn ảnh nào để sao chép." };
  }
  if (images.length === 1) {
    return copyActualImageToClipboard(images[0]);
  }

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
        "Sao chép ảnh ghép cần kết nối HTTPS (Vercel) hoặc localhost.",
    };
  }

  try {
    const pngPromise = mergeImagesVerticallyToPngBlob(images);
    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": pngPromise }),
    ]);

    void Promise.allSettled(
      images.map((img) =>
        fetch(`/api/images/${img.id}/share`, { method: "POST" })
      )
    );

    return {
      ok: true,
      message: `Đã sao chép ảnh ghép ${images.length} ảnh đúng thứ tự — bấm Dán (Ctrl+V) thẳng vào Zalo!`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Không thể sao chép ảnh ghép vào bộ nhớ tạm.",
    };
  }
}

/**
 * Extracts pasted image File(s) from a browser ClipboardEvent (`paste` / Ctrl+V).
 */
export function extractImagesFromClipboardEvent(
  event: ClipboardEvent
): File[] {
  const items = event.clipboardData?.items;
  if (!items) return [];

  const nowTag = new Date()
    .toTimeString()
    .slice(0, 8)
    .replace(/:/g, "");
  const files: File[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const rawFile = item.getAsFile();
      if (!rawFile) continue;
      const ext = rawFile.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
      const hasUsefulName =
        rawFile.name &&
        rawFile.name !== "image.png" &&
        rawFile.name !== "image.jpg";
      const name = hasUsefulName
        ? rawFile.name
        : `Anh-dan-${nowTag}-${files.length + 1}.${ext}`;
      files.push(
        new File([rawFile], name, {
          type: rawFile.type || `image/${ext}`,
          lastModified: Date.now() + files.length,
        })
      );
    }
  }

  return files;
}

/**
 * Reads image(s) from the system clipboard via the Async Clipboard API (`navigator.clipboard.read()`),
 * enabling a 1-tap "Dán ảnh" button on mobile and desktop browsers.
 */
export async function readImagesFromSystemClipboard(): Promise<{
  files: File[];
  error?: string;
}> {
  if (
    typeof window === "undefined" ||
    !window.isSecureContext ||
    typeof navigator === "undefined" ||
    !navigator.clipboard?.read
  ) {
    return {
      files: [],
      error:
        "Nút Dán ảnh trực tiếp cần HTTPS (Vercel) hoặc localhost — trên máy tính bạn vẫn có thể bấm Ctrl+V trực tiếp!",
    };
  }

  try {
    const clipboardItems = await navigator.clipboard.read();
    const files: File[] = [];
    const nowTag = new Date()
      .toTimeString()
      .slice(0, 8)
      .replace(/:/g, "");

    for (const item of clipboardItems) {
      const imageType = item.types.find((t) => t.startsWith("image/"));
      if (!imageType) continue;
      const blob = await item.getType(imageType);
      const ext = imageType.split("/")[1]?.replace("jpeg", "jpg") || "png";
      files.push(
        new File([blob], `Anh-dan-${nowTag}-${files.length + 1}.${ext}`, {
          type: imageType,
          lastModified: Date.now() + files.length,
        })
      );
    }

    if (files.length === 0) {
      return {
        files: [],
        error: "Không có ảnh nào trong bộ nhớ tạm (Clipboard).",
      };
    }

    return { files };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "NotAllowedError") {
      return {
        files: [],
        error:
          "Trình duyệt chưa cấp quyền đọc Clipboard — hãy chọn Cho phép (Allow) hoặc bấm Ctrl+V trực tiếp.",
      };
    }
    return {
      files: [],
      error:
        err instanceof Error
          ? err.message
          : "Không đọc được ảnh từ Clipboard.",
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

  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const folderInZip = zip.folder(zipBaseName) || zip;

  for (let i = 0; i < images.length; i += 1) {
    const img = images[i];
    const res = await fetch(resolveFetchableUrl(img), {
      mode: img.resourceType === "raw" ? "same-origin" : "cors",
    });
    if (!res.ok) {
      throw new Error(`Không thể tải tệp "${img.title}".`);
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

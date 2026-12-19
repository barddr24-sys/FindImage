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

function buildOrderedFilename(
  image: ImageDTO,
  index: number,
  total: number
): string {
  const ext = (image.format || "jpg").toLowerCase();
  const rawName = (image.originalFilename || image.title || "image").trim();
  const withExt = rawName.includes(".") ? rawName : `${rawName}.${ext}`;
  if (total <= 1) return withExt;
  const prefix = String(index + 1).padStart(2, "0");
  return `${prefix}_${withExt}`;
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
 * Fetches selected original images in parallel and converts them into native File objects
 * preserving exact selection order so OS Share Sheet (Zalo, Messenger, AirDrop) treats them
 * identically to photos picked from the device gallery.
 */
export async function fetchImagesAsFiles(
  images: ImageDTO[],
  onProgress?: (loaded: number, total: number) => void
): Promise<File[]> {
  let completed = 0;
  const total = images.length;

  const files = await Promise.all(
    images.map(async (image, index) => {
      const response = await fetch(image.secureUrl, { mode: "cors" });
      if (!response.ok) {
        throw new Error(`Không thể tải file ảnh "${image.title}".`);
      }
      const blob = await response.blob();
      const mimeType = mimeFromFormat(image.format, blob.type);
      const filename = buildOrderedFilename(image, index, total);
      completed += 1;
      onProgress?.(completed, total);
      return new File([blob], filename, { type: mimeType });
    })
  );

  return files;
}

/**
 * Triggers native OS photo sharing (sending actual image files, NOT a link).
 * Passing ONLY `{ files }` ensures Zalo / Messenger / iOS Share Sheet send them as real photo messages.
 */
export async function shareImageFilesDirectly(
  images: ImageDTO[],
  onProgress?: (loaded: number, total: number) => void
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
        "Trình duyệt điện thoại yêu cầu HTTPS (ví dụ link Vercel) để mở bảng gửi thẳng file ảnh sang Zalo. Trên mạng LAN HTTP, bạn hãy dùng nút 'Tải ảnh' hoặc 'Copy ảnh' nhé.",
    };
  }

  if (
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function"
  ) {
    return {
      status: "unsupported",
      message:
        "Trình duyệt này chưa hỗ trợ gửi file trực tiếp (hãy mở bằng Safari trên iPhone / Chrome trên Android, hoặc bấm Copy ảnh / Tải ảnh về máy).",
    };
  }

  try {
    const files = await fetchImagesAsFiles(images, onProgress);

    if (!navigator.canShare({ files })) {
      return {
        status: "unsupported",
        message:
          "Thiết bị không hỗ trợ gửi cùng lúc số lượng hoặc định dạng ảnh này. Thử chọn ít ảnh hơn hoặc tải về máy.",
      };
    }

    // Pass ONLY { files } so Zalo/Messenger treat this as real photo attachments rather than a URL link
    await navigator.share({ files });

    // Track shares non-blockingly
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
          "Trình duyệt chặn hộp thoại chia sẻ do thời gian tải ảnh lâu — hãy bấm lại nút Gửi ảnh một lần nữa (ảnh đã được cache sẵn nên sẽ mở ngay).",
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

    // ClipboardItem reliably accepts image/png across Chrome, Safari, Edge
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
      message: "Đã copy ảnh gốc — bạn có thể Dán (Ctrl+V) thẳng vào khung chat Zalo!",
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
    const filename = buildOrderedFilename(img, i, images.length);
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


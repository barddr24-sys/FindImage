export const CLOUDINARY_MAX_BYTES = 10 * 1024 * 1024; // 10 MB exact Cloudinary Free limit
// Target just under 10 MB so Cloudinary never rejects due to multipart/header overhead
const SAFE_TARGET_BYTES = Math.floor(9.85 * 1024 * 1024);

export interface OptimizeImageResult {
  file: File;
  optimized: boolean;
  originalBytes: number;
  finalBytes: number;
  qualityUsed?: number;
  width?: number;
  height?: number;
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Trình duyệt không thể nén ảnh bằng Canvas."));
      },
      "image/jpeg",
      quality
    );
  });
}

function replaceExtensionWithJpg(filename: string): string {
  if (/\.[^/.]+$/.test(filename)) {
    return filename.replace(/\.[^/.]+$/, ".jpg");
  }
  return `${filename}.jpg`;
}

/**
 * Keeps images <= 10 MB 100% untouched.
 * For images > 10 MB, uses binary search on JPEG quality (preserving 100% original resolution first)
 * to land as close to ~9.85 MB as possible without exceeding Cloudinary's 10 MB limit.
 * Only scales dimensions gently if even moderate quality at full resolution still exceeds 9.85 MB.
 */
export async function ensureImageWithinLimit(
  file: File,
  maxBytes = CLOUDINARY_MAX_BYTES
): Promise<OptimizeImageResult> {
  if (file.size <= maxBytes) {
    return {
      file,
      optimized: false,
      originalBytes: file.size,
      finalBytes: file.size,
    };
  }

  const targetBytes = Math.min(SAFE_TARGET_BYTES, Math.floor(maxBytes * 0.985));

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      "Trình duyệt không giải mã được định dạng ảnh này để tự động giảm dung lượng về dưới 10 MB."
    );
  }

  try {
    let width = bitmap.width;
    let height = bitmap.height;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ Canvas 2D để nén ảnh.");
    }

    const drawToCanvas = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, w, h);
    };

    // Binary search helper: finds the HIGHEST quality in [minQ, maxQ] whose size <= targetBytes
    const searchBestQuality = async (
      minQ: number,
      maxQ: number,
      iterations = 7
    ): Promise<{ blob: Blob; quality: number } | null> => {
      // Quick check at maxQ first (many huge PNG scans immediately drop under 9.85 MB at q=0.97!)
      const maxBlob = await canvasToJpegBlob(canvas, maxQ);
      if (maxBlob.size <= targetBytes) {
        return { blob: maxBlob, quality: maxQ };
      }

      // Check floor minQ
      const minBlob = await canvasToJpegBlob(canvas, minQ);
      if (minBlob.size > targetBytes) {
        return null;
      }

      let low = minQ;
      let high = maxQ;
      let best: { blob: Blob; quality: number } = {
        blob: minBlob,
        quality: minQ,
      };

      for (let i = 0; i < iterations; i += 1) {
        const mid = Number(((low + high) / 2).toFixed(3));
        const blob = await canvasToJpegBlob(canvas, mid);
        if (blob.size <= targetBytes) {
          best = { blob, quality: mid };
          low = mid;
        } else {
          high = mid;
        }
        // Stop early if already within 94%–100% of target (maximally sharp!)
        if (best.blob.size >= targetBytes * 0.94) {
          break;
        }
      }

      return best;
    };

    // Phase 1: Keep 100% original resolution, binary search quality 0.65 -> 0.97
    drawToCanvas(width, height);
    let result = await searchBestQuality(0.65, 0.97, 7);

    // Phase 2: If still > 9.85 MB (e.g. ultra-high-res 50–100 MP image), scale gently & re-search
    let resizeAttempts = 0;
    while (!result && resizeAttempts < 4) {
      resizeAttempts += 1;
      const probeBlob = await canvasToJpegBlob(canvas, 0.78);
      const ratio = Math.min(
        0.88,
        Math.max(0.45, Math.sqrt((targetBytes / probeBlob.size) * 0.92))
      );
      width = Math.max(800, Math.round(width * ratio));
      height = Math.max(800, Math.round(height * ratio));
      drawToCanvas(width, height);
      result = await searchBestQuality(0.68, 0.95, 6);
    }

    // Final safety fallback if an extreme image is still slightly over
    if (!result) {
      const fallbackBlob = await canvasToJpegBlob(canvas, 0.55);
      if (fallbackBlob.size > maxBytes) {
        throw new Error(
          `Không thể giảm ảnh xuống dưới 10 MB (hiện vẫn còn ${(
            fallbackBlob.size /
            (1024 * 1024)
          ).toFixed(2)} MB).`
        );
      }
      result = { blob: fallbackBlob, quality: 0.55 };
    }

    const optimizedFile = new File(
      [result.blob],
      replaceExtensionWithJpg(file.name),
      {
        type: "image/jpeg",
        lastModified: file.lastModified || Date.now(),
      }
    );

    return {
      file: optimizedFile,
      optimized: true,
      originalBytes: file.size,
      finalBytes: optimizedFile.size,
      qualityUsed: result.quality,
      width,
      height,
    };
  } finally {
    bitmap.close();
  }
}


import { CLOUDINARY_MAX_BYTES } from "@/lib/imageCompressor";

// Target just under 10 MB so Cloudinary never rejects due to multipart/header overhead
const SAFE_PDF_TARGET_BYTES = Math.floor(9.85 * 1024 * 1024);
// Skip lossless-only repack when input is vastly larger than 10 MB (saves memory/time)
const LOSSLESS_MAX_INPUT_BYTES = 40 * 1024 * 1024;
// Keep individual rendered page canvases mobile-memory safe (Safari cap is ~16.7 MP)
const MAX_CANVAS_EDGE_PX = 2600;
const MAX_CANVAS_AREA_PX = 10_000_000;

export interface PdfOptimizationProgress {
  stage: "lossless" | "calibrating" | "compressing" | "finalizing";
  percent: number;
  message: string;
  currentPage?: number;
  totalPages?: number;
}

export interface OptimizePdfResult {
  file: File;
  optimized: boolean;
  strategy: "none" | "lossless" | "rasterized";
  originalBytes: number;
  finalBytes: number;
  pageCount?: number;
  qualityUsed?: number;
  scaleUsed?: number;
}

function ensurePdfExtension(filename: string): string {
  const trimmed = filename.trim() || "document.pdf";
  if (/\.pdf$/i.test(trimmed)) return trimmed;
  if (/\.[^/.]+$/.test(trimmed)) {
    return trimmed.replace(/\.[^/.]+$/, ".pdf");
  }
  return `${trimmed}.pdf`;
}

function uint8ArrayToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Trình duyệt không thể nén trang PDF bằng Canvas."));
      },
      "image/jpeg",
      quality
    );
  });
}

function computeSafeRenderScale(
  widthPt: number,
  heightPt: number,
  desiredScale: number
): number {
  const maxEdgePt = Math.max(1, widthPt, heightPt);
  let safeScale = desiredScale;

  if (maxEdgePt * safeScale > MAX_CANVAS_EDGE_PX) {
    safeScale = MAX_CANVAS_EDGE_PX / maxEdgePt;
  }

  const area = Math.max(1, widthPt * heightPt);
  if (area * safeScale * safeScale > MAX_CANVAS_AREA_PX) {
    safeScale = Math.min(safeScale, Math.sqrt(MAX_CANVAS_AREA_PX / area));
  }

  return Math.max(0.25, safeScale);
}

function pickSamplePageNumbers(numPages: number, maxSamples = 4): number[] {
  if (numPages <= maxSamples) {
    return Array.from({ length: numPages }, (_, i) => i + 1);
  }
  const indices = new Set<number>([1, numPages]);
  for (let i = 1; i < maxSamples - 1; i += 1) {
    const pageNum = Math.round(1 + ((numPages - 1) * i) / (maxSamples - 1));
    indices.add(Math.min(numPages, Math.max(1, pageNum)));
  }
  return Array.from(indices).sort((a, b) => a - b);
}

function chooseInitialScale(avgPageBudget: number): number {
  if (avgPageBudget >= 800_000) return 2.4; // ~173 DPI for short PDFs
  if (avgPageBudget >= 350_000) return 2.0; // ~144 DPI
  if (avgPageBudget >= 150_000) return 1.65; // ~119 DPI
  if (avgPageBudget >= 75_000) return 1.35; // ~97 DPI
  if (avgPageBudget >= 35_000) return 1.05; // ~76 DPI
  return 0.8; // ~58 DPI for very long PDFs
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function renderPdfPageToCanvas(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfDoc: any,
  pageNumber: number,
  desiredScale: number,
  canvas: HTMLCanvasElement
): Promise<{ widthPt: number; heightPt: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const safeScale = computeSafeRenderScale(
      baseViewport.width,
      baseViewport.height,
      desiredScale
    );
    const viewport = page.getViewport({ scale: safeScale });

    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ Canvas 2D để nén PDF.");
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({
      canvas,
      canvasContext: ctx,
      viewport,
      background: "#ffffff",
    });
    await renderTask.promise;

    return {
      widthPt: Math.max(1, baseViewport.width),
      heightPt: Math.max(1, baseViewport.height),
    };
  } finally {
    try {
      page.cleanup?.();
    } catch {
      // ignore cleanup error
    }
  }
}

async function encodeCanvasWithinCap(
  canvas: HTMLCanvasElement,
  preferredQuality: number,
  minQuality: number,
  pageCapBytes: number
): Promise<{ blob: Blob; quality: number }> {
  const initialBlob = await canvasToJpegBlob(canvas, preferredQuality);
  if (initialBlob.size <= pageCapBytes) {
    return { blob: initialBlob, quality: preferredQuality };
  }

  const floorBlob = await canvasToJpegBlob(canvas, minQuality);
  if (floorBlob.size <= pageCapBytes) {
    let low = minQuality;
    let high = preferredQuality;
    let best = { blob: floorBlob, quality: minQuality };

    for (let i = 0; i < 5; i += 1) {
      const mid = Number(((low + high) / 2).toFixed(3));
      const candidate = await canvasToJpegBlob(canvas, mid);
      if (candidate.size <= pageCapBytes) {
        best = { blob: candidate, quality: mid };
        low = mid;
      } else {
        high = mid;
      }
      if (best.blob.size >= pageCapBytes * 0.9) break;
    }

    return best;
  }

  // Page is unusually dense even at floor quality: gently downscale this single page
  const ratio = Math.min(
    0.85,
    Math.max(0.4, Math.sqrt((pageCapBytes / floorBlob.size) * 0.9))
  );
  const scaledCanvas = document.createElement("canvas");
  scaledCanvas.width = Math.max(240, Math.round(canvas.width * ratio));
  scaledCanvas.height = Math.max(240, Math.round(canvas.height * ratio));
  const scaledCtx = scaledCanvas.getContext("2d");

  if (!scaledCtx) {
    return { blob: floorBlob, quality: minQuality };
  }

  try {
    scaledCtx.fillStyle = "#ffffff";
    scaledCtx.fillRect(0, 0, scaledCanvas.width, scaledCanvas.height);
    scaledCtx.imageSmoothingEnabled = true;
    scaledCtx.imageSmoothingQuality = "high";
    scaledCtx.drawImage(
      canvas,
      0,
      0,
      scaledCanvas.width,
      scaledCanvas.height
    );

    const downscaledQ = Math.max(minQuality, 0.55);
    const downscaledBlob = await canvasToJpegBlob(scaledCanvas, downscaledQ);
    if (downscaledBlob.size <= pageCapBytes) {
      return { blob: downscaledBlob, quality: downscaledQ };
    }
    const tightBlob = await canvasToJpegBlob(scaledCanvas, minQuality);
    return { blob: tightBlob, quality: minQuality };
  } finally {
    scaledCanvas.width = 0;
    scaledCanvas.height = 0;
  }
}

async function tryLosslessRepack(
  sourceBytes: Uint8Array,
  targetBytes: number
): Promise<{ bytes: Uint8Array; pageCount: number } | null> {
  try {
    const { PDFDocument } = await import("pdf-lib");
    const srcDoc = await PDFDocument.load(sourceBytes, {
      updateMetadata: false,
    });
    const pageCount = srcDoc.getPageCount();
    if (pageCount === 0) return null;

    // Copy pages into a fresh PDFDocument to drop orphaned/incremental revision objects
    const cleanDoc = await PDFDocument.create();
    const title = srcDoc.getTitle();
    const author = srcDoc.getAuthor();
    const subject = srcDoc.getSubject();
    if (title) cleanDoc.setTitle(title);
    if (author) cleanDoc.setAuthor(author);
    if (subject) cleanDoc.setSubject(subject);

    const copiedPages = await cleanDoc.copyPages(
      srcDoc,
      srcDoc.getPageIndices()
    );
    for (const p of copiedPages) {
      cleanDoc.addPage(p);
    }

    const repackedBytes = await cleanDoc.save({
      useObjectStreams: true,
      addDefaultPage: false,
    });

    if (repackedBytes.byteLength <= targetBytes) {
      return { bytes: repackedBytes, pageCount };
    }
    return null;
  } catch {
    // Some PDFs have non-standard structures or restrictions that pdf-lib cannot rewrite losslessly
    return null;
  }
}

async function calibrateScaleAndQuality(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfDoc: any,
  numPages: number,
  imageBudgetBytes: number,
  initialScale: number,
  minQuality: number,
  maxQuality: number
): Promise<{ scale: number; quality: number }> {
  const samplePages = pickSamplePageNumbers(numPages, 4);
  const sampleTargetTotal = imageBudgetBytes * 0.94;

  let scale = initialScale;
  const maxScaleSteps = 4;

  for (let step = 0; step < maxScaleSteps; step += 1) {
    const canvases: HTMLCanvasElement[] = [];
    try {
      for (const pageNum of samplePages) {
        const c = document.createElement("canvas");
        await renderPdfPageToCanvas(pdfDoc, pageNum, scale, c);
        canvases.push(c);
      }

      const estimateTotalAtQuality = async (q: number): Promise<number> => {
        let sum = 0;
        for (const c of canvases) {
          const b = await canvasToJpegBlob(c, q);
          sum += b.size;
        }
        return (sum / canvases.length) * numPages;
      };

      const maxEstimate = await estimateTotalAtQuality(maxQuality);
      if (maxEstimate <= sampleTargetTotal) {
        return { scale, quality: maxQuality };
      }

      const minEstimate = await estimateTotalAtQuality(minQuality);
      if (minEstimate <= sampleTargetTotal) {
        let low = minQuality;
        let high = maxQuality;
        let bestQ = minQuality;

        for (let i = 0; i < 6; i += 1) {
          const mid = Number(((low + high) / 2).toFixed(3));
          const est = await estimateTotalAtQuality(mid);
          if (est <= sampleTargetTotal) {
            bestQ = mid;
            low = mid;
            if (est >= sampleTargetTotal * 0.93) break;
          } else {
            high = mid;
          }
        }
        return { scale, quality: bestQ };
      }

      // Even at minQuality, sample pages exceed budget -> lower render scale proportionally
      const ratio = Math.min(
        0.84,
        Math.max(0.45, Math.sqrt((sampleTargetTotal / minEstimate) * 0.9))
      );
      scale = Math.max(0.4, Number((scale * ratio).toFixed(2)));
    } finally {
      for (const c of canvases) {
        c.width = 0;
        c.height = 0;
      }
    }
  }

  return { scale, quality: minQuality };
}

async function buildCompressedPdfPass(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfDoc: any,
  numPages: number,
  scale: number,
  targetQuality: number,
  minQuality: number,
  imageBudgetBytes: number,
  onProgress?: (progress: PdfOptimizationProgress) => void
): Promise<{ bytes: Uint8Array; avgQuality: number }> {
  const { PDFDocument } = await import("pdf-lib");
  const outDoc = await PDFDocument.create();
  outDoc.setCreator("FindImage");
  outDoc.setProducer("FindImage PDF Optimizer");

  const canvas = document.createElement("canvas");
  let usedImageBytes = 0;
  let qualitySum = 0;
  const avgPageBudget = imageBudgetBytes / numPages;
  const minPerPageReserve = Math.min(8_000, Math.floor(avgPageBudget * 0.25));

  try {
    for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
      const { widthPt, heightPt } = await renderPdfPageToCanvas(
        pdfDoc,
        pageNumber,
        scale,
        canvas
      );

      const remainingPages = numPages - pageNumber + 1;
      const remainingBudget = Math.max(
        minPerPageReserve,
        imageBudgetBytes - usedImageBytes
      );
      const fairShare = remainingBudget / remainingPages;
      const hardMaxForPage = Math.max(
        minPerPageReserve,
        remainingBudget - (remainingPages - 1) * minPerPageReserve
      );
      const pageCap =
        remainingPages === 1
          ? hardMaxForPage
          : Math.min(hardMaxForPage, fairShare * 1.4);

      const encoded = await encodeCanvasWithinCap(
        canvas,
        targetQuality,
        minQuality,
        pageCap
      );
      const jpegBytes = new Uint8Array(await encoded.blob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpegBytes);

      const page = outDoc.addPage([widthPt, heightPt]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: widthPt,
        height: heightPt,
      });

      usedImageBytes += jpegBytes.byteLength;
      qualitySum += encoded.quality;

      onProgress?.({
        stage: "compressing",
        currentPage: pageNumber,
        totalPages: numPages,
        percent: Math.round(15 + (pageNumber / numPages) * 80),
        message: `Đang nén PDF trang ${pageNumber}/${numPages}...`,
      });
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }

  onProgress?.({
    stage: "finalizing",
    percent: 96,
    message: "Đang đóng gói file PDF...",
  });

  const outBytes = await outDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  return {
    bytes: outBytes,
    avgQuality: qualitySum / numPages,
  };
}

/**
 * Keeps PDFs <= 10 MB 100% untouched.
 * For PDFs > 10 MB:
 * 1) First tries lossless structural optimization via pdf-lib (object streams + purging unused objects)
 *    so text/vector PDFs slightly over 10 MB stay 100% searchable and razor-sharp.
 * 2) If still > 9.85 MB, calibrates optimal DPI scale & JPEG quality via pdfjs-dist + Canvas
 *    and re-encodes pages with dynamic byte-budgeting to land cleanly under 10 MB (~9.85 MB max).
 */
export async function ensurePdfWithinLimit(
  file: File,
  maxBytes = CLOUDINARY_MAX_BYTES,
  onProgress?: (progress: PdfOptimizationProgress) => void
): Promise<OptimizePdfResult> {
  if (file.size <= maxBytes) {
    return {
      file,
      optimized: false,
      strategy: "none",
      originalBytes: file.size,
      finalBytes: file.size,
    };
  }

  const targetBytes = Math.min(
    SAFE_PDF_TARGET_BYTES,
    Math.floor(maxBytes * 0.985)
  );
  const sourceBuffer = await file.arrayBuffer();

  // Stage 1: Fast lossless structural repack (preserves vector text if it fits under target)
  if (file.size <= LOSSLESS_MAX_INPUT_BYTES) {
    onProgress?.({
      stage: "lossless",
      percent: 5,
      message: "Đang thử tối ưu cấu trúc PDF giữ nguyên chữ gốc...",
    });

    const lossless = await tryLosslessRepack(
      new Uint8Array(sourceBuffer),
      targetBytes
    );
    if (lossless && lossless.bytes.byteLength <= maxBytes) {
      const optimizedFile = new File(
        [uint8ArrayToArrayBuffer(lossless.bytes)],
        ensurePdfExtension(file.name),
        {
          type: "application/pdf",
          lastModified: file.lastModified || Date.now(),
        }
      );

      onProgress?.({
        stage: "finalizing",
        percent: 100,
        message: "Đã tối ưu cấu trúc PDF thành công.",
      });

      return {
        file: optimizedFile,
        optimized: true,
        strategy: "lossless",
        originalBytes: file.size,
        finalBytes: optimizedFile.size,
        pageCount: lossless.pageCount,
      };
    }
  }

  // Stage 2: Adaptive raster re-compression via pdfjs-dist + Canvas + pdf-lib
  onProgress?.({
    stage: "calibrating",
    percent: 10,
    message: "Đang đo độ nét tối ưu cho các trang PDF...",
  });

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pdfDoc: any = null;
  try {
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(sourceBuffer),
      useSystemFonts: true,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const errName =
      err && typeof err === "object" && "name" in err ? String(err.name) : "";
    if (errName === "PasswordException") {
      throw new Error(
        "File PDF đang đặt mật khẩu bảo vệ nên không thể tự động giảm dung lượng về dưới 10 MB."
      );
    }
    throw new Error(
      "Trình duyệt không thể đọc file PDF này để tự động giảm dung lượng về dưới 10 MB."
    );
  }

  try {
    const numPages = Number(pdfDoc.numPages || 0);
    if (numPages <= 0) {
      throw new Error("File PDF không có trang hợp lệ để nén.");
    }

    const estimatedPdfOverhead = 32_768 + numPages * 2_200;
    let imageBudgetBytes = Math.max(
      256_000,
      targetBytes - estimatedPdfOverhead
    );
    const initialScale = chooseInitialScale(imageBudgetBytes / numPages);

    const calibrated = await calibrateScaleAndQuality(
      pdfDoc,
      numPages,
      imageBudgetBytes,
      initialScale,
      0.48,
      0.92
    );

    let currentScale = calibrated.scale;
    let currentQuality = calibrated.quality;
    let minQuality = 0.42;

    let passResult = await buildCompressedPdfPass(
      pdfDoc,
      numPages,
      currentScale,
      currentQuality,
      minQuality,
      imageBudgetBytes,
      onProgress
    );

    // Safety retry if page variance pushed the assembled PDF slightly over maxBytes
    let retries = 0;
    while (passResult.bytes.byteLength > maxBytes && retries < 2) {
      retries += 1;
      const overshootRatio = targetBytes / passResult.bytes.byteLength;
      currentScale = Math.max(
        0.35,
        Number((currentScale * Math.min(0.84, Math.sqrt(overshootRatio * 0.88))).toFixed(2))
      );
      currentQuality = Math.max(0.35, Number((currentQuality * 0.85).toFixed(2)));
      minQuality = 0.3;
      imageBudgetBytes = Math.floor(imageBudgetBytes * 0.88);

      onProgress?.({
        stage: "calibrating",
        percent: 12,
        message: `Đang tinh chỉnh nén sâu hơn (lần ${retries}) để về dưới 10 MB...`,
      });

      passResult = await buildCompressedPdfPass(
        pdfDoc,
        numPages,
        currentScale,
        currentQuality,
        minQuality,
        imageBudgetBytes,
        onProgress
      );
    }

    if (passResult.bytes.byteLength > maxBytes) {
      throw new Error(
        `Không thể giảm file PDF (${numPages} trang) xuống dưới 10 MB (hiện vẫn còn ${(
          passResult.bytes.byteLength /
          (1024 * 1024)
        ).toFixed(2)} MB). Hãy tách nhỏ file PDF trước khi tải lên.`
      );
    }

    const optimizedFile = new File(
      [uint8ArrayToArrayBuffer(passResult.bytes)],
      ensurePdfExtension(file.name),
      {
        type: "application/pdf",
        lastModified: file.lastModified || Date.now(),
      }
    );

    onProgress?.({
      stage: "finalizing",
      percent: 100,
      message: "Hoàn tất tối ưu PDF dưới 10 MB.",
    });

    return {
      file: optimizedFile,
      optimized: true,
      strategy: "rasterized",
      originalBytes: file.size,
      finalBytes: optimizedFile.size,
      pageCount: numPages,
      qualityUsed: Number(passResult.avgQuality.toFixed(2)),
      scaleUsed: currentScale,
    };
  } finally {
    try {
      await pdfDoc?.destroy?.();
    } catch {
      // ignore destroy error
    }
  }
}

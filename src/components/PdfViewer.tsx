"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  FileText,
  Loader2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface PdfViewerProps {
  imageId: string;
  title: string;
  className?: string;
}

interface PdfPageCanvasProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfDoc: any;
  pageNumber: number;
  containerWidth: number;
  zoom: number;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  containerWidth,
  zoom,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let renderTask: any = null;

    async function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas || !pdfDoc || containerWidth <= 0) return;

      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetCssWidth = Math.max(240, (containerWidth - 24) * zoom);
        const cssScale = targetCssWidth / baseViewport.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const viewport = page.getViewport({ scale: cssScale * dpr });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
        });
        await renderTask.promise;
      } catch (err: unknown) {
        if (
          err &&
          typeof err === "object" &&
          "name" in err &&
          err.name === "RenderingCancelledException"
        ) {
          return;
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {
        // ignore cancel error
      }
    };
  }, [pdfDoc, pageNumber, containerWidth, zoom]);

  return (
    <div className="relative flex flex-col items-center">
      <div className="relative overflow-hidden rounded-lg bg-white shadow-xl">
        <canvas ref={canvasRef} className="block max-w-full" />
        {rendering && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/20">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          </div>
        )}
      </div>
      <span className="mt-1.5 text-[11px] text-slate-400">
        Trang {pageNumber}
      </span>
    </div>
  );
}

export function PdfViewer({
  imageId,
  title,
  className = "h-[58dvh] lg:h-[82dvh]",
}: PdfViewerProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState(0);
  const [containerWidth, setContainerWidth] = useState(640);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Measure available reader width cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(Math.min(w, 960));
    };

    updateWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  // Fetch PDF bytes as octet-stream (immune to IDM & browser auto-download) and parse with pdfjs-dist
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let loadedDoc: any = null;

    async function loadPdf() {
      setLoading(true);
      setError(null);
      setPdfDoc(null);
      setNumPages(0);

      try {
        const res = await fetch(`/api/images/${imageId}/preview?mode=blob`, {
          credentials: "same-origin",
        });
        if (!res.ok) {
          throw new Error(`Không thể tải dữ liệu PDF (HTTP ${res.status}).`);
        }
        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(buffer),
          useSystemFonts: true,
        });

        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          void loadedDoc.destroy?.();
          return;
        }

        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages || 0);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể hiển thị xem trước file PDF này."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      try {
        void loadedDoc?.destroy?.();
      } catch {
        // ignore
      }
    };
  }, [imageId, reloadNonce]);

  return (
    <div
      className={`flex w-full flex-col overflow-hidden rounded-xl sm:rounded-2xl border border-white/10 bg-[#0d1018] ${className}`}
    >
      {/* Reader top bar */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#121622] px-3 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 shrink-0 text-rose-400" />
          <span className="truncate font-medium text-slate-200">{title}</span>
          {numPages > 0 && (
            <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              {numPages} trang
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={zoom <= 0.6}
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
            aria-label="Thu nhỏ PDF"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/15 disabled:opacity-35"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-11 text-center text-[11px] font-semibold text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={zoom >= 2}
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.2).toFixed(2))))}
            aria-label="Phóng to PDF"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/15 disabled:opacity-35"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable multi-page canvas area */}
      <div
        ref={stageRef}
        className="flex-1 overflow-auto bg-[#090c12] p-3 sm:p-4"
      >
        {loading && (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-rose-400" />
            <p className="text-xs sm:text-sm">Đang hiển thị tài liệu PDF...</p>
          </div>
        )}

        {!loading && error && (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center">
            <AlertCircle className="h-8 w-8 text-rose-400" />
            <p className="max-w-sm text-xs sm:text-sm text-rose-200">{error}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử tải lại
            </button>
          </div>
        )}

        {!loading && !error && pdfDoc && numPages > 0 && (
          <div className="flex flex-col items-center gap-4 pb-6">
            {Array.from({ length: numPages }, (_, i) => i + 1).map(
              (pageNumber) => (
                <PdfPageCanvas
                  key={`${imageId}-p${pageNumber}`}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNumber}
                  containerWidth={containerWidth}
                  zoom={zoom}
                />
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}


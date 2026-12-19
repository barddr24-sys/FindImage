"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Send,
  Share2,
  Smartphone,
} from "lucide-react";
import type { ImageDTO } from "@/lib/types";
import { copyTextSafely } from "@/lib/clipboard";
import {
  copyActualImageToClipboard,
  shareImageFilesDirectly,
} from "@/lib/shareFiles";

interface ShareActionsProps {
  image: ImageDTO;
  onShareTracked?: (newShareCount: number) => void;
  compact?: boolean;
}

export function ShareActions({
  image,
  onShareTracked,
  compact = false,
}: ShareActionsProps) {
  const [origin, setOrigin] = useState("");
  const [copiedType, setCopiedType] = useState<
    "page" | "direct" | "pixels" | null
  >(null);
  const [sharingFile, setSharingFile] = useState(false);
  const [copyingPixels, setCopyingPixels] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isWarning, setIsWarning] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const sharePageUrl = origin
    ? `${origin}/images/${image.id}`
    : `/images/${image.id}`;
  const shareText = image.description
    ? `${image.title} — ${image.description}`
    : image.title;

  async function trackShare() {
    try {
      const res = await fetch(`/api/images/${image.id}/share`, {
        method: "POST",
      });
      if (res.ok) {
        const data = (await res.json()) as { shareCount?: number };
        if (typeof data.shareCount === "number") {
          onShareTracked?.(data.shareCount);
        }
      }
    } catch {
      // Non-blocking analytics counter
    }
  }

  async function copyToClipboard(text: string, type: "page" | "direct") {
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedType(type);
      setIsWarning(false);
      setStatusMessage(
        type === "page"
          ? "Đã sao chép link trang chia sẻ (hiện preview khi dán lên Facebook/Zalo)."
          : "Đã sao chép link ảnh gốc trực tiếp."
      );
      void trackShare();
      window.setTimeout(() => {
        setCopiedType((current) => (current === type ? null : current));
      }, 2200);
    } else {
      setIsWarning(true);
      setStatusMessage("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  async function handleSendActualPhotoFile() {
    if (sharingFile) return;
    setSharingFile(true);
    setStatusMessage(null);
    setIsWarning(false);

    try {
      const result = await shareImageFilesDirectly([image]);
      if (result.status === "shared") {
        setStatusMessage("Đã gửi file ảnh gốc qua ứng dụng!");
        onShareTracked?.(image.shareCount + 1);
      } else if (
        result.status === "needs_https" ||
        result.status === "unsupported" ||
        result.status === "error"
      ) {
        setIsWarning(true);
        setStatusMessage(result.message);
      }
    } finally {
      setSharingFile(false);
    }
  }

  async function handleCopyActualImage() {
    if (copyingPixels) return;
    setCopyingPixels(true);
    setStatusMessage(null);
    setIsWarning(false);

    try {
      const res = await copyActualImageToClipboard(image);
      if (res.ok) {
        setCopiedType("pixels");
        setStatusMessage(res.message);
        onShareTracked?.(image.shareCount + 1);
        window.setTimeout(() => {
          setCopiedType((current) => (current === "pixels" ? null : current));
        }, 2500);
      } else {
        setIsWarning(true);
        setStatusMessage(res.message);
      }
    } finally {
      setCopyingPixels(false);
    }
  }

  function openSocialWindow(url: string) {
    void trackShare();
    window.open(url, "_blank", "noopener,noreferrer,width=640,height=640");
  }

  const encodedUrl = encodeURIComponent(sharePageUrl);
  const encodedText = encodeURIComponent(shareText);

  return (
    <div className="space-y-3">
      {/* Direct real-file sending (works for images, PDFs, videos, docs...) */}
      <div
        className={`grid grid-cols-1 ${
          image.fileCategory === "image" ? "sm:grid-cols-2" : ""
        } gap-2`}
      >
        <button
          type="button"
          disabled={sharingFile}
          onClick={() => void handleSendActualPhotoFile()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:brightness-110 disabled:opacity-60"
        >
          {sharingFile ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Smartphone className="h-4 w-4" />
          )}
          {sharingFile
            ? "Đang lấy tệp..."
            : image.fileCategory === "image"
            ? "Gửi file ảnh (Zalo / App)"
            : "Gửi tệp trực tiếp (Zalo / App)"}
        </button>

        {image.fileCategory === "image" && (
          <button
            type="button"
            disabled={copyingPixels}
            onClick={() => void handleCopyActualImage()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-indigo-100 transition hover:bg-indigo-500/25 disabled:opacity-60"
          >
            {copyingPixels ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : copiedType === "pixels" ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <ImageIcon className="h-4 w-4 text-indigo-300" />
            )}
            {copiedType === "pixels" ? "Đã copy ảnh!" : "Copy ảnh (dán Zalo)"}
          </button>
        )}
      </div>

      {/* Link copy options */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void copyToClipboard(sharePageUrl, "page")}
          className="inline-flex flex-1 min-w-[140px] min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-100 transition hover:border-indigo-400/50 hover:bg-indigo-500/15"
        >
          {copiedType === "page" ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Đã copy link
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-indigo-300" />
              Copy link trang
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => void copyToClipboard(image.secureUrl, "direct")}
          className="inline-flex flex-1 min-w-[140px] min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10"
        >
          {copiedType === "direct" ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Đã copy URL gốc
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-slate-300" />
              Copy URL gốc
            </>
          )}
        </button>
      </div>

      <div
        className={
          compact
            ? "grid grid-cols-2 gap-2"
            : "grid grid-cols-2 sm:grid-cols-4 gap-2"
        }
      >
        <button
          type="button"
          onClick={() =>
            openSocialWindow(
              `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`
            )
          }
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-[#1877F2]/30 bg-[#1877F2]/15 px-3 py-2 text-xs font-semibold text-[#8ab8ff] transition hover:bg-[#1877F2]/25"
        >
          <Share2 className="h-3.5 w-3.5" />
          Facebook
        </button>

        <button
          type="button"
          onClick={() =>
            openSocialWindow(
              `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedText}`
            )
          }
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/15"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          X / Twitter
        </button>

        <button
          type="button"
          onClick={() =>
            openSocialWindow(
              `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`
            )
          }
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
        >
          <Send className="h-3.5 w-3.5" />
          Telegram
        </button>

        <button
          type="button"
          onClick={() => {
            void copyToClipboard(sharePageUrl, "page");
            openSocialWindow(`https://zalo.me/share?url=${encodedUrl}`);
          }}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-blue-400/30 bg-blue-500/15 px-3 py-2 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/25"
        >
          <Share2 className="h-3.5 w-3.5" />
          Zalo
        </button>
      </div>

      {statusMessage && (
        <p
          className={`text-xs leading-relaxed ${
            isWarning ? "text-amber-300" : "text-emerald-300/95"
          }`}
          role="status"
        >
          {statusMessage}
        </p>
      )}
    </div>
  );
}

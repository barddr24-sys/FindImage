"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Send,
  Share2,
  Smartphone,
} from "lucide-react";
import type { ImageDTO } from "@/lib/types";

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
  const [copiedType, setCopiedType] = useState<"page" | "direct" | null>(null);
  const [sharingFile, setSharingFile] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanNativeShare(typeof navigator !== "undefined" && "share" in navigator);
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
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setStatusMessage(
        type === "page"
          ? "Đã sao chép link trang chia sẻ (hiện preview khi dán lên Facebook/Zalo)."
          : "Đã sao chép link ảnh gốc trực tiếp."
      );
      void trackShare();
      window.setTimeout(() => {
        setCopiedType((current) => (current === type ? null : current));
      }, 2200);
    } catch {
      setStatusMessage("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  async function handleNativeShare(includeFile: boolean) {
    if (typeof navigator === "undefined" || !navigator.share) {
      await copyToClipboard(sharePageUrl, "page");
      return;
    }

    setStatusMessage(null);

    try {
      if (includeFile && navigator.canShare) {
        setSharingFile(true);
        const response = await fetch(image.secureUrl);
        const blob = await response.blob();
        const ext = image.format || "jpg";
        const fileName = image.originalFilename.includes(".")
          ? image.originalFilename
          : `${image.originalFilename}.${ext}`;
        const file = new File([blob], fileName, {
          type: blob.type || `image/${ext}`,
        });

        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: image.title,
            text: shareText,
            files: [file],
          });
          void trackShare();
          setStatusMessage("Đã chia sẻ file ảnh thành công.");
          return;
        }
      }

      await navigator.share({
        title: image.title,
        text: shareText,
        url: sharePageUrl,
      });
      void trackShare();
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      setStatusMessage("Không thể mở hộp thoại chia sẻ hệ thống, bạn hãy copy link bên dưới.");
    } finally {
      setSharingFile(false);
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
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void copyToClipboard(sharePageUrl, "page")}
          className="inline-flex flex-1 min-w-[160px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm font-medium text-slate-100 transition hover:border-indigo-400/50 hover:bg-indigo-500/15"
        >
          {copiedType === "page" ? (
            <>
              <Check className="h-4 w-4 text-emerald-400" />
              Đã copy link chia sẻ
            </>
          ) : (
            <>
              <Link2 className="h-4 w-4 text-indigo-300" />
              Copy link chia sẻ
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => void copyToClipboard(image.secureUrl, "direct")}
          className="inline-flex flex-1 min-w-[160px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10"
        >
          {copiedType === "direct" ? (
            <>
              <Check className="h-4 w-4 text-emerald-400" />
              Đã copy link ảnh gốc
            </>
          ) : (
            <>
              <Copy className="h-4 w-4 text-slate-300" />
              Copy link ảnh gốc
            </>
          )}
        </button>
      </div>

      {canNativeShare && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sharingFile}
            onClick={() => void handleNativeShare(true)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-3.5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:brightness-110 disabled:opacity-60"
          >
            <Smartphone className="h-4 w-4" />
            {sharingFile
              ? "Đang chuẩn bị ảnh..."
              : "Chia sẻ trực tiếp (Zalo, Messenger, App)"}
          </button>
        </div>
      )}

      <div className={compact ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 sm:grid-cols-4 gap-2"}>
        <button
          type="button"
          onClick={() =>
            openSocialWindow(
              `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`
            )
          }
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1877F2]/30 bg-[#1877F2]/15 px-3 py-2 text-xs font-semibold text-[#8ab8ff] transition hover:bg-[#1877F2]/25"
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
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/15"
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
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
        >
          <Send className="h-3.5 w-3.5" />
          Telegram
        </button>

        <button
          type="button"
          onClick={() => {
            void copyToClipboard(sharePageUrl, "page");
            openSocialWindow(
              `https://zalo.me/share?url=${encodedUrl}`
            );
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-400/30 bg-blue-500/15 px-3 py-2 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/25"
        >
          <Share2 className="h-3.5 w-3.5" />
          Zalo
        </button>
      </div>

      {statusMessage && (
        <p className="text-xs text-emerald-300/90" role="status">
          {statusMessage}
        </p>
      )}
    </div>
  );
}

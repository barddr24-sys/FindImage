"use client";

import Link from "next/link";
import { Check, FolderOpen, Link2, Share2 } from "lucide-react";
import { useState } from "react";
import { buildThumbnailUrl, formatBytes } from "@/lib/imageUrls";
import { copyTextSafely } from "@/lib/clipboard";
import type { FolderSummaryDTO } from "@/lib/types";

interface FolderCardProps {
  folder: FolderSummaryDTO;
  priority?: boolean;
  onQuickShare?: (folder: FolderSummaryDTO) => void;
}

export function FolderCard({
  folder,
  priority = false,
  onQuickShare,
}: FolderCardProps) {
  const [copied, setCopied] = useState(false);

  const firstPreview = folder.previewImages[0];
  const secondPreview = folder.previewImages[1];

  async function handleCopyLink(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const url = `${window.location.origin}/folders/${folder.slug}`;
    const ok = await copyTextSafely(url);
    if (ok) {
      setCopied(true);
      void fetch(`/api/folders/${folder.slug}/share`, { method: "POST" });
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      onQuickShare?.(folder);
    }
  }

  return (
    <div className="card-cv @container group relative flex flex-col rounded-2xl border border-white/8 bg-[#161922] p-3 sm:p-4 transition-colors duration-150 hover:border-amber-400/40 hover:bg-[#1b1f2c]">
      {/* Top-right quick actions (desktop hover; mobile has dedicated bottom row for easy thumb tap) */}
      <div className="hidden sm:flex absolute right-3 top-3 z-20 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={handleCopyLink}
          title="Copy link chia sẻ thư mục (Zalo, Facebook...)"
          aria-label={`Copy link thư mục ${folder.name}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/80 text-slate-100 transition hover:bg-amber-400 hover:text-slate-950"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Link2 className="h-3.5 w-3.5" />
          )}
        </button>

        {onQuickShare && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onQuickShare(folder);
            }}
            title="Chia sẻ thư mục"
            aria-label={`Chia sẻ thư mục ${folder.name}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/80 text-slate-100 transition hover:bg-indigo-500"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <Link
        href={`/folders/${folder.slug}`}
        prefetch={true}
        className="flex flex-1 flex-col items-center focus:outline-none"
      >
        {/* Fluid aspect-ratio Explorer yellow folder that scales cleanly from 360px mobile to desktop */}
        <div className="relative mx-auto mt-1 mb-3 aspect-[5/4] w-full max-w-[11rem] select-none">
          {/* Folder back tab */}
          <div className="absolute left-0 top-0 h-[14%] w-[38%] rounded-t-lg sm:rounded-t-xl bg-gradient-to-b from-[#f7c948] to-[#e6ac24]" />
          {/* Folder back body */}
          <div className="absolute inset-x-0 top-[10%] bottom-0 rounded-xl sm:rounded-2xl rounded-tl-none bg-gradient-to-b from-[#e8ae24] to-[#c98b14]" />

          {/* Second image peeking slightly behind */}
          {secondPreview && (
            <div className="absolute left-[10%] right-[10%] top-[10%] h-[56%] -rotate-2 overflow-hidden rounded-md sm:rounded-lg border border-white/30 bg-slate-900 shadow-sm transition-transform duration-200 group-hover:-translate-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={buildThumbnailUrl(secondPreview.secureUrl, 280, "eco")}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover opacity-85"
              />
            </div>
          )}

          {/* Primary image tucked cleanly inside folder pocket */}
          {firstPreview ? (
            <div className="absolute left-[6%] right-[6%] top-[14%] h-[66%] overflow-hidden rounded-md sm:rounded-lg border border-white/40 bg-white shadow-md transition-transform duration-200 group-hover:-translate-y-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={buildThumbnailUrl(firstPreview.secureUrl, 340, "good")}
                alt={firstPreview.title}
                width={firstPreview.width}
                height={firstPreview.height}
                fetchPriority={priority ? "high" : undefined}
                loading={priority ? undefined : "lazy"}
                decoding="async"
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="absolute left-[8%] right-[8%] top-[18%] flex h-[56%] items-center justify-center rounded-lg border border-dashed border-amber-950/30 bg-amber-100/20 text-amber-950/50">
              <FolderOpen className="h-6 w-6 sm:h-7 sm:w-7" />
            </div>
          )}

          {/* Front curved folder flap */}
          <div className="absolute inset-x-0 bottom-0 h-[50%] rounded-xl sm:rounded-2xl bg-gradient-to-b from-[#ffd45c] via-[#f7c137] to-[#e5a51c] shadow-[0_-4px_12px_rgba(0,0,0,0.22)]">
            <div className="absolute left-0 right-0 top-0 h-2.5 rounded-t-xl sm:rounded-t-2xl bg-gradient-to-b from-white/30 to-transparent" />
            <div className="absolute -top-2 right-0 h-3 w-[54%] rounded-tl-lg rounded-tr-lg sm:rounded-tl-xl sm:rounded-tr-xl bg-[#ffd45c]" />
            <div className="flex h-full items-end justify-between px-2.5 pb-1.5 sm:px-3 sm:pb-2 text-[10px] sm:text-[11px] font-semibold text-amber-950/80">
              <span>{folder.imageCount} ảnh</span>
              <span className="truncate ml-1">{formatBytes(folder.totalBytes)}</span>
            </div>
          </div>
        </div>

        {/* Folder name centered underneath */}
        <h2 className="line-clamp-2 text-center text-xs sm:text-sm font-semibold leading-snug text-white transition group-hover:text-amber-300">
          {folder.name}
        </h2>

        {folder.description && (
          <p className="mt-0.5 line-clamp-1 text-center text-[11px] text-slate-400">
            {folder.description}
          </p>
        )}
      </Link>

      {/* Mobile-only thumb-friendly Share strip (no hover needed on touchscreens) */}
      <div className="mt-2.5 flex items-center gap-1.5 pt-2 border-t border-white/6 sm:hidden">
        <button
          type="button"
          onClick={handleCopyLink}
          className="inline-flex flex-1 min-h-9 items-center justify-center gap-1 rounded-xl bg-white/[0.06] px-2 text-[11px] font-medium text-slate-200 active:bg-white/15"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Đã copy
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-amber-300" />
              Copy link
            </>
          )}
        </button>

        {onQuickShare && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onQuickShare(folder);
            }}
            aria-label={`Chia sẻ thư mục ${folder.name}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300 active:bg-blue-500/35"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

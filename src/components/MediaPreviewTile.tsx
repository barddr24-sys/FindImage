"use client";

import {
  File as FileIcon,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Music,
  Play,
  Presentation,
} from "lucide-react";
import {
  buildResponsiveSrcSet,
  buildThumbnailUrl,
  buildVideoPosterUrl,
} from "@/lib/imageUrls";
import { formatDuration, type FileCategory } from "@/lib/fileTypes";
import type { ImageDTO } from "@/lib/types";

interface MediaPreviewTileProps {
  item: Pick<
    ImageDTO,
    | "title"
    | "secureUrl"
    | "width"
    | "height"
    | "format"
    | "fileCategory"
    | "resourceType"
    | "duration"
  >;
  priority?: boolean;
  sizes?: string;
  compact?: boolean;
  className?: string;
}

function getDocumentStyle(format: string) {
  const f = (format || "").toLowerCase();
  if (f === "xls" || f === "xlsx" || f === "csv" || f === "ods") {
    return {
      bg: "from-emerald-500/20 to-teal-950/60",
      badge: "bg-emerald-500/25 text-emerald-200 border-emerald-400/30",
      iconColor: "text-emerald-300",
      Icon: FileSpreadsheet,
    };
  }
  if (f === "ppt" || f === "pptx" || f === "odp") {
    return {
      bg: "from-orange-500/20 to-amber-950/60",
      badge: "bg-orange-500/25 text-orange-200 border-orange-400/30",
      iconColor: "text-orange-300",
      Icon: Presentation,
    };
  }
  if (f === "doc" || f === "docx" || f === "odt" || f === "rtf") {
    return {
      bg: "from-blue-500/20 to-indigo-950/60",
      badge: "bg-blue-500/25 text-blue-200 border-blue-400/30",
      iconColor: "text-blue-300",
      Icon: FileText,
    };
  }
  return {
    bg: "from-slate-500/20 to-slate-900/80",
    badge: "bg-white/10 text-slate-200 border-white/15",
    iconColor: "text-slate-300",
    Icon: FileText,
  };
}

export function FileCategoryBadgeIcon({
  category,
  format = "",
  className = "h-6 w-6",
}: {
  category: FileCategory;
  format?: string;
  className?: string;
}) {
  if (category === "video") return <Film className={`${className} text-sky-300`} />;
  if (category === "audio") return <Music className={`${className} text-violet-300`} />;
  if (category === "pdf") return <FileText className={`${className} text-rose-300`} />;
  if (category === "archive") return <FileArchive className={`${className} text-amber-300`} />;
  if (category === "document") {
    const { Icon, iconColor } = getDocumentStyle(format);
    return <Icon className={`${className} ${iconColor}`} />;
  }
  return <FileIcon className={`${className} text-slate-300`} />;
}

export function MediaPreviewTile({
  item,
  priority = false,
  sizes = "(max-width: 640px) 48vw, (max-width: 1024px) 32vw, 24vw",
  compact = false,
  className = "",
}: MediaPreviewTileProps) {
  const category = item.fileCategory || "image";
  const extLabel = (item.format || "file").toUpperCase().slice(0, 6);

  if (category === "image") {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={buildThumbnailUrl(item.secureUrl, compact ? 340 : 600, "good")}
        srcSet={compact ? undefined : buildResponsiveSrcSet(item.secureUrl)}
        sizes={compact ? undefined : sizes}
        alt={item.title}
        width={item.width || 800}
        height={item.height || 600}
        fetchPriority={priority ? "high" : undefined}
        loading={priority ? undefined : "lazy"}
        decoding="async"
        className={`max-h-full max-w-full rounded-md object-contain transition-transform duration-200 ${className}`}
      />
    );
  }

  if (category === "video") {
    const posterUrl = buildVideoPosterUrl(item.secureUrl, compact ? 340 : 640);
    const dur = formatDuration(item.duration);
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-md bg-slate-950">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={posterUrl}
          alt={item.title}
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? undefined : "lazy"}
          decoding="async"
          className="h-full w-full object-cover opacity-90"
        />
        <div className="absolute inset-0 flex items-center justify-center bg-black/25">
          <span
            className={`inline-flex items-center justify-center rounded-full border border-white/30 bg-black/70 text-white shadow-lg ${
              compact ? "h-8 w-8" : "h-11 w-11"
            }`}
          >
            <Play
              className={`${compact ? "h-3.5 w-3.5" : "h-5 w-5"} fill-current ml-0.5`}
            />
          </span>
        </div>
        {!compact && (
          <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
            <span className="rounded-md bg-sky-500/85 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-950">
              {extLabel}
            </span>
            {dur && (
              <span className="rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {dur}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (category === "pdf") {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-rose-500/20 via-rose-950/50 to-slate-950 p-3 text-center">
        <FileText
          className={`${compact ? "h-7 w-7" : "h-11 w-11"} text-rose-300`}
        />
        <span className="rounded-md border border-rose-400/35 bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold tracking-wider text-rose-100">
          PDF
        </span>
      </div>
    );
  }

  if (category === "audio") {
    const dur = formatDuration(item.duration);
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-violet-500/20 via-indigo-950/60 to-slate-950 p-3 text-center">
        <Music
          className={`${compact ? "h-7 w-7" : "h-11 w-11"} text-violet-300`}
        />
        <div className="flex items-center gap-1.5">
          <span className="rounded-md border border-violet-400/35 bg-violet-500/25 px-2 py-0.5 text-[10px] font-bold tracking-wider text-violet-100">
            {extLabel}
          </span>
          {dur && !compact && (
            <span className="text-[10px] font-medium text-violet-200/80">
              {dur}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (category === "document") {
    const { bg, badge, iconColor, Icon } = getDocumentStyle(item.format);
    return (
      <div
        className={`flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg bg-gradient-to-br ${bg} p-3 text-center`}
      >
        <Icon className={`${compact ? "h-7 w-7" : "h-11 w-11"} ${iconColor}`} />
        <span
          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wider ${badge}`}
        >
          {extLabel}
        </span>
      </div>
    );
  }

  if (category === "archive") {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-amber-500/20 via-amber-950/50 to-slate-950 p-3 text-center">
        <FileArchive
          className={`${compact ? "h-7 w-7" : "h-11 w-11"} text-amber-300`}
        />
        <span className="rounded-md border border-amber-400/35 bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-100">
          {extLabel}
        </span>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-slate-600/20 to-slate-950 p-3 text-center">
      <FileIcon
        className={`${compact ? "h-7 w-7" : "h-11 w-11"} text-slate-300`}
      />
      <span className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-200">
        {extLabel}
      </span>
    </div>
  );
}


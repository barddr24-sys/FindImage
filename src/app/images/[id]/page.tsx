import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import {
  ArrowLeft,
  Calendar,
  Download,
  Eye,
  Folder,
  HardDrive,
  Maximize2,
  Share2,
  Sparkles,
  Tag,
} from "lucide-react";
import { getServerSession } from "@/lib/auth";
import {
  getCachedImageById,
  incrementImageViewCount,
} from "@/lib/images.service";
import {
  buildOgImageUrl,
  buildThumbnailUrl,
  buildVideoPosterUrl,
  formatBytes,
} from "@/lib/imageUrls";
import { formatDuration, getFileCategoryLabel } from "@/lib/fileTypes";
import { getSiteUrl } from "@/lib/site";
import { ShareActions } from "@/components/ShareActions";
import { FileCategoryBadgeIcon } from "@/components/MediaPreviewTile";
import { PdfViewer } from "@/components/PdfViewer";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const image = await getCachedImageById(id).catch(() => null);

  if (!image) {
    return {
      title: "Không tìm thấy ảnh",
    };
  }

  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}/images/${image.id}`;
  const hasVisualPreview =
    image.fileCategory === "image" || image.fileCategory === "video";
  const ogImage = hasVisualPreview
    ? buildOgImageUrl(image.secureUrl)
    : undefined;
  const description =
    image.description ||
    `Xem và tải tệp gốc "${image.title}" (${getFileCategoryLabel(
      image.fileCategory
    )}, ${formatBytes(image.bytes)}) từ FindImage.`;

  return {
    title: image.title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "article",
      url: canonicalUrl,
      title: image.title,
      description,
      siteName: "FindImage",
      images: ogImage
        ? [
            {
              url: ogImage,
              width: 1200,
              height: 630,
              alt: image.title,
            },
          ]
        : undefined,
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title: image.title,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

export default async function ImageDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [image, session] = await Promise.all([
    getCachedImageById(id),
    getServerSession(),
  ]);

  if (!image) {
    notFound();
  }

  after(() => {
    void incrementImageViewCount(image.id).catch(() => {});
  });

  const isAdmin = Boolean(session);

  return (
    <div className="min-h-[100dvh] bg-[#0b0d13] pb-24 sm:pb-10 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/8 bg-[#0b0d13]/90 backdrop-blur-xl pt-safe">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {isAdmin ? (
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-200 transition hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4" />
              Thư viện
            </Link>
          ) : (
            <div className="inline-flex items-center gap-2 text-sm font-bold text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950">
                <Sparkles className="h-4 w-4" />
              </span>
              FindImage
            </div>
          )}

          <a
            href={`/api/images/${image.id}/download`}
            className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Download className="h-4 w-4" />
            Tải ảnh gốc ({formatBytes(image.bytes)})
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3.5 py-5 sm:px-6 sm:py-8">
        <div className="grid grid-cols-1 gap-6 lg:gap-8 lg:grid-cols-[1fr_24rem]">
          {/* Media showcase (Image / Video / Audio / PDF / Document) */}
          <div className="relative flex min-h-[340px] items-center justify-center overflow-hidden rounded-2xl sm:rounded-3xl border border-white/10 bg-[#05070b] p-3 sm:p-6">
            {image.fileCategory === "image" ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={buildThumbnailUrl(image.secureUrl, 1600, "auto")}
                alt={image.title}
                width={image.width || 1200}
                height={image.height || 900}
                fetchPriority="high"
                className="max-h-[68dvh] sm:max-h-[78dvh] w-auto max-w-full rounded-xl sm:rounded-2xl object-contain shadow-2xl"
              />
            ) : image.fileCategory === "video" ? (
              <video
                src={image.secureUrl}
                poster={buildVideoPosterUrl(image.secureUrl, 1200)}
                controls
                playsInline
                preload="metadata"
                className="max-h-[68dvh] sm:max-h-[78dvh] w-full rounded-xl bg-black shadow-2xl"
              />
            ) : image.fileCategory === "audio" ? (
              <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-3xl border border-violet-400/25 bg-gradient-to-br from-violet-500/15 via-slate-900 to-slate-950 p-8 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-violet-500/20">
                  <FileCategoryBadgeIcon
                    category="audio"
                    format={image.format}
                    className="h-10 w-10"
                  />
                </div>
                <p className="text-base font-semibold text-white">
                  {image.originalFilename || image.title}
                </p>
                <audio src={image.secureUrl} controls className="w-full" />
              </div>
            ) : image.fileCategory === "pdf" ? (
              <PdfViewer
                imageId={image.id}
                title={image.originalFilename || image.title}
                className="h-[74dvh]"
              />
            ) : (
              <div className="flex w-full max-w-md flex-col items-center gap-4 p-8 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/[0.06]">
                  <FileCategoryBadgeIcon
                    category={image.fileCategory}
                    format={image.format}
                    className="h-11 w-11"
                  />
                </div>
                <p className="break-words text-base font-semibold text-white">
                  {image.originalFilename || image.title}
                </p>
                <p className="text-xs text-slate-400">
                  {getFileCategoryLabel(image.fileCategory)} •{" "}
                  {image.format.toUpperCase()} • {formatBytes(image.bytes)}
                </p>
              </div>
            )}

            {image.fileCategory !== "pdf" && (
              <a
                href={
                  image.resourceType === "raw"
                    ? `/api/images/${image.id}/preview`
                    : image.secureUrl
                }
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-black"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Mở toàn màn hình
              </a>
            )}
          </div>

          {/* Info & Share sidebar */}
          <aside className="space-y-5">
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-indigo-300">
                    <Folder className="h-3 w-3" />
                    {image.album}
                  </span>
                  <span className="uppercase">{image.format}</span>
                  {image.width > 0 && image.height > 0 ? (
                    <span>
                      {image.width} × {image.height} px
                    </span>
                  ) : image.duration > 0 ? (
                    <span>{formatDuration(image.duration)}</span>
                  ) : (
                    <span>{getFileCategoryLabel(image.fileCategory)}</span>
                  )}
                </div>

                <h1 className="mt-2.5 text-2xl font-bold text-white">
                  {image.title}
                </h1>

                {image.description && (
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {image.description}
                  </p>
                )}
              </div>

              <a
                href={`/api/images/${image.id}/download`}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-950/40 transition hover:bg-emerald-400"
              >
                <Download className="h-4 w-4" />
                Tải ảnh gốc về máy ({formatBytes(image.bytes)})
              </a>

              {image.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {image.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300"
                    >
                      <Tag className="h-3 w-3 text-slate-400" />
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-2 text-xs text-slate-400">
                <div className="rounded-xl border border-white/8 bg-black/25 p-2.5">
                  <div className="flex items-center gap-1 text-slate-500">
                    <HardDrive className="h-3.5 w-3.5" /> Kích thước
                  </div>
                  <div className="mt-1 font-medium text-slate-200">
                    {formatBytes(image.bytes)}
                  </div>
                </div>
                <div className="rounded-xl border border-white/8 bg-black/25 p-2.5">
                  <div className="flex items-center gap-1 text-slate-500">
                    <Calendar className="h-3.5 w-3.5" /> Ngày đăng
                  </div>
                  <div className="mt-1 font-medium text-slate-200">
                    {new Date(image.createdAt).toLocaleDateString("vi-VN")}
                  </div>
                </div>
                <div className="rounded-xl border border-white/8 bg-black/25 p-2.5">
                  <div className="flex items-center gap-1 text-slate-500">
                    <Eye className="h-3.5 w-3.5" /> Xem / Tải
                  </div>
                  <div className="mt-1 font-medium text-slate-200">
                    {image.viewCount} xem • {image.downloadCount} tải
                  </div>
                </div>
                <div className="rounded-xl border border-white/8 bg-black/25 p-2.5">
                  <div className="flex items-center gap-1 text-slate-500">
                    <Share2 className="h-3.5 w-3.5" /> Lượt chia sẻ
                  </div>
                  <div className="mt-1 font-medium text-slate-200">
                    {image.shareCount}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Chia sẻ lên mạng xã hội
              </h2>
              <ShareActions image={image} />
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile sticky download CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0d1018]/95 px-4 pt-2.5 backdrop-blur-xl sm:hidden pb-safe">
        <a
          href={`/api/images/${image.id}/download`}
          className="inline-flex w-full min-h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 shadow-lg active:scale-[0.99]"
        >
          <Download className="h-4 w-4" />
          Tải ảnh gốc về máy ({formatBytes(image.bytes)})
        </a>
      </div>
    </div>
  );
}


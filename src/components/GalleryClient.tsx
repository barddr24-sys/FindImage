"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CloudUpload,
  Download,
  Eye,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import {
  buildResponsiveSrcSet,
  buildThumbnailUrl,
  formatBytes,
} from "@/lib/imageUrls";
import type { GalleryResponseDTO, ImageDTO } from "@/lib/types";
import { UploadDialog } from "./UploadDialog";
import { ImageDetailDialog } from "./ImageDetailDialog";

interface GalleryClientProps {
  initialData: GalleryResponseDTO | null;
  initialError?: string | null;
}

export function GalleryClient({
  initialData,
  initialError = null,
}: GalleryClientProps) {
  const [data, setData] = useState<GalleryResponseDTO | null>(initialData);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedAlbum, setSelectedAlbum] = useState("all");
  const [selectedTag, setSelectedTag] = useState("");
  const [sort, setSort] = useState<"newest" | "downloads" | "views">("newest");
  const [page, setPage] = useState(1);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [activeImage, setActiveImage] = useState<ImageDTO | null>(null);
  const [savedPasscode, setSavedPasscode] = useState("");
  const [quickToast, setQuickToast] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchGallery = useCallback(
    async (opts?: {
      q?: string;
      album?: string;
      tag?: string;
      sort?: "newest" | "downloads" | "views";
      page?: number;
    }) => {
      const q = opts?.q ?? debouncedQuery;
      const album = opts?.album ?? selectedAlbum;
      const tag = opts?.tag ?? selectedTag;
      const sortBy = opts?.sort ?? sort;
      const targetPage = opts?.page ?? page;

      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (q) params.set("q", q);
        if (album && album !== "all") params.set("album", album);
        if (tag) params.set("tag", tag);
        params.set("sort", sortBy);
        params.set("page", String(targetPage));
        params.set("limit", "24");

        const res = await fetch(`/api/images?${params.toString()}`, {
          cache: "no-store",
        });

        const json = (await res.json()) as GalleryResponseDTO & {
          message?: string;
        };

        if (!res.ok) {
          throw new Error(json.message || "Không thể tải thư viện ảnh.");
        }

        setData(json);
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi tải ảnh."
        );
      } finally {
        setLoading(false);
      }
    },
    [debouncedQuery, selectedAlbum, selectedTag, sort, page]
  );

  // Refetch whenever filters/sort/page change (skip very first mount when initialData matches defaults)
  const [hasInteracted, setHasInteracted] = useState(false);
  useEffect(() => {
    if (!hasInteracted && initialData && !debouncedQuery && selectedAlbum === "all" && !selectedTag && sort === "newest" && page === 1) {
      return;
    }
    setHasInteracted(true);
    void fetchGallery();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, selectedAlbum, selectedTag, sort, page]);

  async function handleQuickShare(image: ImageDTO) {
    const shareUrl = `${window.location.origin}/images/${image.id}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: image.title,
          text: image.description || image.title,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setQuickToast(`Đã copy link chia sẻ "${image.title}"`);
        window.setTimeout(() => setQuickToast(null), 2400);
      }
      void fetch(`/api/images/${image.id}/share`, { method: "POST" });
    } catch {
      // User cancelled native share
    }
  }

  const items = data?.items ?? [];
  const albums = data?.albums ?? [];
  const topTags = data?.topTags ?? [];
  const stats = data?.stats ?? {
    totalImages: 0,
    totalBytes: 0,
    totalDownloads: 0,
    totalViews: 0,
  };

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      {/* Subtle ambient header glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_70%)]"
      />

      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#090b10]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-950/50">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-white">
                FindImage
              </span>
              <p className="text-[11px] text-slate-400">
                Kho ảnh gốc • Chia sẻ mạng xã hội & Tải về máy
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-4 rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5 text-indigo-400" />
                <strong className="text-white">{stats.totalImages}</strong> ảnh
              </span>
              <span className="h-3.5 w-px bg-white/10" />
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
                <strong className="text-white">
                  {formatBytes(stats.totalBytes)}
                </strong>
              </span>
              <span className="h-3.5 w-px bg-white/10" />
              <span className="inline-flex items-center gap-1.5">
                <Download className="h-3.5 w-3.5 text-sky-400" />
                <strong className="text-white">{stats.totalDownloads}</strong> lượt tải
              </span>
            </div>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-400 active:scale-[0.98]"
            >
              <CloudUpload className="h-4 w-4" />
              <span>Tải ảnh lên</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Search & Filter Toolbar */}
        <section className="rounded-3xl border border-white/10 bg-white/[0.025] p-4 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm theo tiêu đề, mô tả, tên file, album hoặc tag..."
                className="w-full rounded-2xl border border-white/10 bg-black/35 py-2.5 pl-10 pr-9 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="sort-select" className="sr-only">
                Sắp xếp
              </label>
              <select
                id="sort-select"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as "newest" | "downloads" | "views");
                  setPage(1);
                }}
                className="rounded-2xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-slate-200 focus:border-indigo-400 focus:outline-none"
              >
                <option value="newest">Mới nhất</option>
                <option value="downloads">Tải nhiều nhất</option>
                <option value="views">Xem nhiều nhất</option>
              </select>

              <button
                type="button"
                onClick={() => void fetchGallery()}
                disabled={loading}
                title="Làm mới danh sách"
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {/* Albums filter row */}
          {albums.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedAlbum("all");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedAlbum === "all"
                    ? "bg-indigo-500 text-white"
                    : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10"
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Tất cả ({stats.totalImages})
              </button>

              {albums.map((album) => (
                <button
                  key={album.name}
                  type="button"
                  onClick={() => {
                    setSelectedAlbum(album.name);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    selectedAlbum === album.name
                      ? "bg-indigo-500 text-white"
                      : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {album.name}
                  <span className="opacity-70">{album.count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Top tags filter row */}
          {topTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Tag className="h-3 w-3" /> Tags:
              </span>
              {topTags.map((tag) => {
                const active = selectedTag === tag.name;
                return (
                  <button
                    key={tag.name}
                    type="button"
                    onClick={() => {
                      setSelectedTag(active ? "" : tag.name);
                      setPage(1);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs transition ${
                      active
                        ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50"
                        : "bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-slate-200"
                    }`}
                  >
                    #{tag.name}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Honest Error State */}
        {error && (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-rose-500/30 bg-rose-500/10 p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <h2 className="text-sm font-semibold text-rose-200">
                  Không thể kết nối cơ sở dữ liệu
                </h2>
                <p className="mt-1 text-xs text-rose-200/80">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void fetchGallery()}
              className="rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Loading Overlay for filter changes */}
        {loading && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 text-slate-400">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
            <p className="mt-3 text-sm">Đang tải thư viện ảnh...</p>
          </div>
        )}

        {/* Honest Empty State (zero fabricated placeholder images) */}
        {!loading && !error && items.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/12 bg-white/[0.02] px-6 py-20 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-indigo-500/15 text-indigo-300">
              <ImageIcon className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-white">
              {debouncedQuery || selectedAlbum !== "all" || selectedTag
                ? "Không tìm thấy ảnh phù hợp"
                : "Thư viện ảnh của bạn đang trống"}
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-400">
              {debouncedQuery || selectedAlbum !== "all" || selectedTag
                ? "Hãy thử đổi từ khóa tìm kiếm hoặc xóa bộ lọc album/tag hiện tại."
                : "Tải lên bức ảnh đầu tiên để lưu giữ nguyên chất lượng gốc trên Cloudinary và tạo link chia sẻ đẹp cho Facebook, Zalo, Telegram."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {(debouncedQuery || selectedAlbum !== "all" || selectedTag) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setDebouncedQuery("");
                    setSelectedAlbum("all");
                    setSelectedTag("");
                    setPage(1);
                  }}
                  className="rounded-2xl border border-white/15 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/10"
                >
                  Xóa bộ lọc
                </button>
              )}
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 hover:bg-indigo-400"
              >
                <CloudUpload className="h-4 w-4" />
                Tải ảnh đầu tiên lên
              </button>
            </div>
          </div>
        )}

        {/* Responsive Masonry Image Gallery */}
        {items.length > 0 && (
          <section
            aria-label="Thư viện ảnh"
            className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4 space-y-4"
          >
            {items.map((image, index) => {
              // Modern Web Guidance: elevate LCP priority for top 2 images only, lazy-load below the fold
              const isHighPriority = index < 2;
              return (
                <article
                  key={image.id}
                  className="group relative break-inside-avoid overflow-hidden rounded-2xl border border-white/10 bg-[#111521] transition hover:border-indigo-400/40"
                >
                  <button
                    type="button"
                    onClick={() => setActiveImage(image)}
                    className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    <div className="relative overflow-hidden bg-[#0a0d14]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={buildThumbnailUrl(image.secureUrl, 800)}
                        srcSet={buildResponsiveSrcSet(image.secureUrl)}
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
                        alt={image.title}
                        width={image.width}
                        height={image.height}
                        fetchPriority={isHighPriority ? "high" : undefined}
                        loading={isHighPriority ? undefined : "lazy"}
                        decoding="async"
                        className="h-auto w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 transition group-hover:opacity-100" />
                    </div>
                  </button>

                  {/* Quick Hover Floating Actions */}
                  <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5 opacity-100 sm:opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleQuickShare(image);
                      }}
                      title="Chia sẻ link ảnh"
                      aria-label={`Chia sẻ ${image.title}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-black/70 text-white backdrop-blur-md transition hover:bg-indigo-500"
                    >
                      <Share2 className="h-4 w-4" />
                    </button>

                    <a
                      href={`/api/images/${image.id}/download`}
                      onClick={(e) => e.stopPropagation()}
                      title="Tải ảnh gốc về máy"
                      aria-label={`Tải ảnh gốc ${image.title}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/90 text-slate-950 backdrop-blur-md transition hover:bg-emerald-400"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                  </div>

                  {/* Card Footer */}
                  <div className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveImage(image)}
                        className="truncate text-left text-sm font-semibold text-white hover:text-indigo-300"
                      >
                        {image.title}
                      </button>
                      <span className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-300">
                        {image.format}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">{image.album}</span>
                      <span className="inline-flex shrink-0 items-center gap-2.5">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3 w-3" /> {image.viewCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Download className="h-3 w-3" /> {image.downloadCount}
                        </span>
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {/* Pagination */}
        {data && data.pagination.totalPages > 1 && (
          <nav
            aria-label="Phân trang"
            className="flex items-center justify-center gap-3 pt-4"
          >
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
            >
              Trang trước
            </button>
            <span className="text-xs text-slate-400">
              Trang <strong className="text-white">{page}</strong> /{" "}
              {data.pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={page >= data.pagination.totalPages || loading}
              onClick={() =>
                setPage((p) => Math.min(data.pagination.totalPages, p + 1))
              }
              className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
            >
              Trang sau
            </button>
          </nav>
        )}
      </main>

      {/* Quick toast */}
      {quickToast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-2xl border border-emerald-400/30 bg-[#0f1722]/95 px-4 py-3 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md"
        >
          {quickToast}
        </div>
      )}

      {/* Upload Modal */}
      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        existingAlbums={albums.map((a) => a.name)}
        passcodeRequired={data?.passcodeRequired ?? false}
        savedPasscode={savedPasscode}
        onSavePasscode={setSavedPasscode}
        onUploaded={() => {
          setPage(1);
          void fetchGallery({ page: 1 });
        }}
      />

      {/* Image Detail Lightbox Modal */}
      <ImageDetailDialog
        image={activeImage}
        onClose={() => setActiveImage(null)}
        passcodeRequired={data?.passcodeRequired ?? false}
        savedPasscode={savedPasscode}
        onSavePasscode={setSavedPasscode}
        onUpdated={(updated) => {
          setActiveImage(updated);
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.map((item) =>
                    item.id === updated.id ? updated : item
                  ),
                }
              : prev
          );
        }}
        onDeleted={(deletedId) => {
          setActiveImage(null);
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.filter((item) => item.id !== deletedId),
                  stats: {
                    ...prev.stats,
                    totalImages: Math.max(0, prev.stats.totalImages - 1),
                  },
                }
              : prev
          );
          void fetchGallery();
        }}
      />
    </div>
  );
}

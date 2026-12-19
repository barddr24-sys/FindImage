"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Folder,
  HardDrive,
  Loader2,
  Maximize2,
  Pencil,
  Save,
  Share2,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import {
  buildThumbnailUrl,
  buildVideoPosterUrl,
  formatBytes,
} from "@/lib/imageUrls";
import { formatDuration, getFileCategoryLabel } from "@/lib/fileTypes";
import type { ImageDTO } from "@/lib/types";
import { ShareActions } from "./ShareActions";
import { FileCategoryBadgeIcon } from "./MediaPreviewTile";
import { PdfViewer } from "./PdfViewer";

interface ImageDetailDialogProps {
  image: ImageDTO | null;
  onClose: () => void;
  isAdmin?: boolean;
  passcodeRequired: boolean;
  savedPasscode: string;
  onSavePasscode: (passcode: string) => void;
  onUpdated: (updated: ImageDTO) => void;
  onDeleted: (deletedId: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
  positionLabel?: string;
}

export function ImageDetailDialog({
  image,
  onClose,
  isAdmin = true,
  passcodeRequired,
  savedPasscode,
  onSavePasscode,
  onUpdated,
  onDeleted,
  onPrev,
  onNext,
  positionLabel,
}: ImageDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const titleId = useId();

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editAlbum, setEditAlbum] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [passcode, setPasscode] = useState(savedPasscode);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setPasscode(savedPasscode);
  }, [savedPasscode]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (image && !dialog.open) {
      dialog.showModal();
    } else if (!image && dialog.open) {
      dialog.close();
    }
  }, [image]);

  // Reset form state & track view when opening a new image
  useEffect(() => {
    if (!image) return;
    setIsEditing(false);
    setConfirmDelete(false);
    setErrorMsg(null);
    setEditTitle(image.title);
    setEditAlbum(image.album);
    setEditTags(image.tags.join(", "));
    setEditDescription(image.description);

    // Track real view in MongoDB
    let cancelled = false;
    fetch(`/api/images/${image.id}?trackView=1`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { item?: ImageDTO } | null) => {
        if (!cancelled && data?.item) {
          onUpdated(data.item);
        }
      })
      .catch(() => {
        // Non-blocking
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image?.id]);

  // Fallback for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!image) return;

    setSaving(true);
    setErrorMsg(null);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (passcode.trim()) {
        headers["x-admin-passcode"] = passcode.trim();
        onSavePasscode(passcode.trim());
      }

      const res = await fetch(`/api/images/${image.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          title: editTitle.trim(),
          album: editAlbum.trim() || "Chung",
          tags: editTags,
          description: editDescription.trim(),
        }),
      });

      const data = (await res.json()) as { item?: ImageDTO; message?: string };
      if (!res.ok || !data.item) {
        throw new Error(data.message || "Không thể cập nhật thông tin ảnh.");
      }

      onUpdated(data.item);
      setIsEditing(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi cập nhật ảnh.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!image) return;
    setDeleting(true);
    setErrorMsg(null);

    try {
      const headers: Record<string, string> = {};
      if (passcode.trim()) {
        headers["x-admin-passcode"] = passcode.trim();
        onSavePasscode(passcode.trim());
      }

      const res = await fetch(`/api/images/${image.id}`, {
        method: "DELETE",
        headers,
      });

      const data = (await res.json()) as { deleted?: boolean; message?: string };
      if (!res.ok || !data.deleted) {
        throw new Error(data.message || "Không thể xóa ảnh.");
      }

      onDeleted(image.id);
      dialogRef.current?.close();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi xóa ảnh.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={onClose}
      className="m-0 sm:m-auto h-[100dvh] max-h-[100dvh] w-full max-w-none sm:h-auto sm:max-h-[92dvh] sm:w-[min(96vw,74rem)] rounded-none sm:rounded-3xl border-0 sm:border sm:border-white/12 bg-[#0e121b] p-0 text-slate-100 shadow-2xl shadow-black/80"
    >
      {image && (
        <div className="grid h-full sm:h-auto sm:max-h-[92dvh] grid-cols-1 overflow-y-auto lg:overflow-hidden lg:grid-cols-[1fr_25rem]">
          {/* Left: Swipeable high-res preview stage */}
          <div
            onTouchStart={(e) => {
              const t = e.changedTouches[0];
              touchStartXRef.current = t.clientX;
              touchStartYRef.current = t.clientY;
            }}
            onTouchEnd={(e) => {
              if (
                touchStartXRef.current === null ||
                touchStartYRef.current === null
              ) {
                return;
              }
              const t = e.changedTouches[0];
              const dx = t.clientX - touchStartXRef.current;
              const dy = t.clientY - touchStartYRef.current;
              touchStartXRef.current = null;
              touchStartYRef.current = null;

              // Horizontal swipe threshold (ignore vertical page scrolling)
              if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                if (dx < 0) onNext?.();
                else onPrev?.();
              }
            }}
            className="relative flex min-h-[46dvh] sm:min-h-[340px] items-center justify-center bg-[#06080d] p-3 pt-14 sm:p-6 lg:max-h-[92dvh]"
          >
            {positionLabel && (
              <span className="absolute left-3.5 top-3.5 sm:left-4 sm:top-4 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-xs font-semibold text-amber-300 backdrop-blur-md">
                {positionLabel}
              </span>
            )}

            {/* Mobile top-right close button directly on stage */}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Đóng xem ảnh"
              className="lg:hidden absolute right-3.5 top-3.5 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/75 text-white backdrop-blur-md active:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>

            {onPrev && (
              <button
                type="button"
                onClick={onPrev}
                aria-label="Ảnh trước"
                className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/75 text-white backdrop-blur-md transition hover:bg-amber-400 hover:text-slate-950"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {image.fileCategory === "image" ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={buildThumbnailUrl(image.secureUrl, 1600, "auto")}
                alt={image.title}
                width={image.width || 1200}
                height={image.height || 900}
                className="max-h-[52dvh] lg:max-h-[84dvh] w-auto max-w-full rounded-xl sm:rounded-2xl object-contain shadow-2xl select-none"
              />
            ) : image.fileCategory === "video" ? (
              <video
                key={image.id}
                src={image.secureUrl}
                poster={buildVideoPosterUrl(image.secureUrl, 1200)}
                controls
                playsInline
                preload="metadata"
                className="max-h-[54dvh] lg:max-h-[82dvh] w-full max-w-full rounded-xl sm:rounded-2xl bg-black shadow-2xl"
              />
            ) : image.fileCategory === "audio" ? (
              <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-3xl border border-violet-400/25 bg-gradient-to-br from-violet-500/15 via-slate-900 to-slate-950 p-8 text-center shadow-2xl">
                <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-violet-500/20">
                  <FileCategoryBadgeIcon
                    category="audio"
                    format={image.format}
                    className="h-10 w-10"
                  />
                </div>
                <div className="space-y-1">
                  <p className="text-base font-semibold text-white">
                    {image.originalFilename || image.title}
                  </p>
                  <p className="text-xs text-slate-400">
                    {image.format.toUpperCase()} • {formatBytes(image.bytes)}
                    {image.duration > 0
                      ? ` • ${formatDuration(image.duration)}`
                      : ""}
                  </p>
                </div>
                <audio
                  key={image.id}
                  src={image.secureUrl}
                  controls
                  className="w-full"
                />
              </div>
            ) : image.fileCategory === "pdf" ? (
              <PdfViewer
                key={image.id}
                imageId={image.id}
                title={image.originalFilename || image.title}
                className="h-[58dvh] lg:h-[82dvh]"
              />
            ) : (
              <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center shadow-2xl">
                <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/[0.06]">
                  <FileCategoryBadgeIcon
                    category={image.fileCategory}
                    format={image.format}
                    className="h-11 w-11"
                  />
                </div>
                <div className="space-y-1">
                  <p className="break-words text-base font-semibold text-white">
                    {image.originalFilename || image.title}
                  </p>
                  <p className="text-xs text-slate-400">
                    {getFileCategoryLabel(image.fileCategory)} •{" "}
                    {image.format.toUpperCase()} • {formatBytes(image.bytes)}
                  </p>
                </div>
                <a
                  href={`/api/images/${image.id}/download`}
                  className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <Download className="h-4 w-4" />
                  Tải tệp gốc về máy
                </a>
              </div>
            )}

            {onNext && (
              <button
                type="button"
                onClick={onNext}
                aria-label="Ảnh tiếp theo"
                className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/75 text-white backdrop-blur-md transition hover:bg-amber-400 hover:text-slate-950"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}

            {(onPrev || onNext) && (
              <span className="sm:hidden absolute bottom-3 left-3.5 rounded-full bg-black/60 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-sm">
                Vuốt trái / phải để chuyển ảnh
              </span>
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
                title="Mở tệp gốc trong tab mới"
                className="absolute bottom-3 right-3.5 sm:bottom-4 sm:right-4 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/75 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-md transition hover:bg-black/90"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Mở toàn màn hình
              </a>
            )}
          </div>

          {/* Right: Info, download & social share */}
          <div className="flex flex-col border-t border-white/10 lg:max-h-[92dvh] lg:border-l lg:border-t-0 pb-safe lg:pb-0">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h1 id={titleId} className="truncate text-base sm:text-lg font-semibold text-white">
                  {image.title}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-indigo-300">
                    <Folder className="h-3 w-3" />
                    {image.album}
                  </span>
                  <span className="uppercase">{image.format}</span>
                  {image.width > 0 && image.height > 0 ? (
                    <span>
                      {image.width} × {image.height}
                    </span>
                  ) : image.duration > 0 ? (
                    <span>{formatDuration(image.duration)}</span>
                  ) : (
                    <span>{getFileCategoryLabel(image.fileCategory)}</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="Đóng xem chi tiết ảnh"
                className="hidden lg:inline-flex shrink-0 rounded-xl p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 lg:overflow-y-auto p-4 sm:p-5 space-y-4 sm:space-y-5">
              {/* Primary Download Original CTA */}
              <div className="space-y-2">
                <a
                  href={`/api/images/${image.id}/download`}
                  onClick={() => {
                    onUpdated({
                      ...image,
                      downloadCount: image.downloadCount + 1,
                    });
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-950/40 transition hover:bg-emerald-400"
                >
                  <Download className="h-4 w-4" />
                  Tải tệp gốc về máy ({formatBytes(image.bytes)})
                </a>

                <Link
                  href={`/images/${image.id}`}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Mở trang chia sẻ riêng (/images/{image.id.slice(-6)})
                </Link>
              </div>

              {/* Share panel */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Chia sẻ qua mạng xã hội
                </h2>
                <ShareActions
                  image={image}
                  compact
                  onShareTracked={(count) =>
                    onUpdated({ ...image, shareCount: count })
                  }
                />
              </div>

              {/* Description & Metadata or Edit Form */}
              {isEditing ? (
                <form onSubmit={handleSaveEdit} className="space-y-3 rounded-2xl border border-indigo-400/30 bg-indigo-500/5 p-4">
                  <div className="text-xs font-semibold text-indigo-300">
                    Chỉnh sửa thông tin ảnh
                  </div>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="Tiêu đề"
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={editAlbum}
                    onChange={(e) => setEditAlbum(e.target.value)}
                    placeholder="Album"
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="Tags (cách nhau bằng dấu phẩy)"
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Mô tả"
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                  />
                  {passcodeRequired && (
                    <input
                      type="password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Admin Passcode"
                      className="w-full rounded-xl border border-amber-400/30 bg-black/40 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="rounded-lg px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Lưu thay đổi
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3 text-sm">
                  {image.description && (
                    <p className="leading-relaxed text-slate-300">
                      {image.description}
                    </p>
                  )}

                  {image.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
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
                    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-2.5">
                      <div className="flex items-center gap-1 text-slate-500">
                        <HardDrive className="h-3.5 w-3.5" /> Dung lượng gốc
                      </div>
                      <div className="mt-1 font-medium text-slate-200">
                        {formatBytes(image.bytes)}
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-2.5">
                      <div className="flex items-center gap-1 text-slate-500">
                        <Calendar className="h-3.5 w-3.5" /> Ngày tải lên
                      </div>
                      <div className="mt-1 font-medium text-slate-200">
                        {new Date(image.createdAt).toLocaleDateString("vi-VN")}
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-2.5">
                      <div className="flex items-center gap-1 text-slate-500">
                        <Eye className="h-3.5 w-3.5" /> Lượt xem / Tải
                      </div>
                      <div className="mt-1 font-medium text-slate-200">
                        {image.viewCount} xem • {image.downloadCount} tải
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-2.5">
                      <div className="flex items-center gap-1 text-slate-500">
                        <Share2 className="h-3.5 w-3.5" /> Lượt chia sẻ
                      </div>
                      <div className="mt-1 font-medium text-slate-200">
                        {image.shareCount}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {errorMsg && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {errorMsg}
                </p>
              )}
            </div>

            {/* Footer admin actions (hidden for public Zalo viewers) */}
            {isAdmin && (
              <div className="flex items-center justify-between gap-2 border-t border-white/10 px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing((v) => !v);
                    setConfirmDelete(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {isEditing ? "Đóng sửa" : "Chỉnh sửa"}
                </button>

                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    {passcodeRequired && (
                      <input
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Passcode"
                        className="w-28 rounded-lg border border-amber-400/30 bg-black/40 px-2 py-1 text-xs text-white focus:outline-none"
                      />
                    )}
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => void handleDelete()}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                    >
                      {deleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Xác nhận xóa
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl px-2.5 py-2 text-xs text-slate-400 hover:bg-white/10"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa ảnh
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}


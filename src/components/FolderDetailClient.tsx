"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckSquare,
  ClipboardPaste,
  CloudUpload,
  Copy,
  Download,
  FileText,
  Folder,
  GripHorizontal,
  Layers,
  LayoutGrid,
  Link2,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  Rows3,
  Save,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  buildThumbnailUrl,
  buildVideoPosterUrl,
  formatBytes,
} from "@/lib/imageUrls";
import { getFileCategoryLabel } from "@/lib/fileTypes";
import { copyTextSafely } from "@/lib/clipboard";
import {
  copyActualImageToClipboard,
  copyMergedImagesToClipboard,
  downloadSelectedImageFiles,
  extractImagesFromClipboardEvent,
  readImagesFromSystemClipboard,
  shareImageFilesDirectly,
  shareOrDownloadMergedImage,
  shareOrDownloadPdf,
} from "@/lib/shareFiles";
import type { FolderDetailDTO, ImageDTO } from "@/lib/types";
import { UploadDialog } from "./UploadDialog";
import { ImageDetailDialog } from "./ImageDetailDialog";
import { MediaPreviewTile } from "./MediaPreviewTile";

interface FolderDetailClientProps {
  initialDetail: FolderDetailDTO;
  isAdmin: boolean;
}

export function FolderDetailClient({
  initialDetail,
  isAdmin,
}: FolderDetailClientProps) {
  const router = useRouter();
  const [folder, setFolder] = useState(initialDetail.folder);
  const [images, setImages] = useState<ImageDTO[]>(initialDetail.images);
  const [passcodeRequired] = useState(initialDetail.passcodeRequired);
  const [savedPasscode, setSavedPasscode] = useState("");

  const [layoutMode, setLayoutMode] = useState<"grid" | "vertical">("grid");
  const [reorderMode, setReorderMode] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderDirty, setOrderDirty] = useState(false);

  // Multi-select photo sender (like picking photos from device gallery to send to Zalo)
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sendingSelected, setSendingSelected] = useState(false);
  const [mergingSelected, setMergingSelected] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfProgressText, setPdfProgressText] = useState("");
  const [sendProgressText, setSendProgressText] = useState("");
  const [copyingPhoto, setCopyingPhoto] = useState(false);
  const [stepSendIndex, setStepSendIndex] = useState<number | null>(null);
  // Zalo's Share Sheet reverses incoming multi-file arrays (LIFO); enabled by default so [1, 2] lands as [1, 2] in Zalo
  const [zaloReverseFix, setZaloReverseFix] = useState(true);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [pastedUploadFiles, setPastedUploadFiles] = useState<File[]>([]);
  const [copiedCardId, setCopiedCardId] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const [editingFolder, setEditingFolder] = useState(false);
  const [folderNameInput, setFolderNameInput] = useState(
    initialDetail.folder.name
  );
  const [folderDescInput, setFolderDescInput] = useState(
    initialDetail.folder.description
  );
  const [savingFolder, setSavingFolder] = useState(false);

  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState(false);
  const [deletingFolder, setDeletingFolder] = useState(false);

  const [zipping, setZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Keyboard arrow navigation when Lightbox is open
  useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        setActiveIndex((idx) => (idx !== null && idx > 0 ? idx - 1 : idx));
      } else if (e.key === "ArrowRight") {
        setActiveIndex((idx) =>
          idx !== null && idx < images.length - 1 ? idx + 1 : idx
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, images.length]);

  // Global Ctrl+V / Cmd+V anywhere inside the folder (Admin only)
  useEffect(() => {
    if (!isAdmin || uploadOpen) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = extractImagesFromClipboardEvent(event);
      if (files.length > 0) {
        event.preventDefault();
        setPastedUploadFiles(files);
        setUploadOpen(true);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [isAdmin, uploadOpen]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  async function refreshFolder() {
    try {
      const res = await fetch(`/api/folders/${folder.slug}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as FolderDetailDTO;
      setFolder(data.folder);
      setImages(data.images);
      setOrderDirty(false);
    } catch {
      // ignore
    }
  }

  function getShareUrl() {
    if (typeof window === "undefined") return `/folders/${folder.slug}`;
    return `${window.location.origin}/folders/${folder.slug}`;
  }

  async function trackFolderShare() {
    try {
      const res = await fetch(`/api/folders/${folder.slug}/share`, {
        method: "POST",
      });
      if (res.ok) {
        const json = (await res.json()) as { shareCount?: number };
        if (typeof json.shareCount === "number") {
          setFolder((prev) => ({ ...prev, shareCount: json.shareCount! }));
        }
      }
    } catch {
      // non-blocking
    }
  }

  function enterSelectMode() {
    setReorderMode(false);
    setEditingFolder(false);
    setErrorMsg(null);
    setSelectMode(true);
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds([]);
    setStepSendIndex(null);
    setErrorMsg(null);
  }

  function toggleSelectImage(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (selectedIds.length === images.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(images.map((img) => img.id));
    }
  }

  // Keep exact selection order (or folder order when all selected)
  const selectedImages: ImageDTO[] = selectedIds
    .map((id) => images.find((img) => img.id === id))
    .filter((img): img is ImageDTO => Boolean(img));

  const folderPhotoOnly = images.filter((i) => i.fileCategory === "image");
  const selectedPhotoOnly = selectedImages.filter(
    (i) => i.fileCategory === "image"
  );

  async function handleSendSelectedFiles(targetImages?: ImageDTO[]) {
    const list = targetImages ?? selectedImages;
    if (list.length === 0 || sendingSelected) return;

    setSendingSelected(true);
    setSendProgressText(`Đang chuẩn bị 0/${list.length} ảnh...`);
    setErrorMsg(null);

    try {
      const result = await shareImageFilesDirectly(
        list,
        (loaded, total) => {
          setSendProgressText(`Đang chuẩn bị ${loaded}/${total} ảnh...`);
        },
        { reverseOrder: list.length >= 2 && zaloReverseFix }
      );

      if (result.status === "shared") {
        showToast(`Đã gửi ${result.count} ảnh gốc qua ứng dụng!`);
        if (!targetImages) {
          exitSelectMode();
        }
      } else if (result.status === "needs_https" || result.status === "unsupported" || result.status === "error") {
        setErrorMsg(result.message);
      }
    } finally {
      setSendingSelected(false);
      setSendProgressText("");
    }
  }

  async function handleExportAndSharePdf(targetImages?: ImageDTO[]) {
    const rawList = targetImages ?? selectedImages;
    const list = rawList.filter((i) => i.fileCategory === "image");
    if (list.length === 0 || exportingPdf) {
      if (list.length === 0) {
        setErrorMsg("Chức năng xuất PDF áp dụng cho các tệp ảnh.");
      }
      return;
    }
    setExportingPdf(true);
    setPdfProgressText(`Đang tạo PDF 0/${list.length}...`);
    setErrorMsg(null);

    try {
      const pdfTitle =
        targetImages && targetImages.length === images.length
          ? folder.name
          : `${folder.name}-${list.length}-trang`;

      const result = await shareOrDownloadPdf(list, pdfTitle, {
        onProgress: (cur, total) => {
          setPdfProgressText(`Đang tạo PDF ${cur}/${total}...`);
        },
      });

      if (result.status === "shared") {
        showToast(
          result.downloaded
            ? `Đã xuất file PDF ${list.length} trang đúng thứ tự (${result.filename}) — kéo thả hoặc gửi ngay sang Zalo!`
            : `Đã gửi file PDF ${list.length} trang đúng thứ tự (${result.filename}) sang Zalo!`
        );
        if (!targetImages) {
          exitSelectMode();
        }
      } else if (result.status === "error") {
        setErrorMsg(result.message);
      }
    } finally {
      setExportingPdf(false);
      setPdfProgressText("");
    }
  }

  async function handleMergeAndSendSelected() {
    if (selectedPhotoOnly.length < 2 || mergingSelected) return;
    setMergingSelected(true);
    setErrorMsg(null);

    try {
      const result = await shareOrDownloadMergedImage(
        selectedPhotoOnly,
        `${folder.name}-ghep-${selectedPhotoOnly.length}-anh`
      );
      if (result.status === "shared") {
        showToast(
          result.downloaded
            ? `Đã lưu ảnh ghép HD (${selectedPhotoOnly.length} ảnh đúng thứ tự 1→${selectedPhotoOnly.length}) về máy!`
            : `Đã ghép ${selectedPhotoOnly.length} ảnh đúng thứ tự thành 1 ảnh HD gửi sang Zalo!`
        );
        exitSelectMode();
      } else if (result.status === "error") {
        setErrorMsg(result.message);
      }
    } finally {
      setMergingSelected(false);
    }
  }

  async function handleSendCurrentStepImage() {
    if (
      stepSendIndex === null ||
      !selectedImages[stepSendIndex] ||
      sendingSelected
    ) {
      return;
    }

    const currentImg = selectedImages[stepSendIndex];
    setSendingSelected(true);
    setErrorMsg(null);

    try {
      const result = await shareImageFilesDirectly([currentImg]);
      if (result.status === "shared") {
        if (stepSendIndex + 1 < selectedImages.length) {
          const nextStep = stepSendIndex + 1;
          setStepSendIndex(nextStep);
          showToast(
            `Đã gửi ảnh ${stepSendIndex + 1}/${selectedImages.length} — bấm gửi tiếp ảnh ${nextStep + 1}!`
          );
        } else {
          showToast(
            `Hoàn tất gửi đủ ${selectedImages.length} ảnh đúng thứ tự sang Zalo!`
          );
          exitSelectMode();
        }
      } else if (
        result.status === "needs_https" ||
        result.status === "unsupported" ||
        result.status === "error"
      ) {
        setErrorMsg(result.message);
      }
    } finally {
      setSendingSelected(false);
    }
  }

  async function handleQuickCopyCardImage(image: ImageDTO) {
    setErrorMsg(null);
    const res = await copyActualImageToClipboard(image);
    if (res.ok) {
      setCopiedCardId(image.id);
      showToast(res.message);
      window.setTimeout(() => {
        setCopiedCardId((curr) => (curr === image.id ? null : curr));
      }, 2000);
    } else {
      setErrorMsg(res.message);
    }
  }

  async function handlePasteFromToolbar() {
    setErrorMsg(null);
    const res = await readImagesFromSystemClipboard();
    if (res.files.length > 0) {
      setPastedUploadFiles(res.files);
      setUploadOpen(true);
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  }

  async function handleCopySelectedPhotoOrMerged() {
    if (selectedPhotoOnly.length === 0 || copyingPhoto) return;
    setCopyingPhoto(true);
    setErrorMsg(null);
    try {
      const res =
        selectedPhotoOnly.length === 1
          ? await copyActualImageToClipboard(selectedPhotoOnly[0])
          : await copyMergedImagesToClipboard(selectedPhotoOnly);
      if (res.ok) {
        showToast(res.message);
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setCopyingPhoto(false);
    }
  }

  async function handleDownloadBundle(targetImages?: ImageDTO[]) {
    const list = targetImages ?? images;
    if (list.length === 0 || zipping) return;
    setZipping(true);
    setZipProgress(0);
    setErrorMsg(null);

    try {
      const zipName =
        targetImages && targetImages.length < images.length
          ? `${folder.name} (${targetImages.length} anh)`
          : folder.name;
      await downloadSelectedImageFiles(list, zipName, setZipProgress);
      showToast(
        list.length === 1
          ? `Đang tải ảnh gốc "${list[0].title}" về máy!`
          : `Đã tải ${list.length} ảnh gốc (${zipName}.zip)!`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể tải ảnh, vui lòng thử tải từng ảnh gốc."
      );
    } finally {
      setZipping(false);
      setZipProgress(0);
    }
  }

  async function handleCopyFolderLink() {
    const url = getShareUrl();
    const ok = await copyTextSafely(url);
    if (ok) {
      setCopiedLink(true);
      showToast(
        "Đã copy link thư mục — dán vào Zalo để người nhận xem đúng thứ tự!"
      );
      void trackFolderShare();
      window.setTimeout(() => setCopiedLink(false), 2200);
    } else {
      setErrorMsg(
        "Không thể sao chép tự động, vui lòng copy URL trên thanh địa chỉ."
      );
    }
  }

  function handleOpenSocial(platform: "zalo" | "facebook" | "telegram") {
    const url = getShareUrl();
    const encodedUrl = encodeURIComponent(url);
    const encodedText = encodeURIComponent(
      `${folder.name} (${images.length} ảnh gốc)`
    );

    void trackFolderShare();

    if (platform === "zalo") {
      void copyTextSafely(url);
      showToast("Đã copy sẵn link thư mục để bạn dán nhanh vào Zalo!");
      window.open(
        `https://zalo.me/share?url=${encodedUrl}`,
        "_blank",
        "noopener,noreferrer,width=640,height=640"
      );
    } else if (platform === "facebook") {
      window.open(
        `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
        "_blank",
        "noopener,noreferrer,width=640,height=640"
      );
    } else {
      window.open(
        `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
        "_blank",
        "noopener,noreferrer,width=640,height=640"
      );
    }
  }

  function moveImage(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setOrderDirty(true);
  }

  function sortNaturallyByFilename() {
    setImages((prev) =>
      [...prev].sort((a, b) =>
        (a.originalFilename || a.title).localeCompare(
          b.originalFilename || b.title,
          "vi",
          { numeric: true, sensitivity: "base" }
        )
      )
    );
    setOrderDirty(true);
  }

  async function saveOrderToServer() {
    setSavingOrder(true);
    setErrorMsg(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (savedPasscode.trim()) {
        headers["x-admin-passcode"] = savedPasscode.trim();
      }

      const res = await fetch(`/api/folders/${folder.slug}/reorder`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ imageIds: images.map((img) => img.id) }),
      });

      const data = (await res.json()) as {
        reordered?: boolean;
        message?: string;
      };

      if (!res.ok || !data.reordered) {
        throw new Error(data.message || "Không thể lưu thứ tự mới.");
      }

      setOrderDirty(false);
      setReorderMode(false);
      showToast(
        "Đã lưu thứ tự ảnh — người nhận link Zalo sẽ thấy đúng thứ tự này!"
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi lưu thứ tự.");
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleSaveFolderMeta(e: React.FormEvent) {
    e.preventDefault();
    setSavingFolder(true);
    setErrorMsg(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (savedPasscode.trim()) {
        headers["x-admin-passcode"] = savedPasscode.trim();
      }

      const res = await fetch(`/api/folders/${folder.slug}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          name: folderNameInput.trim(),
          description: folderDescInput.trim(),
        }),
      });

      const data = (await res.json()) as {
        folder?: { id: string; name: string; slug: string; description: string };
        message?: string;
      };

      if (!res.ok || !data.folder) {
        throw new Error(data.message || "Không thể cập nhật thư mục.");
      }

      const nextSlug = data.folder.slug;
      setFolder((prev) => ({
        ...prev,
        name: data.folder!.name,
        slug: nextSlug,
        description: data.folder!.description,
      }));
      setEditingFolder(false);
      showToast("Đã cập nhật tên thư mục.");

      if (nextSlug !== folder.slug) {
        router.replace(`/folders/${nextSlug}`);
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Lỗi cập nhật thư mục."
      );
    } finally {
      setSavingFolder(false);
    }
  }

  async function handleDeleteFolder() {
    setDeletingFolder(true);
    setErrorMsg(null);
    try {
      const headers: Record<string, string> = {};
      if (savedPasscode.trim()) {
        headers["x-admin-passcode"] = savedPasscode.trim();
      }

      const res = await fetch(`/api/folders/${folder.slug}`, {
        method: "DELETE",
        headers,
      });

      const data = (await res.json()) as { deleted?: boolean; message?: string };
      if (!res.ok || !data.deleted) {
        throw new Error(data.message || "Không thể xóa thư mục.");
      }

      router.push("/");
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi xóa thư mục.");
      setDeletingFolder(false);
    }
  }

  const activeImage =
    activeIndex !== null && images[activeIndex] ? images[activeIndex] : null;
  const totalBytes = images.reduce((acc, i) => acc + i.bytes, 0);

  return (
    <div className="min-h-[100dvh] bg-[#0b0d13] pb-28 sm:pb-24 text-slate-100">
      {/* Compact Sticky Top Bar (avoid heavy mobile backdrop-blur for 60fps scroll) */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#0b0d13]/96 sm:bg-[#0b0d13]/88 sm:backdrop-blur-md pt-safe">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2.5 px-3.5 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            {isAdmin ? (
              <Link
                href="/"
                aria-label="Quay lại danh sách thư mục"
                className="inline-flex h-10 w-10 sm:w-auto sm:px-3 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Thư mục</span>
              </Link>
            ) : (
              <div
                title="FindImage"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950"
              >
                <Sparkles className="h-4 w-4" />
              </div>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                <Folder className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm sm:text-lg font-bold text-white">
                  {folder.name}
                </h1>
                <p className="truncate text-[11px] text-slate-400">
                  {selectMode
                    ? `Đã chọn ${selectedIds.length} / ${images.length} ảnh`
                    : `${images.length} ảnh gốc • ${formatBytes(totalBytes)}`}
                </p>
              </div>
            </div>
          </div>

          {/* Mobile top-right controls */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            {images.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  selectMode ? exitSelectMode() : enterSelectMode()
                }
                className={`inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition ${
                  selectMode
                    ? "bg-white/15 text-white"
                    : "bg-indigo-500/20 text-indigo-200 border border-indigo-400/30"
                }`}
              >
                {selectMode ? (
                  <>
                    <X className="h-3.5 w-3.5" />
                    Xong
                  </>
                ) : (
                  <>
                    <CheckSquare className="h-3.5 w-3.5" />
                    Chọn gửi
                  </>
                )}
              </button>
            )}

            <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-black/40 p-0.5">
              <button
                type="button"
                onClick={() => setLayoutMode("grid")}
                aria-label="Chế độ lưới"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                  layoutMode === "grid"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400"
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("vertical")}
                aria-label="Chế độ cuộn dọc"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                  layoutMode === "vertical"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400"
                }`}
              >
                <Rows3 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Desktop/Tablet header action buttons */}
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            {images.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  selectMode ? exitSelectMode() : enterSelectMode()
                }
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  selectMode
                    ? "bg-white/15 text-white border border-white/20"
                    : "bg-indigo-500 text-white shadow-lg shadow-indigo-950/40 hover:bg-indigo-400"
                }`}
              >
                {selectMode ? (
                  <>
                    <X className="h-4 w-4" />
                    Thoát chọn ảnh
                  </>
                ) : (
                  <>
                    <CheckSquare className="h-4 w-4" />
                    Chọn ảnh gửi trực tiếp
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyFolderLink()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-950/40 transition hover:bg-blue-400"
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4" />
                  Đã copy link
                </>
              ) : (
                <>
                  <Link2 className="h-4 w-4" />
                  Copy link thư mục
                </>
              )}
            </button>

            {images.length > 0 && (
              <button
                type="button"
                disabled={zipping}
                onClick={() => void handleDownloadBundle()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {zipping ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {zipProgress}%
                  </>
                ) : (
                  <>
                    <Archive className="h-4 w-4" />
                    Tải tất cả (.zip)
                  </>
                )}
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-300"
              >
                <CloudUpload className="h-4 w-4" />
                Thêm ảnh
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8 space-y-4 sm:space-y-5">
        {/* Selection Mode Banner (like phone gallery picker) */}
        {selectMode && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-400/40 bg-indigo-500/15 px-4 py-3">
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-semibold text-indigo-100">
                Chạm vào từng ảnh theo thứ tự muốn gửi (như chọn ảnh từ máy)
              </p>
              <p className="text-[11px] text-indigo-200/80">
                Đã chọn <strong>{selectedIds.length}</strong> ảnh • Số thứ tự{" "}
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-500 text-[10px] font-bold text-white">
                  1
                </span>{" "}
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-500 text-[10px] font-bold text-white">
                  2
                </span>{" "}
                là thứ tự gửi sang Zalo / Messenger.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="min-h-9 rounded-xl border border-indigo-300/35 bg-black/30 px-3 py-1.5 text-xs font-semibold text-indigo-100 hover:bg-black/50"
              >
                {selectedIds.length === images.length
                  ? "Bỏ chọn tất cả"
                  : `Chọn tất cả (${images.length})`}
              </button>
              <button
                type="button"
                onClick={exitSelectMode}
                className="min-h-9 rounded-xl px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
              >
                Hủy
              </button>
            </div>
          </section>
        )}

        {/* Toolbar */}
        {!selectMode && (
          <section className="rounded-2xl sm:rounded-3xl border border-white/10 bg-white/[0.025] p-3 sm:p-4 space-y-3">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {folderPhotoOnly.length > 0 && (
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void handleExportAndSharePdf(folderPhotoOnly)}
                    className="inline-flex shrink-0 min-h-9 items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-50"
                  >
                    {exportingPdf ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {pdfProgressText || "Đang tạo PDF..."}
                      </>
                    ) : (
                      <>
                        <FileText className="h-3.5 w-3.5" />
                        Xuất & gửi PDF ({folderPhotoOnly.length} ảnh)
                      </>
                    )}
                  </button>
                )}

                {images.length > 0 && (
                  <button
                    type="button"
                    disabled={sendingSelected}
                    onClick={() => void handleSendSelectedFiles(images)}
                    className="inline-flex shrink-0 min-h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow transition hover:brightness-110 disabled:opacity-50"
                  >
                    {sendingSelected ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {sendProgressText || "Đang gom ảnh..."}
                      </>
                    ) : (
                      <>
                        <Smartphone className="h-3.5 w-3.5" />
                        Gửi cả {images.length} file ảnh
                      </>
                    )}
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handlePasteFromToolbar()}
                    title="Dán ảnh từ bộ nhớ tạm (hoặc bấm Ctrl+V)"
                    className="inline-flex shrink-0 min-h-9 items-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    Dán ảnh
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleOpenSocial("zalo")}
                  className="inline-flex shrink-0 min-h-9 items-center gap-1.5 rounded-xl border border-blue-400/30 bg-blue-500/15 px-3 py-1.5 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/25"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Link Zalo
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenSocial("facebook")}
                  className="inline-flex shrink-0 min-h-9 items-center gap-1.5 rounded-xl border border-[#1877F2]/30 bg-[#1877F2]/15 px-3 py-1.5 text-xs font-semibold text-[#8ab8ff] transition hover:bg-[#1877F2]/25"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Facebook
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenSocial("telegram")}
                  className="inline-flex shrink-0 min-h-9 items-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
                >
                  <Send className="h-3.5 w-3.5" />
                  Telegram
                </button>

                {isAdmin && images.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setReorderMode((v) => !v)}
                    className={`inline-flex sm:hidden shrink-0 min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                      reorderMode
                        ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    <GripHorizontal className="h-3.5 w-3.5" />
                    Sắp xếp
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFolder((v) => !v);
                      setConfirmDeleteFolder(false);
                    }}
                    className="inline-flex sm:hidden shrink-0 min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Sửa
                  </button>
                )}
              </div>

              {/* Desktop layout + reorder + edit controls */}
              <div className="hidden sm:flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-white/10 bg-black/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLayoutMode("grid")}
                    title="Hiển thị dạng lưới (giống máy tính)"
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      layoutMode === "grid"
                        ? "bg-white/15 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Lưới
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode("vertical")}
                    title="Xem cuộn dọc liền mạch từng trang"
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      layoutMode === "vertical"
                        ? "bg-white/15 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Rows3 className="h-3.5 w-3.5" />
                    Cuộn dọc
                  </button>
                </div>

                {isAdmin && images.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setReorderMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      reorderMode
                        ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <GripHorizontal className="h-3.5 w-3.5" />
                    {reorderMode ? "Đang sắp xếp" : "Sắp xếp thứ tự"}
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFolder((v) => !v);
                      setConfirmDeleteFolder(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Đổi tên
                  </button>
                )}
              </div>
            </div>

            {folder.description && !editingFolder && (
              <p className="text-xs text-slate-400">{folder.description}</p>
            )}

            {/* Reorder toolbar */}
            {reorderMode && (
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3.5">
                <p className="text-xs text-amber-100 leading-relaxed">
                  Bấm <strong>← / →</strong> trên từng ảnh để đổi vị trí rồi bấm{" "}
                  <strong>Lưu thứ tự</strong>.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={sortNaturallyByFilename}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-300/30 bg-black/30 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-black/50"
                  >
                    <ArrowDownAZ className="h-3.5 w-3.5" />
                    Xếp 1 → 2 → 3
                  </button>

                  <button
                    type="button"
                    disabled={!orderDirty || savingOrder}
                    onClick={() => void saveOrderToServer()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {savingOrder ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Lưu thứ tự
                  </button>
                </div>
              </div>
            )}

            {/* Folder edit / delete inline panel */}
            {editingFolder && (
              <form
                onSubmit={handleSaveFolderMeta}
                className="space-y-3 rounded-2xl border border-white/12 bg-black/35 p-3.5 sm:p-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={folderNameInput}
                    onChange={(e) => setFolderNameInput(e.target.value)}
                    placeholder="Tên thư mục"
                    className="min-h-11 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-base sm:text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={folderDescInput}
                    onChange={(e) => setFolderDescInput(e.target.value)}
                    placeholder="Mô tả thư mục (hiện khi chia sẻ Zalo)"
                    className="min-h-11 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-base sm:text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>

                {passcodeRequired && (
                  <input
                    type="password"
                    value={savedPasscode}
                    onChange={(e) => setSavedPasscode(e.target.value)}
                    placeholder="Nhập ADMIN_PASSCODE để lưu hoặc xóa thư mục"
                    className="w-full min-h-11 rounded-xl border border-amber-400/30 bg-black/40 px-3 py-2 text-base sm:text-xs text-white focus:outline-none"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {confirmDeleteFolder ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={deletingFolder}
                        onClick={() => void handleDeleteFolder()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        {deletingFolder ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Xóa thư mục & {images.length} ảnh
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFolder(false)}
                        className="min-h-9 px-2 text-xs text-slate-400 hover:text-white"
                      >
                        Hủy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFolder(true)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa thư mục
                    </button>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingFolder(false)}
                      className="min-h-9 rounded-xl px-3 py-1.5 text-xs text-slate-400 hover:bg-white/10"
                    >
                      Đóng
                    </button>
                    <button
                      type="submit"
                      disabled={savingFolder}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                    >
                      {savingFolder ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Lưu
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>
        )}

        {/* Honest Error / Capability Info Box */}
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
          >
            <p className="leading-relaxed">{errorMsg}</p>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Đóng thông báo"
              className="shrink-0 rounded-lg p-1 text-amber-200 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Empty folder state */}
        {images.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/12 bg-white/[0.02] px-5 py-16 text-center">
            <Folder className="h-10 w-10 text-amber-400/70" />
            <h2 className="mt-4 text-base sm:text-lg font-semibold text-white">
              Thư mục này chưa có ảnh nào
            </h2>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300"
              >
                <CloudUpload className="h-4 w-4" />
                Tải ảnh vào thư mục
              </button>
            )}
          </div>
        ) : layoutMode === "grid" ? (
          /* Explorer-style STRICT LEFT-TO-RIGHT ORDERED GRID */
          <section
            aria-label={`Ảnh trong thư mục ${folder.name}`}
            className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4"
          >
            {images.map((image, index) => {
              const isHighPriority = index < 2;
              const selectedOrder = selectedIds.indexOf(image.id);
              const isSelected = selectedOrder !== -1;

              return (
                <article
                  key={image.id}
                  onClick={
                    selectMode ? () => toggleSelectImage(image.id) : undefined
                  }
                  className={`card-cv group relative flex flex-col rounded-2xl border p-2 sm:p-3 transition-colors ${
                    selectMode ? "cursor-pointer select-none" : ""
                  } ${
                    isSelected
                      ? "border-blue-400 bg-blue-500/15 ring-2 ring-blue-400/40"
                      : "border-white/8 bg-[#151822] hover:border-amber-400/45 hover:bg-[#191d2a]"
                  }`}
                >
                  {/* Order badge #1, #2, #3... */}
                  <span className="absolute left-3.5 top-3.5 sm:left-5 sm:top-5 z-10 inline-flex h-6 min-w-6 items-center justify-center rounded-lg border border-white/15 bg-black/80 px-1.5 text-[11px] font-bold text-amber-300">
                    {index + 1}
                  </span>

                  {/* Quick Copy Image + Download Original actions */}
                  {selectMode ? (
                    <span
                      aria-hidden="true"
                      className={`absolute right-3.5 top-3.5 sm:right-5 sm:top-5 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold shadow-lg transition ${
                        isSelected
                          ? "border-blue-300 bg-blue-500 text-white scale-105"
                          : "border-white/70 bg-black/60 text-transparent"
                      }`}
                    >
                      {isSelected ? selectedOrder + 1 : ""}
                    </span>
                  ) : (
                    !reorderMode && (
                      <div className="absolute right-3.5 top-3.5 sm:right-5 sm:top-5 z-10 flex items-center gap-1.5 opacity-100 sm:opacity-0 transition-opacity group-hover:opacity-100">
                        {image.fileCategory === "image" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickCopyCardImage(image);
                            }}
                            title="Sao chép ảnh (dán Ctrl+V vào Zalo)"
                            aria-label={`Sao chép ảnh ${image.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/80 text-white shadow-sm transition hover:bg-indigo-500"
                          >
                            {copiedCardId === image.id ? (
                              <Check className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}

                        <a
                          href={`/api/images/${image.id}/download`}
                          onClick={(e) => e.stopPropagation()}
                          title="Tải tệp gốc về máy"
                          aria-label={`Tải tệp gốc ${image.title}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/95 text-slate-950 shadow-sm transition hover:bg-emerald-400"
                        >
                          <Download className="h-4 w-4" />
                        </a>
                      </div>
                    )
                  )}

                  {/* Multi-format preview tile */}
                  <button
                    type="button"
                    onClick={(e) => {
                      if (selectMode) {
                        e.stopPropagation();
                        toggleSelectImage(image.id);
                      } else {
                        setActiveIndex(index);
                      }
                    }}
                    className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-[#0a0c12] p-1.5 sm:p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <MediaPreviewTile
                      item={image}
                      priority={isHighPriority}
                      className={
                        isSelected ? "scale-[0.97]" : "group-hover:scale-[1.02]"
                      }
                    />
                  </button>

                  {/* Centered filename underneath */}
                  <div className="mt-2.5 flex flex-1 flex-col items-center justify-between gap-1.5 text-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        if (selectMode) {
                          e.stopPropagation();
                          toggleSelectImage(image.id);
                        } else {
                          setActiveIndex(index);
                        }
                      }}
                      className="line-clamp-2 break-words text-xs sm:text-sm font-medium leading-snug text-slate-100 hover:text-amber-300"
                    >
                      {image.originalFilename || image.title}
                    </button>

                    <div className="text-[10px] sm:text-[11px] text-slate-400">
                      {formatBytes(image.bytes)}
                      <span className="hidden sm:inline">
                        {" "}
                        •{" "}
                        {image.width > 0 && image.height > 0
                          ? `${image.width}×${image.height}`
                          : getFileCategoryLabel(image.fileCategory)}
                      </span>
                    </div>

                    {reorderMode && !selectMode && (
                      <div className="mt-1 flex w-full items-center justify-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveImage(index, -1)}
                          aria-label="Đưa về trước"
                          className="inline-flex flex-1 min-h-9 items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2 text-xs font-medium text-slate-200 hover:bg-amber-400 hover:text-slate-950 disabled:opacity-30"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Trước</span>
                        </button>
                        <button
                          type="button"
                          disabled={index === images.length - 1}
                          onClick={() => moveImage(index, 1)}
                          aria-label="Đưa ra sau"
                          className="inline-flex flex-1 min-h-9 items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2 text-xs font-medium text-slate-200 hover:bg-amber-400 hover:text-slate-950 disabled:opacity-30"
                        >
                          <span className="hidden sm:inline">Sau</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          /* Vertical Reading Mode */
          <section
            aria-label={`Xem cuộn dọc thư mục ${folder.name}`}
            className="mx-auto max-w-3xl space-y-4 sm:space-y-6"
          >
            {images.map((image, index) => {
              const selectedOrder = selectedIds.indexOf(image.id);
              const isSelected = selectedOrder !== -1;

              return (
                <article
                  key={image.id}
                  onClick={
                    selectMode ? () => toggleSelectImage(image.id) : undefined
                  }
                  className={`overflow-hidden rounded-2xl sm:rounded-3xl border transition ${
                    isSelected
                      ? "border-blue-400 bg-blue-500/10 ring-2 ring-blue-400/40"
                      : "border-white/10 bg-[#141722]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3.5 py-2.5 sm:px-4 sm:py-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 px-1.5 text-xs font-bold text-amber-300">
                        {index + 1}
                      </span>
                      <span className="truncate text-xs sm:text-sm font-medium text-white">
                        {image.originalFilename || image.title}
                      </span>
                    </div>

                    {selectMode ? (
                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                          isSelected
                            ? "border-blue-300 bg-blue-500 text-white"
                            : "border-white/50 bg-black/40 text-transparent"
                        }`}
                      >
                        {isSelected ? selectedOrder + 1 : ""}
                      </span>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {image.fileCategory === "image" && (
                          <button
                            type="button"
                            onClick={() => void handleQuickCopyCardImage(image)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-white/15 bg-white/8 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-indigo-500/30"
                          >
                            {copiedCardId === image.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>Copy ảnh</span>
                          </button>
                        )}
                        <a
                          href={`/api/images/${image.id}/download`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Tải gốc</span>
                          <span>({formatBytes(image.bytes)})</span>
                        </a>
                      </div>
                    )}
                  </div>

                  {image.fileCategory === "image" ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        if (selectMode) {
                          e.stopPropagation();
                          toggleSelectImage(image.id);
                        } else {
                          setActiveIndex(index);
                        }
                      }}
                      className="block w-full bg-[#06080d] p-2 sm:p-5"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={buildThumbnailUrl(image.secureUrl, 1600, "auto")}
                        alt={image.title}
                        width={image.width || 1200}
                        height={image.height || 900}
                        fetchPriority={index === 0 ? "high" : undefined}
                        loading={index === 0 ? undefined : "lazy"}
                        className="mx-auto max-h-[75dvh] w-auto max-w-full rounded-xl object-contain"
                      />
                    </button>
                  ) : image.fileCategory === "video" ? (
                    <div className="bg-[#06080d] p-2 sm:p-5">
                      <video
                        src={image.secureUrl}
                        poster={buildVideoPosterUrl(image.secureUrl, 1200)}
                        controls
                        playsInline
                        preload="metadata"
                        className="mx-auto max-h-[70dvh] w-full rounded-xl bg-black"
                      />
                    </div>
                  ) : image.fileCategory === "audio" ? (
                    <div className="bg-[#06080d] p-5">
                      <audio src={image.secureUrl} controls className="w-full" />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        if (selectMode) {
                          e.stopPropagation();
                          toggleSelectImage(image.id);
                        } else {
                          setActiveIndex(index);
                        }
                      }}
                      className="flex h-48 w-full items-center justify-center bg-[#06080d] p-4"
                    >
                      <div className="h-36 w-56">
                        <MediaPreviewTile item={image} />
                      </div>
                    </button>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* FLOATING SELECTION SEND BAR (works on BOTH Mobile & Desktop when selecting photos!) */}
      {selectMode ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-indigo-400/30 bg-[#0d1220]/96 backdrop-blur-xl pb-safe">
          {stepSendIndex !== null && selectedImages[stepSendIndex] ? (
            /* Step-by-step guaranteed-order Zalo sender (1 -> 2 -> 3) */
            <div className="mx-auto max-w-3xl px-3.5 pt-3 sm:py-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-amber-300">
                  Gửi lần lượt {stepSendIndex + 1}/{selectedImages.length}:{" "}
                  <span className="text-white">
                    {selectedImages[stepSendIndex].originalFilename ||
                      selectedImages[stepSendIndex].title}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setStepSendIndex(null)}
                  className="shrink-0 rounded-lg px-2 py-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  Đóng
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sendingSelected}
                  onClick={() => void handleSendCurrentStepImage()}
                  className="inline-flex flex-1 min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-500 px-4 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
                >
                  {sendingSelected ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Gửi ảnh {stepSendIndex + 1}/{selectedImages.length} sang Zalo
                </button>

                {stepSendIndex + 1 < selectedImages.length && (
                  <button
                    type="button"
                    onClick={() => setStepSendIndex(stepSendIndex + 1)}
                    className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-white/15 bg-white/8 px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/15"
                  >
                    Bỏ qua →
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl px-3.5 py-2.5 sm:py-3 space-y-2">
              {/* Top utility row when >= 2 images selected: always visible, compact */}
              {selectedImages.length >= 2 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs">
                  <button
                    type="button"
                    onClick={() => setZaloReverseFix((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                      zaloReverseFix
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                        : "border-white/15 bg-white/5 text-slate-400"
                    }`}
                  >
                    <Check
                      className={`h-3.5 w-3.5 ${
                        zaloReverseFix ? "opacity-100" : "opacity-30"
                      }`}
                    />
                    Chống Zalo đảo ngược ({zaloReverseFix ? "Bật" : "Tắt"})
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedPhotoOnly.length > 0 && (
                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={() => void handleExportAndSharePdf()}
                        className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-50"
                      >
                        {exportingPdf ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {pdfProgressText || "Đang tạo PDF..."}
                          </>
                        ) : (
                          <>
                            <FileText className="h-3.5 w-3.5" />
                            Xuất & gửi PDF
                          </>
                        )}
                      </button>
                    )}

                    {selectedPhotoOnly.length >= 2 && (
                      <button
                        type="button"
                        disabled={mergingSelected}
                        onClick={() => void handleMergeAndSendSelected()}
                        className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-50"
                      >
                        {mergingSelected ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Đang ghép...
                          </>
                        ) : (
                          <>
                            <Layers className="h-3.5 w-3.5" />
                            Ghép 1 ảnh
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setStepSendIndex(0)}
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1 font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                    >
                      <ListOrdered className="h-3.5 w-3.5" />
                      Gửi lần lượt 1→{selectedImages.length}
                    </button>
                  </div>
                </div>
              )}

              {/* Main action row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={selectedImages.length === 0 || sendingSelected}
                  onClick={() => void handleSendSelectedFiles()}
                  className="inline-flex flex-1 min-h-11 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-500 px-4 text-sm font-bold text-white shadow-lg shadow-blue-950/50 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-45"
                >
                  {sendingSelected ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{sendProgressText || "Đang chuẩn bị ảnh..."}</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>
                        {selectedImages.length > 0
                          ? `Gửi ${selectedImages.length} ảnh (Zalo)`
                          : "Chạm chọn ảnh để gửi"}
                      </span>
                    </>
                  )}
                </button>

                {selectedPhotoOnly.length >= 1 && (
                  <button
                    type="button"
                    disabled={copyingPhoto}
                    onClick={() => void handleCopySelectedPhotoOrMerged()}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-50"
                  >
                    {copyingPhoto ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    <span>
                      {selectedPhotoOnly.length === 1
                        ? "Copy ảnh"
                        : "Copy ảnh ghép"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={selectedImages.length === 0 || zipping}
                  onClick={() => void handleDownloadBundle(selectedImages)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-45"
                >
                  {zipping ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{zipProgress}%</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      <span>
                        Lưu
                        {selectedImages.length > 0
                          ? ` (${selectedImages.length})`
                          : ""}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Normal Mobile Sticky Thumb-Zone Action Bar */
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0d1018]/95 backdrop-blur-xl sm:hidden pb-safe">
          <div className="mx-auto flex max-w-md items-center gap-2 px-3 pt-2.5">
            {images.length > 0 && (
              <button
                type="button"
                onClick={enterSelectMode}
                className="inline-flex flex-1 min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-blue-500 px-3 text-xs font-semibold text-white shadow-lg active:scale-[0.98]"
              >
                <Send className="h-4 w-4" />
                Chọn ảnh gửi
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyFolderLink()}
              className="inline-flex flex-1 min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/8 px-3 text-xs font-semibold text-white active:scale-[0.98]"
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  Đã copy
                </>
              ) : (
                <>
                  <Link2 className="h-4 w-4 text-blue-300" />
                  Copy link
                </>
              )}
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                aria-label="Thêm ảnh vào thư mục"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-slate-950 shadow-lg active:scale-95"
              >
                <Plus className="h-5 w-5 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Toast placed safely above bottom bar */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-4 right-4 sm:left-auto sm:bottom-24 sm:right-5 sm:max-w-sm z-50 rounded-2xl border border-emerald-400/30 bg-[#0f1722]/95 px-4 py-3 text-center sm:text-left text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md"
        >
          {toast}
        </div>
      )}

      {isAdmin && uploadOpen && (
        <UploadDialog
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          existingAlbums={[folder.name]}
          defaultAlbum={folder.name}
          startingSortOrder={images.length}
          initialFiles={pastedUploadFiles}
          onInitialFilesConsumed={() => setPastedUploadFiles([])}
          passcodeRequired={passcodeRequired}
          savedPasscode={savedPasscode}
          onSavePasscode={setSavedPasscode}
          onUploaded={() => {
            void refreshFolder();
            router.refresh();
          }}
        />
      )}

      {activeImage && (
        <ImageDetailDialog
          image={activeImage}
          onClose={() => setActiveIndex(null)}
          isAdmin={isAdmin}
          passcodeRequired={passcodeRequired}
          savedPasscode={savedPasscode}
          onSavePasscode={setSavedPasscode}
          positionLabel={
            activeIndex !== null
              ? `${activeIndex + 1} / ${images.length}`
              : undefined
          }
          onPrev={
            activeIndex !== null && activeIndex > 0
              ? () => setActiveIndex(activeIndex - 1)
              : undefined
          }
          onNext={
            activeIndex !== null && activeIndex < images.length - 1
              ? () => setActiveIndex(activeIndex + 1)
              : undefined
          }
          onUpdated={(updated) => {
            setImages((prev) =>
              prev.map((img) => (img.id === updated.id ? updated : img))
            );
          }}
          onDeleted={(deletedId) => {
            setActiveIndex(null);
            setImages((prev) => prev.filter((img) => img.id !== deletedId));
            void refreshFolder();
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

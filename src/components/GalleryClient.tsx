"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownAZ,
  Check,
  CheckSquare,
  ClipboardPaste,
  CloudUpload,
  Copy,
  Download,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  GripHorizontal,
  HardDrive,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  ListOrdered,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Share2,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { formatBytes } from "@/lib/imageUrls";
import type { FileCategory } from "@/lib/fileTypes";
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
import type {
  FolderSummaryDTO,
  GalleryResponseDTO,
  ImageDTO,
} from "@/lib/types";
import { FolderCard } from "./FolderCard";
import { UploadDialog } from "./UploadDialog";
import { ImageDetailDialog } from "./ImageDetailDialog";
import { MediaPreviewTile } from "./MediaPreviewTile";

interface GalleryClientProps {
  initialData: GalleryResponseDTO | null;
  initialError?: string | null;
  adminUsername?: string;
}

export function GalleryClient({
  initialData,
  initialError = null,
  adminUsername,
}: GalleryClientProps) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [data, setData] = useState<GalleryResponseDTO | null>(initialData);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);

  const [viewMode, setViewMode] = useState<"folders" | "all">("folders");
  const [folderSort, setFolderSort] = useState<
    "custom" | "name" | "newest" | "count"
  >("custom");
  const [folderReorderMode, setFolderReorderMode] = useState(false);
  const [orderedFolders, setOrderedFolders] = useState<FolderSummaryDTO[]>(
    initialData?.folders ?? []
  );
  const [folderOrderDirty, setFolderOrderDirty] = useState(false);
  const [savingFolderOrder, setSavingFolderOrder] = useState(false);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<
    FileCategory | "all"
  >("all");
  const [selectedTag, setSelectedTag] = useState("");
  const [sort, setSort] = useState<"order" | "newest" | "downloads" | "views">(
    "order"
  );
  const [page, setPage] = useState(1);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [pastedUploadFiles, setPastedUploadFiles] = useState<File[]>([]);
  const [copiedCardId, setCopiedCardId] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState<ImageDTO | null>(null);
  const [savedPasscode, setSavedPasscode] = useState("");
  const [quickToast, setQuickToast] = useState<string | null>(null);

  // Cross-folder multi-select photo sender in "Tất cả ảnh" view
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sendingSelected, setSendingSelected] = useState(false);
  const [mergingSelected, setMergingSelected] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfProgressText, setPdfProgressText] = useState("");
  const [stepSendIndex, setStepSendIndex] = useState<number | null>(null);
  const [zaloReverseFix, setZaloReverseFix] = useState(true);
  const [sendProgressText, setSendProgressText] = useState("");
  const [downloadingSelected, setDownloadingSelected] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Global Ctrl+V / Cmd+V anywhere on Home page to paste & upload images directly
  useEffect(() => {
    if (uploadOpen) return;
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
  }, [uploadOpen]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  const showToast = (msg: string) => {
    setQuickToast(msg);
    window.setTimeout(() => {
      setQuickToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  const fetchGallery = useCallback(
    async (opts?: {
      q?: string;
      tag?: string;
      category?: FileCategory | "all";
      sort?: "order" | "newest" | "downloads" | "views";
      page?: number;
    }) => {
      const q = opts?.q ?? debouncedQuery;
      const tag = opts?.tag ?? selectedTag;
      const category = opts?.category ?? selectedCategory;
      const sortBy = opts?.sort ?? sort;
      const targetPage = opts?.page ?? page;

      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (q) params.set("q", q);
        if (tag) params.set("tag", tag);
        if (category && category !== "all") params.set("category", category);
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
    [debouncedQuery, selectedTag, selectedCategory, sort, page]
  );

  const [hasInteracted, setHasInteracted] = useState(false);
  useEffect(() => {
    if (
      !hasInteracted &&
      initialData &&
      !debouncedQuery &&
      !selectedTag &&
      selectedCategory === "all" &&
      sort === "order" &&
      page === 1
    ) {
      return;
    }
    setHasInteracted(true);
    void fetchGallery();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, selectedTag, selectedCategory, sort, page]);

  async function handleQuickShareFolder(folder: FolderSummaryDTO) {
    const shareUrl = `${window.location.origin}/folders/${folder.slug}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: folder.name,
          text: `${folder.name} (${folder.imageCount} ảnh gốc đã sắp xếp sẵn)`,
          url: shareUrl,
        });
      } else {
        await copyTextSafely(shareUrl);
        showToast(
          `Đã copy link thư mục "${folder.name}" — dán thẳng vào Zalo để chia sẻ!`
        );
      }
      void fetch(`/api/folders/${folder.slug}/share`, { method: "POST" });
    } catch {
      // Cancelled
    }
  }

  async function handleQuickShareImage(image: ImageDTO) {
    const shareUrl = `${window.location.origin}/images/${image.id}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: image.title,
          text: image.description || image.title,
          url: shareUrl,
        });
      } else {
        await copyTextSafely(shareUrl);
        showToast(`Đã copy link chia sẻ "${image.title}"`);
      }
      void fetch(`/api/images/${image.id}/share`, { method: "POST" });
    } catch {
      // Cancelled
    }
  }

  // Keep orderedFolders synced when fresh server data arrives (outside active reorder edits)
  useEffect(() => {
    if (!folderReorderMode && data?.folders) {
      setOrderedFolders(data.folders);
      setFolderOrderDirty(false);
    }
  }, [data?.folders, folderReorderMode]);

  const folders = data?.folders ?? [];

  // Displayed folders respect either active manual reorder list or selected sort view
  const displayedFolders: FolderSummaryDTO[] = folderReorderMode
    ? orderedFolders
    : [...folders].sort((a, b) => {
        if (folderSort === "name") {
          return a.name.localeCompare(b.name, "vi", {
            numeric: true,
            sensitivity: "base",
          });
        }
        if (folderSort === "newest") {
          return (
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
        }
        if (folderSort === "count") {
          return b.imageCount - a.imageCount || a.sortOrder - b.sortOrder;
        }
        return (
          a.sortOrder - b.sortOrder ||
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      });

  function enterFolderReorderMode() {
    setFolderSort("custom");
    setOrderedFolders([...displayedFolders]);
    setFolderOrderDirty(false);
    setFolderReorderMode(true);
    setShareNotice(null);
  }

  function cancelFolderReorderMode() {
    setFolderReorderMode(false);
    setOrderedFolders(folders);
    setFolderOrderDirty(false);
    setDraggedFolderId(null);
    setDragOverFolderId(null);
  }

  function moveFolderCard(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= orderedFolders.length) return;
    setOrderedFolders((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setFolderOrderDirty(true);
  }

  function dropFolderOnto(targetId: string) {
    if (!draggedFolderId || draggedFolderId === targetId) {
      setDraggedFolderId(null);
      setDragOverFolderId(null);
      return;
    }
    setOrderedFolders((prev) => {
      const fromIndex = prev.findIndex((f) => f.id === draggedFolderId);
      const toIndex = prev.findIndex((f) => f.id === targetId);
      if (fromIndex === -1 || toIndex === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setFolderOrderDirty(true);
    setDraggedFolderId(null);
    setDragOverFolderId(null);
  }

  function sortOrderedFoldersByName() {
    setOrderedFolders((prev) =>
      [...prev].sort((a, b) =>
        a.name.localeCompare(b.name, "vi", {
          numeric: true,
          sensitivity: "base",
        })
      )
    );
    setFolderOrderDirty(true);
  }

  async function saveFolderOrderToServer() {
    if (savingFolderOrder || orderedFolders.length === 0) return;
    setSavingFolderOrder(true);
    setShareNotice(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (savedPasscode.trim()) {
        headers["x-admin-passcode"] = savedPasscode.trim();
      }

      const res = await fetch("/api/folders/reorder", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          folderIds: orderedFolders.map((f) => f.id),
        }),
      });

      const json = (await res.json()) as {
        reordered?: boolean;
        message?: string;
      };

      if (!res.ok || !json.reordered) {
        throw new Error(json.message || "Không thể lưu thứ tự thư mục.");
      }

      const updatedFolders = orderedFolders.map((f, idx) => ({
        ...f,
        sortOrder: idx,
      }));
      setData((prev) => (prev ? { ...prev, folders: updatedFolders } : prev));
      setFolderReorderMode(false);
      setFolderOrderDirty(false);
      setFolderSort("custom");
      showToast("Đã lưu thứ tự thư mục chính!");
      router.refresh();
    } catch (err: unknown) {
      setShareNotice(
        err instanceof Error ? err.message : "Lỗi khi lưu thứ tự thư mục."
      );
    } finally {
      setSavingFolderOrder(false);
    }
  }

  const items = data?.items ?? [];
  const topTags = data?.topTags ?? [];
  const stats = data?.stats ?? {
    totalImages: 0,
    totalFolders: 0,
    totalBytes: 0,
    totalDownloads: 0,
    totalViews: 0,
  };

  const selectedImages: ImageDTO[] = selectedIds
    .map((id) => items.find((img) => img.id === id))
    .filter((img): img is ImageDTO => Boolean(img));

  function toggleSelectImage(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSendSelectedFromGallery() {
    if (selectedImages.length === 0 || sendingSelected) return;
    setSendingSelected(true);
    setSendProgressText(`Đang chuẩn bị 0/${selectedImages.length} ảnh...`);
    setShareNotice(null);

    try {
      const result = await shareImageFilesDirectly(
        selectedImages,
        (loaded, total) => {
          setSendProgressText(`Đang chuẩn bị ${loaded}/${total} ảnh...`);
        },
        { reverseOrder: selectedImages.length >= 2 && zaloReverseFix }
      );

      if (result.status === "shared") {
        showToast(`Đã gửi ${result.count} ảnh gốc qua ứng dụng!`);
        setSelectMode(false);
        setSelectedIds([]);
      } else if (
        result.status === "needs_https" ||
        result.status === "unsupported" ||
        result.status === "error"
      ) {
        setShareNotice(result.message);
      }
    } finally {
      setSendingSelected(false);
      setSendProgressText("");
    }
  }

  async function handleExportPdfFromGallery() {
    if (selectedImages.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    setPdfProgressText(`Đang tạo PDF 0/${selectedImages.length}...`);
    setShareNotice(null);
    try {
      const res = await shareOrDownloadPdf(
        selectedImages,
        `FindImage-${selectedImages.length}-trang`,
        {
          onProgress: (cur, total) => {
            setPdfProgressText(`Đang tạo PDF ${cur}/${total}...`);
          },
        }
      );
      if (res.status === "shared") {
        showToast(
          res.downloaded
            ? `Đã xuất file PDF ${selectedImages.length} trang đúng thứ tự (${res.filename})!`
            : `Đã gửi file PDF ${selectedImages.length} trang đúng thứ tự sang Zalo!`
        );
        setSelectMode(false);
        setSelectedIds([]);
      } else if (res.status === "error") {
        setShareNotice(res.message);
      }
    } finally {
      setExportingPdf(false);
      setPdfProgressText("");
    }
  }

  async function handleMergeFromGallery() {
    if (selectedImages.length < 2 || mergingSelected) return;
    setMergingSelected(true);
    setShareNotice(null);
    try {
      const res = await shareOrDownloadMergedImage(
        selectedImages,
        `FindImage-ghep-${selectedImages.length}-anh`
      );
      if (res.status === "shared") {
        showToast(
          res.downloaded
            ? `Đã lưu ảnh ghép HD (${selectedImages.length} ảnh đúng thứ tự) về máy!`
            : `Đã ghép ${selectedImages.length} ảnh đúng thứ tự thành 1 ảnh HD gửi sang Zalo!`
        );
        setSelectMode(false);
        setSelectedIds([]);
      } else if (res.status === "error") {
        setShareNotice(res.message);
      }
    } finally {
      setMergingSelected(false);
    }
  }

  async function handleSendStepFromGallery() {
    if (
      stepSendIndex === null ||
      !selectedImages[stepSendIndex] ||
      sendingSelected
    ) {
      return;
    }
    const img = selectedImages[stepSendIndex];
    setSendingSelected(true);
    setShareNotice(null);
    try {
      const res = await shareImageFilesDirectly([img]);
      if (res.status === "shared") {
        if (stepSendIndex + 1 < selectedImages.length) {
          const next = stepSendIndex + 1;
          setStepSendIndex(next);
          showToast(
            `Đã gửi ảnh ${stepSendIndex + 1}/${selectedImages.length} — bấm gửi tiếp ảnh ${next + 1}!`
          );
        } else {
          showToast(
            `Hoàn tất gửi đủ ${selectedImages.length} ảnh đúng thứ tự sang Zalo!`
          );
          setStepSendIndex(null);
          setSelectMode(false);
          setSelectedIds([]);
        }
      } else if (
        res.status === "needs_https" ||
        res.status === "unsupported" ||
        res.status === "error"
      ) {
        setShareNotice(res.message);
      }
    } finally {
      setSendingSelected(false);
    }
  }

  async function handleQuickCopyCardFromGallery(image: ImageDTO) {
    setShareNotice(null);
    const res = await copyActualImageToClipboard(image);
    if (res.ok) {
      setCopiedCardId(image.id);
      showToast(res.message);
      window.setTimeout(() => {
        setCopiedCardId((curr) => (curr === image.id ? null : curr));
      }, 2000);
    } else {
      setShareNotice(res.message);
    }
  }

  async function handlePasteQuickButton() {
    setShareNotice(null);
    const res = await readImagesFromSystemClipboard();
    if (res.files.length > 0) {
      setPastedUploadFiles(res.files);
      setUploadOpen(true);
    } else if (res.error) {
      setShareNotice(res.error);
    }
  }

  async function handleCopySelectedFromGallery() {
    if (selectedImages.length === 0) return;
    setShareNotice(null);
    const res =
      selectedImages.length === 1
        ? await copyActualImageToClipboard(selectedImages[0])
        : await copyMergedImagesToClipboard(selectedImages);
    if (res.ok) showToast(res.message);
    else setShareNotice(res.message);
  }

  async function handleDownloadSelectedFromGallery() {
    if (selectedImages.length === 0 || downloadingSelected) return;
    setDownloadingSelected(true);
    setDownloadProgress(0);
    setShareNotice(null);
    try {
      await downloadSelectedImageFiles(
        selectedImages,
        `FindImage-${selectedImages.length}-anh`,
        setDownloadProgress
      );
      showToast(`Đã lưu ${selectedImages.length} ảnh gốc về máy!`);
    } catch (err: unknown) {
      setShareNotice(
        err instanceof Error ? err.message : "Không thể tải ảnh đã chọn."
      );
    } finally {
      setDownloadingSelected(false);
      setDownloadProgress(0);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#0b0d13] pb-24 sm:pb-10 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.12),_transparent_70%)]"
      />

      {/* Sticky Top Navbar — fast solid surface on mobile (zero GPU blur lag) */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#0b0d13]/96 sm:bg-[#0b0d13]/88 sm:backdrop-blur-md pt-safe">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-950/40">
              <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-base sm:text-lg font-bold tracking-tight text-white">
                FindImage
              </span>
              <p className="truncate text-[11px] text-slate-400">
                <span className="sm:hidden">
                  {stats.totalFolders} thư mục • {stats.totalImages} ảnh
                </span>
                <span className="hidden sm:inline">
                  Thư mục ảnh gốc • Sắp xếp sẵn & Chia sẻ nhanh qua Zalo
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden lg:flex items-center gap-4 rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Folder className="h-3.5 w-3.5 text-amber-400" />
                <strong className="text-white">{stats.totalFolders}</strong> thư mục
              </span>
              <span className="h-3.5 w-px bg-white/10" />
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
            </div>

            {/* Refresh icon on mobile header */}
            <button
              type="button"
              onClick={() => void fetchGallery()}
              disabled={loading}
              aria-label="Làm mới thư viện"
              className="inline-flex sm:hidden h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 active:bg-white/10 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>

            {/* Desktop Paste image button */}
            <button
              type="button"
              onClick={() => void handlePasteQuickButton()}
              title="Dán ảnh từ bộ nhớ tạm (hoặc bấm Ctrl+V)"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-2xl border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
            >
              <ClipboardPaste className="h-4 w-4" />
              <span>Dán ảnh</span>
            </button>

            {/* Primary desktop upload CTA (mobile has sticky bottom bar FAB) */}
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-950/40 transition hover:bg-amber-300 active:scale-[0.98]"
            >
              <CloudUpload className="h-4 w-4" />
              <span>Tải thư mục / ảnh lên</span>
            </button>

            {/* Logout button (visible on both mobile & desktop) */}
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              title={
                adminUsername
                  ? `Đăng xuất (${adminUsername})`
                  : "Đăng xuất"
              }
              aria-label="Đăng xuất tài khoản quản trị"
              className="inline-flex h-10 w-10 sm:w-auto sm:px-3.5 items-center justify-center gap-1.5 rounded-xl sm:rounded-2xl border border-white/10 bg-white/[0.04] text-xs font-medium text-slate-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-50"
            >
              {loggingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              <span className="hidden md:inline">Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8 space-y-4 sm:space-y-6">
        {/* Search & Filter Toolbar */}
        <section className="rounded-2xl sm:rounded-3xl border border-white/10 bg-white/[0.025] p-3 sm:p-4 space-y-3">
          <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
            {/* Desktop/Tablet tab switcher (mobile uses bottom nav bar) */}
            <div
              role="tablist"
              aria-label="Chế độ xem"
              className="hidden sm:inline-flex shrink-0 rounded-2xl border border-white/10 bg-black/40 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "folders"}
                onClick={() => setViewMode("folders")}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  viewMode === "folders"
                    ? "bg-amber-400 text-slate-950 shadow"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Folder className="h-3.5 w-3.5" />
                Thư mục ({folders.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "all"}
                onClick={() => setViewMode("all")}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  viewMode === "all"
                    ? "bg-indigo-500 text-white shadow"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Tất cả ảnh ({stats.totalImages})
              </button>
            </div>

            {/* Search bar — 44px touch height, 16px font on mobile to avoid iOS Safari auto-zoom */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  viewMode === "folders"
                    ? "Tìm thư mục (VD: Hiến Máu Tình Nguyện)..."
                    : "Tìm tên ảnh, file gốc, thư mục hoặc tag..."
                }
                className="w-full min-h-11 rounded-2xl border border-white/10 bg-black/35 py-2.5 pl-10 pr-10 text-base sm:text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {viewMode === "folders" && (
                <>
                  {!folderReorderMode && (
                    <select
                      aria-label="Sắp xếp thư mục"
                      value={folderSort}
                      onChange={(e) =>
                        setFolderSort(
                          e.target.value as
                            | "custom"
                            | "name"
                            | "newest"
                            | "count"
                        )
                      }
                      className="flex-1 sm:flex-none min-h-11 rounded-2xl border border-white/10 bg-[#121622] px-3.5 py-2 text-sm text-slate-200 focus:border-amber-400 focus:outline-none"
                    >
                      <option value="custom">Thứ tự tùy chỉnh</option>
                      <option value="name">Tên A → Z</option>
                      <option value="newest">Mới cập nhật</option>
                      <option value="count">Nhiều ảnh nhất</option>
                    </select>
                  )}

                  {folders.length > 1 && !debouncedQuery && (
                    <button
                      type="button"
                      onClick={() =>
                        folderReorderMode
                          ? cancelFolderReorderMode()
                          : enterFolderReorderMode()
                      }
                      className={`inline-flex shrink-0 min-h-11 items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-semibold transition ${
                        folderReorderMode
                          ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      <GripHorizontal className="h-4 w-4" />
                      {folderReorderMode ? "Đang sắp xếp" : "Sắp xếp thứ tự"}
                    </button>
                  )}
                </>
              )}

              {viewMode === "all" && items.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode((v) => {
                      if (v) setSelectedIds([]);
                      return !v;
                    });
                    setShareNotice(null);
                  }}
                  className={`inline-flex shrink-0 min-h-11 items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold transition ${
                    selectMode
                      ? "bg-white/15 text-white border border-white/20"
                      : "bg-indigo-500 text-white shadow hover:bg-indigo-400"
                  }`}
                >
                  {selectMode ? (
                    <>
                      <X className="h-4 w-4" />
                      Xong
                    </>
                  ) : (
                    <>
                      <CheckSquare className="h-4 w-4" />
                      Chọn ảnh gửi
                    </>
                  )}
                </button>
              )}

              {viewMode === "all" && (
                <select
                  aria-label="Sắp xếp ảnh"
                  value={sort}
                  onChange={(e) => {
                    setSort(
                      e.target.value as
                        | "order"
                        | "newest"
                        | "downloads"
                        | "views"
                    );
                    setPage(1);
                  }}
                  className="flex-1 sm:flex-none min-h-11 rounded-2xl border border-white/10 bg-[#121622] px-3.5 py-2 text-sm text-slate-200 focus:border-amber-400 focus:outline-none"
                >
                  <option value="order">Đúng thứ tự sắp xếp</option>
                  <option value="newest">Mới nhất</option>
                  <option value="downloads">Tải nhiều nhất</option>
                  <option value="views">Xem nhiều nhất</option>
                </select>
              )}

              <button
                type="button"
                onClick={() => void fetchGallery()}
                disabled={loading}
                title="Làm mới"
                className="hidden sm:inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {viewMode === "all" && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  { id: "all", label: "Tất cả" },
                  { id: "image", label: "Ảnh" },
                  { id: "video", label: "Video" },
                  { id: "pdf", label: "PDF" },
                  { id: "document", label: "Tài liệu" },
                  { id: "audio", label: "Âm thanh" },
                  { id: "archive", label: "Tệp nén" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setPage(1);
                  }}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    selectedCategory === cat.id
                      ? "bg-amber-400 text-slate-950 font-semibold"
                      : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}

          {viewMode === "all" && topTags.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="mr-1 inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-500">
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
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs transition ${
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
            className="flex flex-col items-start justify-between gap-3 rounded-2xl sm:rounded-3xl border border-rose-500/30 bg-rose-500/10 p-4 sm:p-5 sm:flex-row sm:items-center"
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
              className="w-full sm:w-auto min-h-10 rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Loading */}
        {loading && folders.length === 0 && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
            <p className="mt-3 text-sm">Đang tải thư mục ảnh...</p>
          </div>
        )}

        {/* Folder Reorder Banner */}
        {viewMode === "folders" && folderReorderMode && (
          <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-amber-400/35 bg-amber-400/10 px-4 py-3">
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-semibold text-amber-100">
                Chế độ sắp xếp thư mục chính
              </p>
              <p className="text-[11px] text-amber-200/80">
                Kéo thả thư mục (trên máy tính) hoặc bấm nút <strong>← / →</strong> (trên điện thoại), sau đó bấm <strong>Lưu thứ tự</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {data?.passcodeRequired && (
                <input
                  type="password"
                  value={savedPasscode}
                  onChange={(e) => setSavedPasscode(e.target.value)}
                  placeholder="Admin Passcode"
                  className="min-h-9 w-32 rounded-xl border border-amber-300/35 bg-black/40 px-2.5 text-xs text-white focus:outline-none"
                />
              )}

              <button
                type="button"
                onClick={sortOrderedFoldersByName}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-300/35 bg-black/30 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-black/50"
              >
                <ArrowDownAZ className="h-3.5 w-3.5" />
                Xếp A → Z
              </button>

              <button
                type="button"
                onClick={cancelFolderReorderMode}
                className="min-h-9 rounded-xl px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
              >
                Hủy
              </button>

              <button
                type="button"
                disabled={!folderOrderDirty || savingFolderOrder}
                onClick={() => void saveFolderOrderToServer()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow hover:bg-amber-300 disabled:opacity-45"
              >
                {savingFolderOrder ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Lưu thứ tự
              </button>
            </div>
          </section>
        )}

        {/* FOLDER VIEW */}
        {viewMode === "folders" && !error && (
          <>
            {!loading && displayedFolders.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/12 bg-white/[0.02] px-5 py-16 sm:py-20 text-center">
                <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-3xl bg-amber-400/15 text-amber-300">
                  <FolderPlus className="h-7 w-7 sm:h-8 sm:w-8" />
                </div>
                <h2 className="mt-4 text-base sm:text-lg font-semibold text-white">
                  {debouncedQuery
                    ? "Không tìm thấy thư mục phù hợp"
                    : "Chưa có thư mục ảnh nào"}
                </h2>
                <p className="mt-2 max-w-md text-xs sm:text-sm text-slate-400 leading-relaxed">
                  {debouncedQuery
                    ? "Thử tìm bằng từ khóa khác hoặc xóa bộ lọc."
                    : "Tải lên bộ ảnh hoặc chọn cả thư mục từ máy — hệ thống tự giữ đúng thứ tự 1, 2, 3... để bạn gửi 1 link duy nhất qua Zalo!"}
                </p>
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg hover:bg-amber-300"
                >
                  <CloudUpload className="h-4 w-4" />
                  Tải bộ ảnh đầu tiên lên
                </button>
              </div>
            ) : (
              <section
                aria-label="Danh sách thư mục ảnh"
                className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
              >
                {displayedFolders.map((folder, index) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    priority={index < 2}
                    onQuickShare={handleQuickShareFolder}
                    reorderMode={folderReorderMode}
                    orderNumber={index + 1}
                    canMovePrev={index > 0}
                    canMoveNext={index < displayedFolders.length - 1}
                    onMovePrev={() => moveFolderCard(index, -1)}
                    onMoveNext={() => moveFolderCard(index, 1)}
                    isDragging={draggedFolderId === folder.id}
                    isDropTarget={
                      dragOverFolderId === folder.id &&
                      draggedFolderId !== folder.id
                    }
                    onDragStart={() => setDraggedFolderId(folder.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverFolderId !== folder.id) {
                        setDragOverFolderId(folder.id);
                      }
                    }}
                    onDrop={() => dropFolderOnto(folder.id)}
                    onDragEnd={() => {
                      setDraggedFolderId(null);
                      setDragOverFolderId(null);
                    }}
                  />
                ))}
              </section>
            )}
          </>
        )}

        {/* Share notice (e.g. HTTPS requirement on LAN) */}
        {shareNotice && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
          >
            <p className="leading-relaxed">{shareNotice}</p>
            <button
              type="button"
              onClick={() => setShareNotice(null)}
              aria-label="Đóng thông báo"
              className="shrink-0 rounded-lg p-1 text-amber-200 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* ALL IMAGES VIEW */}
        {viewMode === "all" && !error && (
          <>
            {!loading && items.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/12 bg-white/[0.02] px-5 py-16 text-center">
                <ImageIcon className="h-10 w-10 text-slate-500" />
                <h2 className="mt-4 text-base sm:text-lg font-semibold text-white">
                  Chưa có ảnh phù hợp
                </h2>
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300"
                >
                  <CloudUpload className="h-4 w-4" />
                  Tải ảnh lên
                </button>
              </div>
            ) : (
              <section
                aria-label="Tất cả ảnh"
                className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-4"
              >
                {items.map((image, index) => {
                  const isHighPriority = index < 2;
                  const selectedOrder = selectedIds.indexOf(image.id);
                  const isSelected = selectedOrder !== -1;

                  return (
                    <article
                      key={image.id}
                      onClick={
                        selectMode ? () => toggleSelectImage(image.id) : undefined
                      }
                      className={`group relative flex flex-col overflow-hidden rounded-2xl border transition ${
                        selectMode ? "cursor-pointer select-none" : ""
                      } ${
                        isSelected
                          ? "border-blue-400 bg-blue-500/15 ring-2 ring-blue-400/40"
                          : "border-white/10 bg-[#141722] hover:border-amber-400/40"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          if (selectMode) {
                            e.stopPropagation();
                            toggleSelectImage(image.id);
                          } else {
                            setActiveImage(image);
                          }
                        }}
                        className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-[#0a0c12] p-1.5 sm:p-2 focus:outline-none"
                      >
                        <MediaPreviewTile
                          item={image}
                          priority={isHighPriority}
                          className="group-hover:scale-[1.02]"
                        />
                      </button>

                      {selectMode ? (
                        <span
                          aria-hidden="true"
                          className={`absolute right-2.5 top-2.5 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold shadow-lg transition ${
                            isSelected
                              ? "border-blue-300 bg-blue-500 text-white scale-105"
                              : "border-white/70 bg-black/60 text-transparent"
                          }`}
                        >
                          {isSelected ? selectedOrder + 1 : ""}
                        </span>
                      ) : (
                        <div className="absolute right-2 top-2 flex items-center gap-1.5 opacity-100 sm:opacity-0 transition-opacity group-hover:opacity-100">
                          {image.fileCategory === "image" && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleQuickCopyCardFromGallery(image);
                              }}
                              title="Sao chép ảnh (dán Ctrl+V vào Zalo)"
                              aria-label={`Sao chép ảnh ${image.title}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/80 text-white hover:bg-indigo-500"
                            >
                              {copiedCardId === image.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickShareImage(image);
                            }}
                            title="Chia sẻ link ảnh"
                            aria-label={`Chia sẻ ${image.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/80 text-white hover:bg-blue-500"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={`/api/images/${image.id}/download`}
                            onClick={(e) => e.stopPropagation()}
                            title="Tải ảnh gốc"
                            aria-label={`Tải ảnh gốc ${image.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/95 text-slate-950 hover:bg-emerald-400"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}

                      <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-3 space-y-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            if (selectMode) {
                              e.stopPropagation();
                              toggleSelectImage(image.id);
                            } else {
                              setActiveImage(image);
                            }
                          }}
                          className="line-clamp-2 text-center text-xs font-medium text-slate-100 hover:text-amber-300"
                        >
                          {image.originalFilename || image.title}
                        </button>
                        <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-400">
                          <span className="truncate">{image.album}</span>
                          <span className="inline-flex shrink-0 items-center gap-2">
                            <span className="inline-flex items-center gap-0.5">
                              <Eye className="h-3 w-3" /> {image.viewCount}
                            </span>
                            <span className="inline-flex items-center gap-0.5">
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

            {data && data.pagination.totalPages > 1 && (
              <nav
                aria-label="Phân trang"
                className="flex items-center justify-center gap-3 pt-4"
              >
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-10 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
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
                  className="min-h-10 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
                >
                  Trang sau
                </button>
              </nav>
            )}
          </>
        )}
      </main>

      {/* Floating Cross-Folder Selection Send Bar OR Normal Mobile Bottom Navigation */}
      {selectMode && viewMode === "all" ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-indigo-400/30 bg-[#0d1220]/96 backdrop-blur-xl pb-safe">
          {stepSendIndex !== null && selectedImages[stepSendIndex] ? (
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
                  onClick={() => void handleSendStepFromGallery()}
                  className="inline-flex flex-1 min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-500 px-4 text-sm font-bold text-white shadow-lg disabled:opacity-50"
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
                    className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-white/15 bg-white/8 px-3.5 text-xs font-semibold text-slate-200"
                  >
                    Bỏ qua →
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl px-3.5 py-2.5 sm:py-3 space-y-2">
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
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={() => void handleExportPdfFromGallery()}
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-200 disabled:opacity-50"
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

                    <button
                      type="button"
                      disabled={mergingSelected}
                      onClick={() => void handleMergeFromGallery()}
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-200 disabled:opacity-50"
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

                    <button
                      type="button"
                      onClick={() => setStepSendIndex(0)}
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1 font-semibold text-indigo-200"
                    >
                      <ListOrdered className="h-3.5 w-3.5" />
                      Gửi lần lượt 1→{selectedImages.length}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={selectedImages.length === 0 || sendingSelected}
                  onClick={() => void handleSendSelectedFromGallery()}
                  className="inline-flex flex-1 min-h-11 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-500 px-4 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-45"
                >
                  {sendingSelected ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{sendProgressText || "Đang lấy ảnh..."}</span>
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

                {selectedImages.length >= 1 && (
                  <button
                    type="button"
                    onClick={() => void handleCopySelectedFromGallery()}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 text-xs font-semibold text-white"
                  >
                    <Copy className="h-4 w-4" />
                    {selectedImages.length === 1 ? "Copy ảnh" : "Copy ảnh ghép"}
                  </button>
                )}

                <button
                  type="button"
                  disabled={selectedImages.length === 0 || downloadingSelected}
                  onClick={() => void handleDownloadSelectedFromGallery()}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 disabled:opacity-45"
                >
                  {downloadingSelected ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{downloadProgress}%</span>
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
        <nav
          aria-label="Điều hướng di động"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0d1018]/95 backdrop-blur-xl sm:hidden pb-safe"
        >
          <div className="mx-auto grid max-w-md grid-cols-3 items-center px-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setViewMode("folders");
                setSelectMode(false);
                setSelectedIds([]);
              }}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                viewMode === "folders" ? "text-amber-300" : "text-slate-400"
              }`}
            >
              <Folder className="h-5 w-5" />
              <span>Thư mục</span>
            </button>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                aria-label="Tải thư mục hoặc ảnh lên"
                className="inline-flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-5 text-xs font-bold text-slate-950 shadow-lg shadow-amber-950/50 active:scale-95"
              >
                <Plus className="h-5 w-5 stroke-[2.5]" />
                <span>Tải lên</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                viewMode === "all" ? "text-indigo-300" : "text-slate-400"
              }`}
            >
              <LayoutGrid className="h-5 w-5" />
              <span>Tất cả ({stats.totalImages})</span>
            </button>
          </div>
        </nav>
      )}

      {/* Toast positioned safely above mobile bottom nav */}
      {quickToast && (
        <div
          role="status"
          className="fixed bottom-24 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 sm:max-w-sm z-50 rounded-2xl border border-emerald-400/30 bg-[#0f1722]/95 px-4 py-3 text-center sm:text-left text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md"
        >
          {quickToast}
        </div>
      )}

      {uploadOpen && (
        <UploadDialog
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          existingAlbums={folders.map((f) => f.name)}
          initialFiles={pastedUploadFiles}
          onInitialFilesConsumed={() => setPastedUploadFiles([])}
          passcodeRequired={data?.passcodeRequired ?? false}
          savedPasscode={savedPasscode}
          onSavePasscode={setSavedPasscode}
          onUploaded={(_items, folderSlug) => {
            void fetchGallery({ page: 1 });
            router.refresh();
            if (folderSlug) {
              router.push(`/folders/${folderSlug}`);
            }
          }}
        />
      )}

      {activeImage && (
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
                  }
                : prev
            );
            void fetchGallery();
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

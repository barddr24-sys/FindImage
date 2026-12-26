"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardPaste,
  CloudUpload,
  FilePlus2,
  FolderUp,
  Loader2,
  Lock,
  Trash2,
  X,
} from "lucide-react";
import { formatBytes } from "@/lib/imageUrls";
import {
  CLOUDINARY_MAX_BYTES,
  ensureImageWithinLimit,
} from "@/lib/imageCompressor";
import {
  classifyFileMeta,
  getFileCategoryLabel,
  MAX_BYTES_BY_RESOURCE,
  type CloudinaryResourceType,
  type FileCategory,
} from "@/lib/fileTypes";
import {
  extractImagesFromClipboardEvent,
  readImagesFromSystemClipboard,
} from "@/lib/shareFiles";
import type { ImageDTO } from "@/lib/types";
import { FileCategoryBadgeIcon } from "./MediaPreviewTile";

interface QueuedFile {
  localId: string;
  file: File;
  previewUrl: string | null;
  title: string;
  resourceType: CloudinaryResourceType;
  fileCategory: FileCategory;
  format: string;
  status: "ready" | "optimizing" | "uploading" | "saving" | "done" | "error";
  progress: number;
  optimizedNote?: string;
  error?: string;
}

interface UploadDialogProps {
  open: boolean;
  onClose: () => void;
  existingAlbums: string[];
  defaultAlbum?: string;
  startingSortOrder?: number;
  initialFiles?: File[];
  onInitialFilesConsumed?: () => void;
  passcodeRequired: boolean;
  savedPasscode: string;
  onSavePasscode: (passcode: string) => void;
  onUploaded: (createdItems: ImageDTO[], folderSlug?: string) => void;
}

interface SignatureResponse {
  cloudName: string;
  apiKey: string;
  folder: string;
  timestamp: number;
  signature: string;
  resourceType: CloudinaryResourceType;
  uploadUrl: string;
  maxFileBytes: number;
}

function defaultTitleFromFilename(name: string): string {
  return name.replace(/\.[^/.]+$/, "").trim() || "Tệp mới";
}

function naturalSortFiles(files: File[]): File[] {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, "vi", { numeric: true, sensitivity: "base" })
  );
}

function canAutoOptimizeItem(
  item: Pick<QueuedFile, "resourceType" | "fileCategory">
): boolean {
  return item.resourceType === "image" || item.fileCategory === "pdf";
}

function isItemUploadable(item: QueuedFile): boolean {
  if (item.status === "done") return false;
  if (canAutoOptimizeItem(item)) return true;
  return item.file.size <= MAX_BYTES_BY_RESOURCE[item.resourceType];
}

function uploadFileDirectToCloudinary(
  file: File,
  signed: SignatureResponse,
  onProgress: (percent: number) => void
): Promise<{ public_id: string }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", signed.apiKey);
    formData.append("timestamp", String(signed.timestamp));
    formData.append("signature", signed.signature);
    formData.append("folder", signed.folder);
    formData.append("unique_filename", "true");
    formData.append("use_filename", "true");

    const xhr = new XMLHttpRequest();
    xhr.open("POST", signed.uploadUrl, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText) as {
          public_id?: string;
          error?: { message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300 && json.public_id) {
          resolve({ public_id: json.public_id });
        } else {
          reject(
            new Error(
              json.error?.message ||
                `Cloudinary từ chối tệp (HTTP ${xhr.status}).`
            )
          );
        }
      } catch {
        reject(new Error(`Lỗi phản hồi từ Cloudinary (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Mất kết nối mạng khi gửi tệp lên Cloudinary."));
    };

    xhr.send(formData);
  });
}

export function UploadDialog({
  open,
  onClose,
  existingAlbums,
  defaultAlbum = "",
  startingSortOrder,
  initialFiles,
  onInitialFilesConsumed,
  passcodeRequired,
  savedPasscode,
  onSavePasscode,
  onUploaded,
}: UploadDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [album, setAlbum] = useState(defaultAlbum || "Chung");
  const [tagsInput, setTagsInput] = useState("");
  const [description, setDescription] = useState("");
  const [passcode, setPasscode] = useState(savedPasscode);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pastingClipboard, setPastingClipboard] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    setPasscode(savedPasscode);
  }, [savedPasscode]);

  useEffect(() => {
    if (open && defaultAlbum) {
      setAlbum(defaultAlbum);
    }
  }, [open, defaultAlbum]);

  useEffect(() => {
    if (open && initialFiles && initialFiles.length > 0) {
      addFiles(initialFiles, false);
      onInitialFilesConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFiles]);

  useEffect(() => {
    if (!open || isSubmitting) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = extractImagesFromClipboardEvent(event);
      if (files.length > 0) {
        event.preventDefault();
        addFiles(files, false);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isSubmitting]);

  async function handlePasteButtonClick() {
    if (pastingClipboard || isSubmitting) return;
    setPastingClipboard(true);
    setGlobalError(null);
    try {
      const result = await readImagesFromSystemClipboard();
      if (result.files.length > 0) {
        addFiles(result.files, false);
      } else if (result.error) {
        setGlobalError(result.error);
      }
    } finally {
      setPastingClipboard(false);
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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
      if (pressedOutside && isOutside(e) && !isSubmitting) {
        dialog.close();
      }
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [isSubmitting]);

  useEffect(() => {
    return () => {
      queue.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addFiles(files: FileList | File[], fromFolderPicker = false) {
    setGlobalError(null);
    const rawList = Array.from(files);

    if (fromFolderPicker && rawList.length > 0 && !defaultAlbum) {
      const firstRel = (
        rawList[0] as File & { webkitRelativePath?: string }
      ).webkitRelativePath;
      if (firstRel && firstRel.includes("/")) {
        const folderName = firstRel.split("/")[0]?.trim();
        if (folderName) {
          setAlbum(folderName);
        }
      }
    }

    const sortedList = naturalSortFiles(rawList);
    const nextItems: QueuedFile[] = [];

    for (const file of sortedList) {
      // Skip hidden OS junk files like Thumbs.db / .DS_Store
      if (
        file.name === ".DS_Store" ||
        file.name.toLowerCase() === "thumbs.db" ||
        file.name.toLowerCase() === "desktop.ini"
      ) {
        continue;
      }

      const meta = classifyFileMeta(file.name, file.type);
      const maxAllowed = MAX_BYTES_BY_RESOURCE[meta.resourceType];
      const isImageOverLimit =
        meta.resourceType === "image" && file.size > CLOUDINARY_MAX_BYTES;
      const isPdfOverLimit =
        meta.fileCategory === "pdf" && file.size > CLOUDINARY_MAX_BYTES;
      const isHardOverLimit =
        !isImageOverLimit && !isPdfOverLimit && file.size > maxAllowed;

      nextItems.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl:
          meta.fileCategory === "image" ? URL.createObjectURL(file) : null,
        title: defaultTitleFromFilename(file.name),
        resourceType: meta.resourceType,
        fileCategory: meta.fileCategory,
        format: meta.format,
        status: isHardOverLimit ? "error" : "ready",
        progress: 0,
        optimizedNote: isImageOverLimit
          ? `Ảnh vượt 10 MB (${formatBytes(file.size)}) — sẽ tự nén giữ nét tối đa về ~9.8 MB`
          : isPdfOverLimit
            ? `PDF vượt 10 MB (${formatBytes(file.size)}) — sẽ tự nén tối ưu về ≤ 10 MB (~9.85 MB)`
            : undefined,
        error: isHardOverLimit
          ? `Vượt giới hạn ${formatBytes(maxAllowed)} gói Cloudinary Free cho ${getFileCategoryLabel(
              meta.fileCategory
            )} (${formatBytes(file.size)}).`
          : undefined,
      });
    }

    if (nextItems.length > 0) {
      setQueue((prev) => [...prev, ...nextItems]);
    }
  }

  function moveItem(index: number, direction: -1 | 1) {
    setQueue((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function removeItem(localId: string) {
    setQueue((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.localId !== localId);
    });
  }

  function clearCompletedAndReset() {
    queue.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    setQueue([]);
    setDescription("");
    setTagsInput("");
    setGlobalError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validItems = queue.filter(isItemUploadable);

    if (validItems.length === 0) {
      setGlobalError("Vui lòng chọn ít nhất 1 tệp hợp lệ để tải lên.");
      return;
    }

    if (passcodeRequired && !passcode.trim()) {
      setGlobalError("Vui lòng nhập mã bảo vệ quản trị trước khi tải lên.");
      return;
    }

    setIsSubmitting(true);
    setGlobalError(null);

    if (passcode.trim()) {
      onSavePasscode(passcode.trim());
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (passcode.trim()) {
      headers["x-admin-passcode"] = passcode.trim();
    }

    const createdItems: ImageDTO[] = [];
    let resolvedFolderSlug: string | undefined;

    for (let idx = 0; idx < validItems.length; idx += 1) {
      const item = validItems[idx];
      try {
        let fileToUpload = item.file;

        // Auto-optimize raster images > 10 MB
        if (
          item.resourceType === "image" &&
          fileToUpload.size > CLOUDINARY_MAX_BYTES
        ) {
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? {
                    ...q,
                    status: "optimizing",
                    progress: 0,
                    error: undefined,
                  }
                : q
            )
          );

          const opt = await ensureImageWithinLimit(
            fileToUpload,
            CLOUDINARY_MAX_BYTES
          );
          fileToUpload = opt.file;

          const qualityLabel = opt.qualityUsed
            ? ` • chất lượng ${Math.round(opt.qualityUsed * 100)}%`
            : "";
          const note = `Đã tự tối ưu: ${formatBytes(opt.originalBytes)} → ${formatBytes(opt.finalBytes)}${qualityLabel}`;

          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? { ...q, file: fileToUpload, optimizedNote: note }
                : q
            )
          );
        } else if (
          item.fileCategory === "pdf" &&
          fileToUpload.size > CLOUDINARY_MAX_BYTES
        ) {
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? {
                    ...q,
                    status: "optimizing",
                    progress: 0,
                    error: undefined,
                    optimizedNote: "Đang phân tích cấu trúc PDF...",
                  }
                : q
            )
          );

          const { ensurePdfWithinLimit } = await import("@/lib/pdfCompressor");
          const opt = await ensurePdfWithinLimit(
            fileToUpload,
            CLOUDINARY_MAX_BYTES,
            (progress) => {
              setQueue((prev) =>
                prev.map((q) =>
                  q.localId === item.localId
                    ? {
                        ...q,
                        progress: progress.percent,
                        optimizedNote: progress.message,
                      }
                    : q
                )
              );
            }
          );
          fileToUpload = opt.file;

          const detailLabel =
            opt.strategy === "lossless"
              ? " • giữ nguyên 100% chữ gốc"
              : [
                  opt.pageCount ? `${opt.pageCount} trang` : "",
                  opt.qualityUsed
                    ? `chất lượng ${Math.round(opt.qualityUsed * 100)}%`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" • ");
          const note = `Đã tự tối ưu PDF: ${formatBytes(opt.originalBytes)} → ${formatBytes(opt.finalBytes)}${detailLabel ? ` • ${detailLabel}` : ""}`;

          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? { ...q, file: fileToUpload, optimizedNote: note, progress: 100 }
                : q
            )
          );
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: "uploading", progress: 5, error: undefined }
              : q
          )
        );

        const sigRes = await fetch("/api/uploads/signature", {
          method: "POST",
          headers,
          body: JSON.stringify({ resourceType: item.resourceType }),
        });

        const sigData = (await sigRes.json()) as SignatureResponse & {
          message?: string;
        };

        if (!sigRes.ok) {
          throw new Error(sigData.message || "Không thể lấy chữ ký upload.");
        }

        const uploaded = await uploadFileDirectToCloudinary(
          fileToUpload,
          sigData,
          (percent) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.localId === item.localId ? { ...q, progress: percent } : q
              )
            );
          }
        );

        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: "saving", progress: 100 }
              : q
          )
        );

        const payload: Record<string, unknown> = {
          publicId: uploaded.public_id,
          resourceType: item.resourceType,
          fileCategory: item.fileCategory,
          mimeType: fileToUpload.type || "",
          title:
            item.title.trim() || defaultTitleFromFilename(fileToUpload.name),
          description: description.trim(),
          album: album.trim() || "Chung",
          tags: tagsInput,
          originalFilename: fileToUpload.name,
        };

        if (typeof startingSortOrder === "number") {
          payload.sortOrder = startingSortOrder + idx;
        }

        const saveRes = await fetch("/api/images", {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        });

        const saveData = (await saveRes.json()) as {
          item?: ImageDTO;
          folderSlug?: string;
          message?: string;
        };

        if (!saveRes.ok || !saveData.item) {
          throw new Error(
            saveData.message || "Không thể lưu thông tin tệp vào database."
          );
        }

        createdItems.push(saveData.item);
        if (saveData.folderSlug) {
          resolvedFolderSlug = saveData.folderSlug;
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: "done", progress: 100 }
              : q
          )
        );
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Tải tệp lên thất bại.";
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: "error", error: msg }
              : q
          )
        );
      }
    }

    setIsSubmitting(false);

    if (createdItems.length > 0) {
      onUploaded(createdItems, resolvedFolderSlug);
    }

    if (createdItems.length === validItems.length) {
      clearCompletedAndReset();
      onClose();
    }
  }

  const readyCount = queue.filter(isItemUploadable).length;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: isSubmitting ? "none" : "any" } as Record<string, string>)}
      onCancel={(e) => {
        if (isSubmitting) e.preventDefault();
      }}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      className="mt-auto mb-0 mx-0 sm:m-auto w-full max-w-none sm:w-[min(94vw,46rem)] max-h-[92dvh] rounded-t-3xl rounded-b-none sm:rounded-3xl border border-white/12 bg-[#10141f] p-0 text-slate-100 shadow-2xl shadow-black/70"
    >
      <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
        <div className="h-1 w-10 rounded-full bg-white/20" />
      </div>

      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
            <CloudUpload className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 id={titleId} className="truncate text-base sm:text-lg font-semibold text-white">
              Tải lên Ảnh, Video, PDF & Tài liệu
            </h1>
            <p className="truncate text-[11px] sm:text-xs text-slate-400">
              Ảnh &amp; PDF tự nén nếu &gt; 10 MB • Video/Âm thanh tới 100 MB • Word/ZIP tới 10 MB
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => dialogRef.current?.close()}
          aria-label="Đóng hộp thoại tải lên"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="max-h-[calc(92dvh-84px)] overflow-y-auto p-4 sm:p-6 pb-safe sm:pb-6 space-y-4 sm:space-y-5"
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              addFiles(e.dataTransfer.files, false);
            }
          }}
          className={`relative rounded-2xl border-2 border-dashed p-5 sm:p-6 text-center transition ${
            isDragging
              ? "border-amber-400 bg-amber-400/10"
              : "border-white/15 bg-white/[0.02] hover:border-white/25"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                addFiles(e.target.files, false);
                e.target.value = "";
              }
            }}
          />

          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                addFiles(e.target.files, true);
                e.target.value = "";
              }
            }}
          />

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-400 sm:bg-white/5 sm:border sm:border-white/15 px-4 py-2.5 text-sm font-semibold sm:font-medium text-slate-950 sm:text-slate-100 shadow-lg sm:shadow-none transition hover:bg-amber-300 sm:hover:bg-white/10 disabled:opacity-50"
            >
              <FilePlus2 className="h-4 w-4 sm:text-indigo-300" />
              Chọn tệp (Ảnh, PDF, Video...)
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 sm:border-0 sm:bg-amber-400 px-4 py-2.5 text-sm font-medium sm:font-semibold text-slate-100 sm:text-slate-950 sm:shadow-lg sm:shadow-amber-950/30 transition hover:bg-white/10 sm:hover:bg-amber-300 disabled:opacity-50"
            >
              <FolderUp className="h-4 w-4 text-amber-300 sm:text-slate-950" />
              Chọn cả thư mục
            </button>

            <button
              type="button"
              disabled={isSubmitting || pastingClipboard}
              onClick={() => void handlePasteButtonClick()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-4 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
            >
              {pastingClipboard ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ClipboardPaste className="h-4 w-4" />
              )}
              Dán ảnh (Ctrl+V)
            </button>
          </div>

          <p className="mt-3 text-xs text-slate-400">
            Hỗ trợ mọi định dạng: <strong>Ảnh</strong>, <strong>PDF</strong>,{" "}
            <strong>Word / Excel / PowerPoint</strong>, <strong>Video (MP4/MOV)</strong>,{" "}
            <strong>Âm thanh (MP3/M4A)</strong>, <strong>ZIP / RAR / TXT</strong>.
          </p>
        </div>

        {/* Ordered queue list */}
        {queue.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Thứ tự hiển thị ({queue.length} tệp — dùng ↑ ↓ để sắp xếp)
              </span>
              {!isSubmitting && (
                <button
                  type="button"
                  onClick={clearCompletedAndReset}
                  className="text-rose-400 hover:text-rose-300"
                >
                  Xóa danh sách
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {queue.map((item, idx) => (
                <div
                  key={item.localId}
                  className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 text-xs font-bold text-amber-300">
                    {idx + 1}
                  </span>

                  {item.previewUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={item.previewUrl}
                      alt={item.title}
                      className="h-14 w-14 shrink-0 rounded-xl object-contain bg-black/50"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-white/10 bg-black/50">
                      <FileCategoryBadgeIcon
                        category={item.fileCategory}
                        format={item.format}
                        className="h-6 w-6"
                      />
                      <span className="mt-0.5 text-[9px] font-bold uppercase text-slate-300">
                        {item.format.slice(0, 5)}
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      type="text"
                      value={item.title}
                      disabled={isSubmitting || item.status === "done"}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQueue((prev) =>
                          prev.map((q) =>
                            q.localId === item.localId ? { ...q, title: val } : q
                          )
                        );
                      }}
                      placeholder="Tên tệp"
                      className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                    />

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">
                        {getFileCategoryLabel(item.fileCategory)} • {item.file.name} •{" "}
                        {formatBytes(item.file.size)}
                      </span>
                      {item.status === "optimizing" && (
                        <span className="shrink-0 text-amber-300 font-medium">
                          {item.progress > 0
                            ? `Đang nén ≤ 10 MB (${item.progress}%)`
                            : "Đang tối ưu ≤ 10 MB..."}
                        </span>
                      )}
                      {item.status === "uploading" && (
                        <span className="shrink-0 text-indigo-300 font-medium">
                          Đang tải {item.progress}%
                        </span>
                      )}
                      {item.status === "saving" && (
                        <span className="shrink-0 text-amber-300 font-medium">
                          Đang lưu...
                        </span>
                      )}
                      {item.status === "done" && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Xong
                        </span>
                      )}
                    </div>

                    {item.optimizedNote && !item.error && (
                      <p className="text-[11px] text-amber-300/90">
                        {item.optimizedNote}
                      </p>
                    )}

                    {(item.status === "optimizing" ||
                      item.status === "uploading" ||
                      item.status === "saving") && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full transition-all ${
                            item.status === "optimizing" && item.progress === 0
                              ? "w-1/2 animate-pulse bg-amber-400"
                              : item.status === "optimizing"
                                ? "bg-amber-400"
                                : "bg-gradient-to-r from-amber-400 to-emerald-400"
                          }`}
                          style={
                            item.status === "optimizing" && item.progress === 0
                              ? undefined
                              : { width: `${item.progress}%` }
                          }
                        />
                      </div>
                    )}

                    {item.error && (
                      <p className="flex items-center gap-1 text-xs text-rose-400">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.error}</span>
                      </p>
                    )}
                  </div>

                  {!isSubmitting && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        title="Đưa lên trước"
                        aria-label={`Đưa ${item.title} lên trước`}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queue.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        title="Đưa xuống sau"
                        aria-label={`Đưa ${item.title} xuống sau`}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.localId)}
                        aria-label={`Bỏ ${item.title}`}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Folder Name & Tags */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-amber-300">
              Tên thư mục (hiển thị khi chia sẻ Zalo)
            </label>
            <input
              type="text"
              required
              value={album}
              disabled={isSubmitting}
              onChange={(e) => setAlbum(e.target.value)}
              placeholder="Ví dụ: Hồ sơ, Tài liệu, Video..."
              list="existing-albums-datalist"
              className="w-full min-h-11 rounded-xl border border-amber-400/30 bg-black/35 px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <datalist id="existing-albums-datalist">
              {existingAlbums.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Thẻ tag (tùy chọn, cách nhau dấu phẩy)
            </label>
            <input
              type="text"
              value={tagsInput}
              disabled={isSubmitting}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="hồ sơ, pdf, video, tài liệu..."
              className="w-full min-h-11 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Ghi chú chung (tùy chọn)
          </label>
          <textarea
            rows={2}
            value={description}
            disabled={isSubmitting}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả ngắn gọn cho bộ tệp..."
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />
        </div>

        {passcodeRequired && (
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-300">
              <Lock className="h-3.5 w-3.5" />
              Mã bảo vệ quản trị
            </label>
            <input
              type="password"
              value={passcode}
              disabled={isSubmitting}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Nhập mã bảo vệ"
              className="w-full rounded-xl border border-amber-400/30 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>
        )}

        {globalError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{globalError}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => dialogRef.current?.close()}
            className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/5 disabled:opacity-40"
          >
            Hủy
          </button>

          <button
            type="submit"
            disabled={isSubmitting || readyCount === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-950/40 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải lên...
              </>
            ) : (
              <>
                <CloudUpload className="h-4 w-4" />
                Tải lên ({readyCount})
              </>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}

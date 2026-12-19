"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardPaste,
  CloudUpload,
  FolderUp,
  ImagePlus,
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
  extractImagesFromClipboardEvent,
  readImagesFromSystemClipboard,
} from "@/lib/shareFiles";
import type { ImageDTO } from "@/lib/types";

const MAX_FILE_BYTES = CLOUDINARY_MAX_BYTES; // 10 MB Cloudinary Free limit

interface QueuedFile {
  localId: string;
  file: File;
  previewUrl: string;
  title: string;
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
  uploadUrl: string;
  maxFileBytes: number;
}

function defaultTitleFromFilename(name: string): string {
  return name.replace(/\.[^/.]+$/, "").trim() || "Ảnh mới";
}

function naturalSortFiles(files: File[]): File[] {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, "vi", { numeric: true, sensitivity: "base" })
  );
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
                `Cloudinary từ chối file (HTTP ${xhr.status}).`
            )
          );
        }
      } catch {
        reject(new Error(`Lỗi phản hồi từ Cloudinary (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Mất kết nối mạng khi gửi ảnh lên Cloudinary."));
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

  // Accept files pasted globally before the dialog opened
  useEffect(() => {
    if (open && initialFiles && initialFiles.length > 0) {
      addFiles(initialFiles, false);
      onInitialFilesConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFiles]);

  // Support Ctrl+V / Cmd+V directly while the upload dialog is open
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

  // Manage native modal lifecycle cleanly
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback for browsers without <dialog closedby="any"> support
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
      queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addFiles(files: FileList | File[], fromFolderPicker = false) {
    setGlobalError(null);
    const rawList = Array.from(files);

    // Auto-detect folder name when user selects an entire folder (e.g. "Hiến Máu Tình Nguyện")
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

    // Natural sort (1, 2, ..., 10) so uploaded order matches Windows Explorer exactly
    const sortedList = naturalSortFiles(rawList);
    const nextItems: QueuedFile[] = [];
    let skippedNonImage = 0;

    for (const file of sortedList) {
      if (!file.type.startsWith("image/")) {
        skippedNonImage += 1;
        continue;
      }

      const needsAutoOptimize = file.size > MAX_FILE_BYTES;
      nextItems.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        title: defaultTitleFromFilename(file.name),
        status: "ready",
        progress: 0,
        optimizedNote: needsAutoOptimize
          ? `Vượt 10 MB (${formatBytes(file.size)}) — sẽ tự nén giữ nét tối đa về ~9.8 MB`
          : undefined,
      });
    }

    if (skippedNonImage > 0 && nextItems.length === 0) {
      setGlobalError("Không tìm thấy file ảnh hợp lệ nào trong lựa chọn của bạn.");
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
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.localId !== localId);
    });
  }

  function clearCompletedAndReset() {
    queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setQueue([]);
    setDescription("");
    setTagsInput("");
    setGlobalError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validItems = queue.filter(
      (item) => item.status === "ready" || item.status === "error"
    );

    if (validItems.length === 0) {
      setGlobalError("Vui lòng chọn ít nhất 1 ảnh hợp lệ để tải lên.");
      return;
    }

    if (passcodeRequired && !passcode.trim()) {
      setGlobalError("Vui lòng nhập mã bảo vệ quản trị trước khi tải ảnh lên.");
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

    // Upload sequentially in exact queue order so sortOrder in MongoDB matches 1 -> 2 -> 3...
    for (let idx = 0; idx < validItems.length; idx += 1) {
      const item = validItems[idx];
      try {
        let fileToUpload = item.file;

        // Auto-optimize ONLY if file exceeds Cloudinary's 10 MB limit (files <= 10 MB stay 100% original!)
        if (fileToUpload.size > MAX_FILE_BYTES) {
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
            MAX_FILE_BYTES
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
            saveData.message || "Không thể lưu thông tin ảnh vào database."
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
          err instanceof Error ? err.message : "Tải ảnh lên thất bại.";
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

  const readyCount = queue.filter(
    (q) => q.status === "ready" || q.status === "error"
  ).length;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: isSubmitting ? "none" : "any" } as Record<string, string>)}
      onCancel={(e) => {
        if (isSubmitting) {
          e.preventDefault();
        }
      }}
      onClose={() => {
        if (!isSubmitting) {
          onClose();
        }
      }}
      className="mt-auto mb-0 mx-0 sm:m-auto w-full max-w-none sm:w-[min(94vw,46rem)] max-h-[92dvh] rounded-t-3xl rounded-b-none sm:rounded-3xl border border-white/12 bg-[#10141f] p-0 text-slate-100 shadow-2xl shadow-black/70"
    >
      {/* Mobile sheet grab handle */}
      <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
        <div className="h-1 w-10 rounded-full bg-white/20" />
      </div>

      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
            <FolderUp className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 id={titleId} className="truncate text-base sm:text-lg font-semibold text-white">
              Tải thư mục hoặc nhiều ảnh lên
            </h1>
            <p className="truncate text-[11px] sm:text-xs text-slate-400">
              Ảnh ≤ 10 MB giữ 100% gốc • Ảnh &gt; 10 MB tự tối ưu sát 10 MB
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => dialogRef.current?.close()}
          aria-label="Đóng hộp thoại tải ảnh"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="max-h-[calc(92dvh-84px)] overflow-y-auto p-4 sm:p-6 pb-safe sm:pb-6 space-y-4 sm:space-y-5"
      >
        {/* Dropzone with both Folder Picker and Multi-Image Picker */}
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
          className={`relative rounded-2xl border-2 border-dashed p-6 text-center transition ${
            isDragging
              ? "border-amber-400 bg-amber-400/10"
              : "border-white/15 bg-white/[0.02] hover:border-white/25"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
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
            accept="image/*"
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
              <ImagePlus className="h-4 w-4 sm:text-indigo-300" />
              Chọn nhiều ảnh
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
            Hỗ trợ kéo thả, chọn cả thư mục, hoặc bấm <strong>Ctrl+V</strong> / <strong>Dán ảnh</strong> để dán ảnh vừa sao chép hoặc chụp màn hình.
          </p>
        </div>

        {/* Ordered queue list */}
        {queue.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Thứ tự hiển thị khi chia sẻ ({queue.length} ảnh — dùng mũi tên ↑ ↓ để sắp xếp)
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

                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.previewUrl}
                    alt={item.title}
                    className="h-14 w-14 shrink-0 rounded-xl object-contain bg-black/50"
                  />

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
                      placeholder="Tên ảnh"
                      className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                    />

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">
                        {item.file.name} • {formatBytes(item.file.size)}
                      </span>
                      {item.status === "optimizing" && (
                        <span className="text-amber-300 font-medium">
                          Đang tối ưu về &lt; 10 MB...
                        </span>
                      )}
                      {item.status === "uploading" && (
                        <span className="text-indigo-300 font-medium">
                          Đang tải {item.progress}%
                        </span>
                      )}
                      {item.status === "saving" && (
                        <span className="text-amber-300 font-medium">
                          Đang lưu...
                        </span>
                      )}
                      {item.status === "done" && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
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
                            item.status === "optimizing"
                              ? "w-1/2 animate-pulse bg-amber-400"
                              : "bg-gradient-to-r from-amber-400 to-emerald-400"
                          }`}
                          style={
                            item.status === "optimizing"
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
                        aria-label={`Đưa ảnh ${item.title} lên trước`}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queue.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        title="Đưa xuống sau"
                        aria-label={`Đưa ảnh ${item.title} xuống sau`}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.localId)}
                        aria-label={`Bỏ ảnh ${item.title}`}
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
              placeholder="Ví dụ: Hiến Máu Tình Nguyện"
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
              placeholder="giấy chứng nhận, hồ sơ..."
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
            placeholder="Ghi chú ngắn gọn cho bộ ảnh..."
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />
        </div>

        {passcodeRequired && (
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-300">
              <Lock className="h-3.5 w-3.5" />
              Mã bảo vệ quản trị (Admin Passcode)
            </label>
            <input
              type="password"
              value={passcode}
              disabled={isSubmitting}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Nhập ADMIN_PASSCODE"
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
                Tải lên đúng thứ tự ({readyCount})
              </>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}

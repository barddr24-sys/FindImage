"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  ImagePlus,
  Loader2,
  Lock,
  Trash2,
  X,
} from "lucide-react";
import { formatBytes } from "@/lib/imageUrls";
import type { ImageDTO } from "@/lib/types";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB Cloudinary Free limit

interface QueuedFile {
  localId: string;
  file: File;
  previewUrl: string;
  title: string;
  status: "ready" | "uploading" | "saving" | "done" | "error";
  progress: number;
  error?: string;
}

interface UploadDialogProps {
  open: boolean;
  onClose: () => void;
  existingAlbums: string[];
  passcodeRequired: boolean;
  savedPasscode: string;
  onSavePasscode: (passcode: string) => void;
  onUploaded: (createdItems: ImageDTO[]) => void;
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
  return name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || "Ảnh mới";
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
  passcodeRequired,
  savedPasscode,
  onSavePasscode,
  onUploaded,
}: UploadDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [album, setAlbum] = useState("Chung");
  const [tagsInput, setTagsInput] = useState("");
  const [description, setDescription] = useState("");
  const [passcode, setPasscode] = useState(savedPasscode);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    setPasscode(savedPasscode);
  }, [savedPasscode]);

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

  // Fallback for browsers without <dialog closedby="any"> support (e.g. Safari)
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

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addFiles(files: FileList | File[]) {
    setGlobalError(null);
    const list = Array.from(files);
    const nextItems: QueuedFile[] = [];

    for (const file of list) {
      if (!file.type.startsWith("image/")) {
        setGlobalError(`File "${file.name}" không phải là định dạng ảnh hỗ trợ.`);
        continue;
      }

      const tooLarge = file.size > MAX_FILE_BYTES;
      nextItems.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        title: defaultTitleFromFilename(file.name),
        status: tooLarge ? "error" : "ready",
        progress: 0,
        error: tooLarge
          ? `Vượt giới hạn 10 MB gói Free Cloudinary (${formatBytes(file.size)}).`
          : undefined,
      });
    }

    if (nextItems.length > 0) {
      setQueue((prev) => [...prev, ...nextItems]);
    }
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
    const uploadable = queue.filter(
      (item) => item.status === "ready" || item.status === "error"
    );
    const validItems = uploadable.filter(
      (item) => item.file.size <= MAX_FILE_BYTES
    );

    if (validItems.length === 0) {
      setGlobalError("Vui lòng chọn ít nhất 1 ảnh hợp lệ (tối đa 10 MB/ảnh).");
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

    for (const item of validItems) {
      try {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: "uploading", progress: 5, error: undefined }
              : q
          )
        );

        // Step 1: Request fresh short-lived upload signature from backend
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

        // Step 2: Upload 100% original file directly to Cloudinary (bypasses Vercel 4.5MB limit)
        const uploaded = await uploadFileDirectToCloudinary(
          item.file,
          sigData,
          (percent) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.localId === item.localId ? { ...q, progress: percent } : q
              )
            );
          }
        );

        // Step 3: Backend verifies asset with Cloudinary Admin API & persists to MongoDB
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: "saving", progress: 100 }
              : q
          )
        );

        const saveRes = await fetch("/api/images", {
          method: "POST",
          headers,
          body: JSON.stringify({
            publicId: uploaded.public_id,
            title: item.title.trim() || defaultTitleFromFilename(item.file.name),
            description: description.trim(),
            album: album.trim() || "Chung",
            tags: tagsInput,
            originalFilename: item.file.name,
          }),
        });

        const saveData = (await saveRes.json()) as {
          item?: ImageDTO;
          message?: string;
        };

        if (!saveRes.ok || !saveData.item) {
          throw new Error(saveData.message || "Không thể lưu thông tin ảnh vào database.");
        }

        createdItems.push(saveData.item);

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
      onUploaded(createdItems);
    }

    // Auto close if every item succeeded
    if (createdItems.length === validItems.length) {
      clearCompletedAndReset();
      onClose();
    }
  }

  const readyCount = queue.filter(
    (q) => q.status === "ready" || (q.status === "error" && q.file.size <= MAX_FILE_BYTES)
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
      className="m-auto w-[min(94vw,44rem)] max-h-[90dvh] rounded-3xl border border-white/12 bg-[#10141f] p-0 text-slate-100 shadow-2xl shadow-black/70"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-300">
            <CloudUpload className="h-5 w-5" />
          </div>
          <div>
            <h1 id={titleId} className="text-lg font-semibold text-white">
              Tải ảnh gốc lên Cloudinary
            </h1>
            <p className="text-xs text-slate-400">
              Giữ nguyên 100% chất lượng file gốc • Tối đa 10 MB mỗi ảnh
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => dialogRef.current?.close()}
          aria-label="Đóng hộp thoại tải ảnh"
          className="rounded-xl p-2 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="max-h-[calc(90dvh-76px)] overflow-y-auto p-6 space-y-5">
        {/* Dropzone */}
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
              addFiles(e.dataTransfer.files);
            }
          }}
          className={`relative rounded-2xl border-2 border-dashed p-6 text-center transition ${
            isDragging
              ? "border-indigo-400 bg-indigo-500/15"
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
                addFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />
          <ImagePlus className="mx-auto mb-3 h-9 w-9 text-indigo-300" />
          <p className="text-sm font-medium text-slate-100">
            Kéo thả ảnh vào đây hoặc{" "}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-indigo-400 underline underline-offset-4 hover:text-indigo-300"
            >
              chọn từ thiết bị
            </button>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Hỗ trợ chọn nhiều ảnh cùng lúc (JPG, PNG, WebP, GIF, AVIF...)
          </p>
        </div>

        {/* Queued files list */}
        {queue.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Danh sách chờ tải lên ({queue.length} ảnh)</span>
              {!isSubmitting && (
                <button
                  type="button"
                  onClick={clearCompletedAndReset}
                  className="text-rose-400 hover:text-rose-300"
                >
                  Xóa hết danh sách
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {queue.map((item) => (
                <div
                  key={item.localId}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.previewUrl}
                    alt={item.title}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover bg-slate-900"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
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
                      placeholder="Tiêu đề ảnh"
                      className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                    />

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">
                        {item.file.name} • {formatBytes(item.file.size)}
                      </span>
                      {item.status === "uploading" && (
                        <span className="text-indigo-300 font-medium">
                          Đang tải {item.progress}%
                        </span>
                      )}
                      {item.status === "saving" && (
                        <span className="text-amber-300 font-medium">
                          Đang lưu MongoDB...
                        </span>
                      )}
                      {item.status === "done" && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Hoàn tất
                        </span>
                      )}
                    </div>

                    {(item.status === "uploading" || item.status === "saving") && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all"
                          style={{ width: `${item.progress}%` }}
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
                    <button
                      type="button"
                      onClick={() => removeItem(item.localId)}
                      aria-label={`Bỏ ảnh ${item.title}`}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Shared metadata */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Album / Bộ sưu tập
            </label>
            <input
              type="text"
              value={album}
              disabled={isSubmitting}
              onChange={(e) => setAlbum(e.target.value)}
              placeholder="Ví dụ: Du lịch, Ảnh nền, Meme..."
              list="existing-albums-datalist"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
            <datalist id="existing-albums-datalist">
              {existingAlbums.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Thẻ tag (cách nhau bằng dấu phẩy)
            </label>
            <input
              type="text"
              value={tagsInput}
              disabled={isSubmitting}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="wallpaper, 4k, thiên nhiên"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Mô tả (hiển thị khi chia sẻ lên Facebook / Zalo)
          </label>
          <textarea
            rows={2}
            value={description}
            disabled={isSubmitting}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả ngắn gọn về bức ảnh..."
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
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
              placeholder="Nhập ADMIN_PASSCODE để cho phép tải lên"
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
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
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

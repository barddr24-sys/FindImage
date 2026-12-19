import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyCloudinaryAsset } from "@/lib/cloudinary";
import { verifyWriteAccess } from "@/lib/auth";
import { FolderModel } from "@/models/Folder";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import { normalizeTags, queryGallery } from "@/lib/images.service";
import {
  ensureFolderByName,
  getNextSortOrderForFolder,
} from "@/lib/folders.service";
import {
  classifyFileMeta,
  type CloudinaryResourceType,
  type FileCategory,
} from "@/lib/fileTypes";
import { invalidateCache } from "@/lib/redis";
import { serializeImage } from "@/lib/types";

export const dynamic = "force-dynamic";

const createImageSchema = z.object({
  publicId: z.string().trim().min(1, "Thiếu publicId từ Cloudinary").max(300),
  resourceType: z.enum(["image", "video", "raw"]).optional().default("image"),
  fileCategory: z
    .enum(["image", "video", "audio", "pdf", "document", "archive", "other"])
    .optional(),
  mimeType: z.string().trim().max(150).optional().default(""),
  title: z.string().trim().min(1, "Vui lòng nhập tên tệp").max(160),
  description: z.string().trim().max(1000).optional().default(""),
  album: z.string().trim().max(120).optional().default("Chung"),
  sortOrder: z.number().int().min(0).optional(),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
  originalFilename: z.string().trim().min(1).max(255).optional(),
});

export async function GET(request: NextRequest) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = request.nextUrl;
    const sortParam = searchParams.get("sort");
    const sort =
      sortParam === "order" ||
      sortParam === "downloads" ||
      sortParam === "views"
        ? sortParam
        : "newest";

    const categoryParam = searchParams.get("category") || undefined;

    const data = await queryGallery({
      q: searchParams.get("q") || undefined,
      album: searchParams.get("album") || undefined,
      tag: searchParams.get("tag") || undefined,
      category: categoryParam as FileCategory | "all" | undefined,
      sort,
      page: Number(searchParams.get("page") || 1),
      limit: Number(searchParams.get("limit") || 24),
    });

    return NextResponse.json(data);
  } catch (err: unknown) {
    console.error("[GET /api/images] Error:", err);
    return NextResponse.json(
      {
        error: "DB_UNAVAILABLE",
        message:
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách tệp từ MongoDB.",
      },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = createImageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_FAILED",
        message: parsed.error.issues[0]?.message || "Thông tin ảnh chưa hợp lệ.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  try {
    const resourceType: CloudinaryResourceType = parsed.data.resourceType;

    // 1. Authoritatively verify the asset on Cloudinary before saving to MongoDB
    const verified = await verifyCloudinaryAsset(
      parsed.data.publicId,
      resourceType
    );

    // 2. Persist in MongoDB (idempotent on duplicate publicId)
    await connectToDatabase();
    const existing = await ImageAssetModel.findOne({
      publicId: verified.publicId,
    }).lean<ImageAssetDoc | null>();

    if (existing) {
      return NextResponse.json(
        { item: serializeImage(existing), deduplicated: true },
        { status: 200 }
      );
    }

    const folder = await ensureFolderByName(parsed.data.album || "Chung");
    const nextOrder =
      typeof parsed.data.sortOrder === "number"
        ? parsed.data.sortOrder
        : await getNextSortOrderForFolder(folder._id);

    const tags = normalizeTags(parsed.data.tags);
    const fallbackFilename =
      verified.publicId.split("/").pop() || `file.${verified.format}`;
    const originalFilename = parsed.data.originalFilename || fallbackFilename;
    const classified = classifyFileMeta(originalFilename, parsed.data.mimeType);

    const created = await ImageAssetModel.create({
      publicId: verified.publicId,
      assetId: verified.assetId,
      title: parsed.data.title,
      description: parsed.data.description,
      album: folder.name,
      folderId: folder._id,
      sortOrder: nextOrder,
      tags,
      originalFilename,
      secureUrl: verified.secureUrl,
      format: verified.format || classified.format,
      width: verified.width,
      height: verified.height,
      bytes: verified.bytes,
      duration: verified.duration,
      resourceType: verified.resourceType,
      fileCategory: parsed.data.fileCategory || classified.fileCategory,
      mimeType: parsed.data.mimeType || "",
    });

    await FolderModel.updateOne(
      { _id: folder._id },
      { $set: { updatedAt: new Date() } }
    );

    await invalidateCache({ folderSlugs: [folder.slug] });

    return NextResponse.json(
      {
        item: serializeImage(created.toObject() as ImageAssetDoc),
        folderSlug: folder.slug,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("[POST /api/images] Error:", err);
    return NextResponse.json(
      {
        error: "PERSISTENCE_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "Không thể xác thực ảnh hoặc lưu vào cơ sở dữ liệu.",
      },
      { status: 500 }
    );
  }
}

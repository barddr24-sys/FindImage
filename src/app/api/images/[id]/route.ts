import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import { deleteCloudinaryAsset } from "@/lib/cloudinary";
import { verifyWriteAccess } from "@/lib/auth";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import { FolderModel, type FolderDoc } from "@/models/Folder";
import { getImageById, normalizeTags } from "@/lib/images.service";
import {
  ensureFolderByName,
  getNextSortOrderForFolder,
} from "@/lib/folders.service";
import { invalidateCache } from "@/lib/redis";
import { serializeImage } from "@/lib/types";

export const dynamic = "force-dynamic";

const updateImageSchema = z.object({
  title: z.string().trim().min(1, "Tiêu đề không được để trống").max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  album: z.string().trim().min(1).max(80).optional(),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const trackView = request.nextUrl.searchParams.get("trackView") === "1";

  try {
    const item = await getImageById(id, { incrementView: trackView });
    if (!item) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy ảnh." },
        { status: 404 }
      );
    }
    return NextResponse.json({ item });
  } catch (err: unknown) {
    console.error("[GET /api/images/[id]] Error:", err);
    return NextResponse.json(
      {
        error: "DB_UNAVAILABLE",
        message: "Không thể đọc thông tin ảnh từ cơ sở dữ liệu.",
      },
      { status: 503 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "ID ảnh không hợp lệ." },
      { status: 400 }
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

  const parsed = updateImageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_FAILED",
        message: parsed.error.issues[0]?.message || "Dữ liệu cập nhật chưa hợp lệ.",
      },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const beforeDoc = await ImageAssetModel.findById(id)
      .select("folderId")
      .lean<{ folderId?: mongoose.Types.ObjectId } | null>();
    const prevFolder = beforeDoc?.folderId
      ? await FolderModel.findById(beforeDoc.folderId)
          .select("slug")
          .lean<Pick<FolderDoc, "slug"> | null>()
      : null;

    const updateFields: Record<string, unknown> = {};
    let nextFolderSlug: string | undefined;
    if (parsed.data.title !== undefined) updateFields.title = parsed.data.title;
    if (parsed.data.description !== undefined)
      updateFields.description = parsed.data.description;
    if (parsed.data.album !== undefined) {
      const targetFolder = await ensureFolderByName(parsed.data.album);
      updateFields.album = targetFolder.name;
      updateFields.folderId = targetFolder._id;
      updateFields.sortOrder = await getNextSortOrderForFolder(targetFolder._id);
      nextFolderSlug = targetFolder.slug;
    }
    if (parsed.data.tags !== undefined)
      updateFields.tags = normalizeTags(parsed.data.tags);

    const updated = await ImageAssetModel.findByIdAndUpdate(id, updateFields, {
      new: true,
    }).lean<ImageAssetDoc | null>();

    if (!updated) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy ảnh cần cập nhật." },
        { status: 404 }
      );
    }

    await invalidateCache({
      folderSlugs: [prevFolder?.slug, nextFolderSlug],
      imageIds: [id],
    });

    return NextResponse.json({ item: serializeImage(updated) });
  } catch (err: unknown) {
    console.error("[PATCH /api/images/[id]] Error:", err);
    return NextResponse.json(
      { error: "PERSISTENCE_FAILED", message: "Không thể cập nhật thông tin ảnh." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "ID ảnh không hợp lệ." },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const existing = await ImageAssetModel.findById(id).lean<ImageAssetDoc | null>();
    if (!existing) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Ảnh không tồn tại hoặc đã bị xóa." },
        { status: 404 }
      );
    }

    const parentFolder = existing.folderId
      ? await FolderModel.findById(existing.folderId)
          .select("slug")
          .lean<Pick<FolderDoc, "slug"> | null>()
      : null;

    // Delete from Cloudinary first using the exact resourceType (image / video / raw)
    const resourceType =
      existing.resourceType === "video" || existing.resourceType === "raw"
        ? existing.resourceType
        : "image";
    await deleteCloudinaryAsset(existing.publicId, resourceType);

    // Then remove metadata from MongoDB
    await ImageAssetModel.findByIdAndDelete(id);

    await invalidateCache({
      folderSlugs: [parentFolder?.slug],
      imageIds: [id],
    });

    return NextResponse.json({ deleted: true, id });
  } catch (err: unknown) {
    console.error("[DELETE /api/images/[id]] Error:", err);
    return NextResponse.json(
      {
        error: "DELETE_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "Không thể xóa ảnh trên Cloudinary/MongoDB.",
      },
      { status: 500 }
    );
  }
}


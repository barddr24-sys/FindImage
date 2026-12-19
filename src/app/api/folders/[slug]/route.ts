import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import { deleteCloudinaryAsset } from "@/lib/cloudinary";
import { verifyWriteAccess } from "@/lib/auth";
import { FolderModel, type FolderDoc } from "@/models/Folder";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import {
  getFolderBySlugOrId,
  updateFolderMetadata,
} from "@/lib/folders.service";
import { invalidateCache } from "@/lib/redis";

export const dynamic = "force-dynamic";

const patchFolderSchema = z.object({
  name: z.string().trim().min(1, "Tên thư mục không được để trống").max(120).optional(),
  description: z.string().trim().max(500).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const trackView = request.nextUrl.searchParams.get("trackView") === "1";

  try {
    const detail = await getFolderBySlugOrId(slug, { incrementView: trackView });
    if (!detail) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy thư mục." },
        { status: 404 }
      );
    }
    return NextResponse.json(detail);
  } catch (err: unknown) {
    console.error("[GET /api/folders/[slug]] Error:", err);
    return NextResponse.json(
      { error: "DB_UNAVAILABLE", message: "Không thể tải thư mục." },
      { status: 503 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = patchFolderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_FAILED",
        message: parsed.error.issues[0]?.message || "Thông tin thư mục chưa hợp lệ.",
      },
      { status: 400 }
    );
  }

  try {
    const updated = await updateFolderMetadata(slug, parsed.data);
    if (!updated) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy thư mục." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      folder: {
        id: updated._id.toString(),
        name: updated.name,
        slug: updated.slug,
        description: updated.description ?? "",
      },
    });
  } catch (err: unknown) {
    console.error("[PATCH /api/folders/[slug]] Error:", err);
    return NextResponse.json(
      { error: "PERSISTENCE_FAILED", message: "Không thể cập nhật thư mục." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  try {
    await connectToDatabase();
    const decoded = decodeURIComponent(slug).trim();
    const isObjectId = mongoose.Types.ObjectId.isValid(decoded);
    const query = isObjectId
      ? { $or: [{ slug: decoded.toLowerCase() }, { _id: decoded }] }
      : { slug: decoded.toLowerCase() };

    const folder = await FolderModel.findOne(query).lean<FolderDoc | null>();
    if (!folder) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Thư mục không tồn tại." },
        { status: 404 }
      );
    }

    // Delete all child assets on Cloudinary first, then DB
    const childImages = await ImageAssetModel.find({
      folderId: folder._id,
    }).lean<ImageAssetDoc[]>();

    for (const img of childImages) {
      const resourceType =
        img.resourceType === "video" || img.resourceType === "raw"
          ? img.resourceType
          : "image";
      await deleteCloudinaryAsset(img.publicId, resourceType);
    }

    await ImageAssetModel.deleteMany({ folderId: folder._id });
    await FolderModel.findByIdAndDelete(folder._id);

    await invalidateCache({
      folderSlugs: [folder.slug],
      imageIds: childImages.map((img) => img._id.toString()),
    });

    return NextResponse.json({
      deleted: true,
      deletedImagesCount: childImages.length,
    });
  } catch (err: unknown) {
    console.error("[DELETE /api/folders/[slug]] Error:", err);
    return NextResponse.json(
      { error: "DELETE_FAILED", message: "Không thể xóa thư mục và ảnh bên trong." },
      { status: 500 }
    );
  }
}


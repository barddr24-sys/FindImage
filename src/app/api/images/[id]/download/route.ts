import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import { buildOriginalDownloadUrl } from "@/lib/imageUrls";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "ID ảnh không hợp lệ." },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const doc = await ImageAssetModel.findByIdAndUpdate(
      id,
      { $inc: { downloadCount: 1 } },
      { new: true }
    ).lean<ImageAssetDoc | null>();

    if (!doc) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy ảnh để tải về." },
        { status: 404 }
      );
    }

    // Redirect directly to Cloudinary's 100% ORIGINAL file with fl_attachment
    // (preserves exact original quality AND avoids Vercel Serverless egress/timeout limits)
    const downloadUrl = buildOriginalDownloadUrl(
      doc.secureUrl,
      doc.originalFilename || doc.title
    );

    return NextResponse.redirect(downloadUrl, {
      status: 302,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    console.error("[GET /api/images/[id]/download] Error:", err);
    return NextResponse.json(
      { error: "DOWNLOAD_FAILED", message: "Không thể tạo liên kết tải ảnh gốc." },
      { status: 500 }
    );
  }
}


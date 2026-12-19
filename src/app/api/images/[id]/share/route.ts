import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";

export const dynamic = "force-dynamic";

export async function POST(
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
    const updated = await ImageAssetModel.findByIdAndUpdate(
      id,
      { $inc: { shareCount: 1 } },
      { new: true }
    ).lean<ImageAssetDoc | null>();

    if (!updated) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy ảnh." },
        { status: 404 }
      );
    }

    return NextResponse.json({ shareCount: updated.shareCount });
  } catch (err: unknown) {
    console.error("[POST /api/images/[id]/share] Error:", err);
    return NextResponse.json(
      { error: "SHARE_TRACK_FAILED", message: "Không thể ghi nhận lượt chia sẻ." },
      { status: 500 }
    );
  }
}


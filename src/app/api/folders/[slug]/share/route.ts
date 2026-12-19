import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { FolderModel, type FolderDoc } from "@/models/Folder";

export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  try {
    await connectToDatabase();
    const decoded = decodeURIComponent(slug).trim();
    const isObjectId = mongoose.Types.ObjectId.isValid(decoded);
    const query = isObjectId
      ? { $or: [{ slug: decoded.toLowerCase() }, { _id: decoded }] }
      : { slug: decoded.toLowerCase() };

    const updated = await FolderModel.findOneAndUpdate(
      query,
      { $inc: { shareCount: 1 } },
      { new: true }
    ).lean<FolderDoc | null>();

    if (!updated) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy thư mục." },
        { status: 404 }
      );
    }

    return NextResponse.json({ shareCount: updated.shareCount });
  } catch (err: unknown) {
    console.error("[POST /api/folders/[slug]/share] Error:", err);
    return NextResponse.json(
      { error: "SHARE_TRACK_FAILED", message: "Không thể ghi nhận lượt chia sẻ." },
      { status: 500 }
    );
  }
}


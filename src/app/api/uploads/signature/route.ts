import { NextRequest, NextResponse } from "next/server";
import { createSignedUploadParams } from "@/lib/cloudinary";
import { verifyWriteAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  try {
    const signed = createSignedUploadParams();
    return NextResponse.json({
      ...signed,
      maxFileBytes: 10 * 1024 * 1024, // 10 MB Cloudinary Free limit
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Không thể tạo chữ ký upload Cloudinary.";
    return NextResponse.json(
      { error: "CLOUDINARY_CONFIG_ERROR", message },
      { status: 500 }
    );
  }
}


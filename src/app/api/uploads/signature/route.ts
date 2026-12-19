import { NextRequest, NextResponse } from "next/server";
import { createSignedUploadParams } from "@/lib/cloudinary";
import { verifyWriteAccess } from "@/lib/auth";
import type { CloudinaryResourceType } from "@/lib/fileTypes";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const access = verifyWriteAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: access.message },
      { status: 401 }
    );
  }

  let resourceType: CloudinaryResourceType = "image";
  try {
    const body = (await request.json().catch(() => ({}))) as {
      resourceType?: string;
    };
    if (body?.resourceType === "video" || body?.resourceType === "raw") {
      resourceType = body.resourceType;
    }
  } catch {
    // Default to image if empty body
  }

  try {
    const signed = createSignedUploadParams({ resourceType });
    return NextResponse.json(signed);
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

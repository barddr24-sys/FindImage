import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { getAuthenticatedAssetUrl } from "@/lib/cloudinary";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import {
  buildOriginalDownloadUrl,
  sanitizeDownloadFilename,
} from "@/lib/imageUrls";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "ID tệp không hợp lệ." },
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
        { error: "NOT_FOUND", message: "Không tìm thấy tệp để tải về." },
        { status: 404 }
      );
    }

    const resourceType =
      doc.resourceType === "video" || doc.resourceType === "raw"
        ? doc.resourceType
        : "image";

    // For raw files (PDF, ZIP, DOCX, XLSX, TXT...), always use authenticated Cloudinary download URL
    // so PDFs/ZIPs work reliably even on Cloudinary Free default ACL.
    if (resourceType === "raw") {
      const signedUrl = getAuthenticatedAssetUrl(doc.publicId, "raw", {
        attachment: true,
        expiresInSeconds: 300,
      });

      if (doc.bytes <= 4.2 * 1024 * 1024) {
        const upstream = await fetch(signedUrl);
        if (upstream.ok && upstream.body) {
          const rawFilename =
            doc.originalFilename || `${doc.title}.${doc.format}`;
          const ext = doc.format ? `.${doc.format}` : "";
          const asciiFallback = `${sanitizeDownloadFilename(rawFilename)}${
            rawFilename.includes(".") ? "" : ext
          }`;
          const utf8Encoded = encodeURIComponent(rawFilename);

          return new NextResponse(upstream.body, {
            status: 200,
            headers: {
              "Content-Type":
                doc.fileCategory === "pdf"
                  ? "application/pdf"
                  : doc.mimeType ||
                    upstream.headers.get("content-type") ||
                    "application/octet-stream",
              "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
              "Cache-Control": "no-store",
            },
          });
        }
      }

      return NextResponse.redirect(signedUrl, {
        status: 302,
        headers: { "Cache-Control": "no-store" },
      });
    }

    // For images & videos (up to 100 MB), redirect directly to Cloudinary CDN with fl_attachment
    const downloadUrl = buildOriginalDownloadUrl(
      doc.secureUrl,
      doc.originalFilename || doc.title,
      resourceType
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
      { error: "DOWNLOAD_FAILED", message: "Không thể tạo liên kết tải tệp gốc." },
      { status: 500 }
    );
  }
}

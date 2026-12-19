import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { getAuthenticatedAssetUrl } from "@/lib/cloudinary";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import { sanitizeDownloadFilename } from "@/lib/imageUrls";

export const dynamic = "force-dynamic";

function resolvePreviewContentType(doc: ImageAssetDoc, upstreamType: string | null): string {
  if (doc.fileCategory === "pdf" || doc.format?.toLowerCase() === "pdf") {
    return "application/pdf";
  }
  if (doc.mimeType) return doc.mimeType;
  if (upstreamType && upstreamType !== "application/octet-stream") {
    return upstreamType;
  }
  return "application/octet-stream";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const isBlobMode = request.nextUrl.searchParams.get("mode") === "blob";

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "ID tệp không hợp lệ." },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const doc = await ImageAssetModel.findById(id).lean<ImageAssetDoc | null>();

    if (!doc) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy tệp." },
        { status: 404 }
      );
    }

    const resourceType =
      doc.resourceType === "video" || doc.resourceType === "raw"
        ? doc.resourceType
        : "image";

    // For image & video, redirect straight to Cloudinary CDN
    if (resourceType !== "raw") {
      return NextResponse.redirect(doc.secureUrl, { status: 302 });
    }

    // For raw files (PDF, ZIP, DOCX, XLSX...), use Cloudinary's authenticated private_download_url
    // so PDFs and ZIPs always deliver 200 OK even on Cloudinary Free accounts with default ACL.
    const signedFetchUrl = getAuthenticatedAssetUrl(doc.publicId, "raw", {
      attachment: false,
      expiresInSeconds: 300,
    });

    // For files > 4.2 MB (near Vercel serverless 4.5 MB body limit), redirect straight to the signed URL
    if (doc.bytes > 4.2 * 1024 * 1024) {
      return NextResponse.redirect(signedFetchUrl, {
        status: 302,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const upstream = await fetch(signedFetchUrl);
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        {
          error: "UPSTREAM_ERROR",
          message: `Không thể tải xem trước từ Cloudinary (HTTP ${upstream.status}).`,
        },
        { status: 502 }
      );
    }

    if (isBlobMode) {
      // Serve raw bytes as octet-stream without Content-Disposition so IDM / mobile browsers
      // never hijack fetch() into a file download — rendered directly on Canvas via pdfjs-dist.
      return new NextResponse(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "private, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const rawFilename = doc.originalFilename || `${doc.title}.${doc.format}`;
    const ext = doc.format ? `.${doc.format}` : "";
    const asciiFallback = `${sanitizeDownloadFilename(rawFilename)}${
      rawFilename.includes(".") ? "" : ext
    }`;
    const utf8Encoded = encodeURIComponent(rawFilename);
    const contentType = resolvePreviewContentType(
      doc,
      upstream.headers.get("content-type")
    );

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    console.error("[GET /api/images/[id]/preview] Error:", err);
    return NextResponse.json(
      { error: "PREVIEW_FAILED", message: "Không thể tải xem trước tệp." },
      { status: 500 }
    );
  }
}


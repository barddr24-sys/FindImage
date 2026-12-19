import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyWriteAccess } from "@/lib/auth";
import {
  ensureFolderByName,
  listFolderSummaries,
} from "@/lib/folders.service";
import { invalidateCache } from "@/lib/redis";

export const dynamic = "force-dynamic";

const createFolderSchema = z.object({
  name: z.string().trim().min(1, "Vui lòng nhập tên thư mục").max(120),
  description: z.string().trim().max(500).optional().default(""),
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
    const q = request.nextUrl.searchParams.get("q") || undefined;
    const folders = await listFolderSummaries(q);
    return NextResponse.json({ folders });
  } catch (err: unknown) {
    console.error("[GET /api/folders] Error:", err);
    return NextResponse.json(
      {
        error: "DB_UNAVAILABLE",
        message: "Không thể tải danh sách thư mục từ MongoDB.",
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
      { error: "INVALID_JSON", message: "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = createFolderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_FAILED",
        message: parsed.error.issues[0]?.message || "Tên thư mục chưa hợp lệ.",
      },
      { status: 400 }
    );
  }

  try {
    const folder = await ensureFolderByName(
      parsed.data.name,
      parsed.data.description
    );
    await invalidateCache({ folderSlugs: [folder.slug] });
    return NextResponse.json(
      {
        folder: {
          id: folder._id.toString(),
          name: folder.name,
          slug: folder.slug,
          description: folder.description ?? "",
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("[POST /api/folders] Error:", err);
    return NextResponse.json(
      { error: "PERSISTENCE_FAILED", message: "Không thể tạo thư mục." },
      { status: 500 }
    );
  }
}


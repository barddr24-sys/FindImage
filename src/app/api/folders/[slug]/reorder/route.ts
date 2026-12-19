import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyWriteAccess } from "@/lib/auth";
import { reorderFolderImages } from "@/lib/folders.service";

export const dynamic = "force-dynamic";

const reorderSchema = z.object({
  imageIds: z
    .array(z.string().trim().min(1))
    .min(1, "Danh sách thứ tự ảnh không được trống"),
});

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_FAILED",
        message: parsed.error.issues[0]?.message || "Danh sách thứ tự chưa hợp lệ.",
      },
      { status: 400 }
    );
  }

  const { slug } = await context.params;
  try {
    const ok = await reorderFolderImages(slug, parsed.data.imageIds);
    if (!ok) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Không tìm thấy thư mục." },
        { status: 404 }
      );
    }

    return NextResponse.json({ reordered: true });
  } catch (err: unknown) {
    console.error("[PATCH /api/folders/[slug]/reorder] Error:", err);
    return NextResponse.json(
      { error: "REORDER_FAILED", message: "Không thể lưu thứ tự ảnh." },
      { status: 500 }
    );
  }
}


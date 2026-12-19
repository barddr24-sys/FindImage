import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyWriteAccess } from "@/lib/auth";
import { reorderFolders } from "@/lib/folders.service";

export const dynamic = "force-dynamic";

const reorderFoldersSchema = z.object({
  folderIds: z
    .array(z.string().trim().min(1))
    .min(1, "Danh sách thứ tự thư mục không được trống"),
});

export async function PATCH(request: NextRequest) {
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
      { error: "INVALID_JSON", message: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = reorderFoldersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_FAILED",
        message:
          parsed.error.issues[0]?.message || "Danh sách thứ tự thư mục chưa hợp lệ.",
      },
      { status: 400 }
    );
  }

  try {
    await reorderFolders(parsed.data.folderIds);
    return NextResponse.json({ reordered: true });
  } catch (err: unknown) {
    console.error("[PATCH /api/folders/reorder] Error:", err);
    return NextResponse.json(
      { error: "REORDER_FAILED", message: "Không thể lưu thứ tự thư mục." },
      { status: 500 }
    );
  }
}


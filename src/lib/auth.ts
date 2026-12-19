import crypto from "crypto";
import type { NextRequest } from "next/server";

export function isPasscodeRequired(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE?.trim());
}

export function verifyWriteAccess(request: NextRequest): {
  ok: boolean;
  message?: string;
} {
  const expected = process.env.ADMIN_PASSCODE?.trim();
  if (!expected) {
    return { ok: true };
  }

  const provided = request.headers.get("x-admin-passcode")?.trim() || "";
  if (!provided) {
    return {
      ok: false,
      message: "Cần nhập mã bảo vệ quản trị (Admin Passcode) để thực hiện thao tác này.",
    };
  }

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return {
      ok: false,
      message: "Mã bảo vệ quản trị không chính xác.",
    };
  }

  return { ok: true };
}


import crypto from "crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE_NAME = "findimage_session";
const SHORT_SESSION_SECONDS = 60 * 60 * 24; // 1 day
const LONG_SESSION_SECONDS = 60 * 60 * 24 * 14; // 14 days

export interface AdminSession {
  username: string;
  role: "admin";
  iat: number;
  exp: number;
}

function getAuthConfig() {
  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD?.trim();
  const secret = process.env.AUTH_SECRET?.trim();

  return { username, password, secret };
}

export function isAuthConfigured(): boolean {
  const { username, password, secret } = getAuthConfig();
  return Boolean(username && password && secret);
}

export function isPasscodeRequired(): boolean {
  return false;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function verifyAdminCredentials(
  inputUsername: string,
  inputPassword: string
): { ok: boolean; username?: string; message?: string } {
  const { username, password, secret } = getAuthConfig();
  if (!username || !password || !secret) {
    return {
      ok: false,
      message:
        "Hệ thống chưa cấu hình ADMIN_USERNAME, ADMIN_PASSWORD và AUTH_SECRET trong biến môi trường.",
    };
  }

  const userMatch = safeEqual(inputUsername.trim(), username);
  const passMatch = safeEqual(inputPassword, password);

  if (!userMatch || !passMatch) {
    return {
      ok: false,
      message: "Tên đăng nhập hoặc mật khẩu không chính xác.",
    };
  }

  return { ok: true, username };
}

export function createSessionToken(
  username: string,
  rememberMe = true
): { token: string; maxAge: number } {
  const { secret } = getAuthConfig();
  if (!secret) {
    throw new Error("AUTH_SECRET chưa được cấu hình.");
  }

  const maxAge = rememberMe ? LONG_SESSION_SECONDS : SHORT_SESSION_SECONDS;
  const nowSec = Math.floor(Date.now() / 1000);

  const payload: AdminSession = {
    username,
    role: "admin",
    iat: nowSec,
    exp: nowSec + maxAge,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded, secret);

  return {
    token: `${encoded}.${sig}`,
    maxAge,
  };
}

export function verifySessionToken(
  token: string | undefined | null
): AdminSession | null {
  if (!token) return null;

  const { secret, username: configuredUsername } = getAuthConfig();
  if (!secret) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = signPayload(encoded, secret);
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<AdminSession>;

    if (
      parsed.role !== "admin" ||
      typeof parsed.username !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (configuredUsername && parsed.username !== configuredUsername) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }

    return parsed as AdminSession;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(rawToken);
}

export function getRequestSession(request: NextRequest): AdminSession | null {
  const rawToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(rawToken);
}

export function verifyWriteAccess(request: NextRequest): {
  ok: boolean;
  session?: AdminSession;
  message?: string;
} {
  if (!isAuthConfigured()) {
    return {
      ok: false,
      message:
        "Hệ thống chưa cấu hình biến môi trường đăng nhập quản trị (ADMIN_USERNAME, ADMIN_PASSWORD, AUTH_SECRET).",
    };
  }

  const session = getRequestSession(request);
  if (!session) {
    return {
      ok: false,
      message: "Vui lòng đăng nhập tài khoản quản trị để thực hiện thao tác này.",
    };
  }

  return { ok: true, session };
}

export function isHttpsRequest(request: NextRequest): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim() === "https";
  }
  return request.nextUrl.protocol === "https:";
}

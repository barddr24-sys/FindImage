import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  isHttpsRequest,
  SESSION_COOKIE_NAME,
  verifyAdminCredentials,
} from "@/lib/auth";
import { getRedisClient } from "@/lib/redis";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Vui lòng nhập tên đăng nhập").max(100),
  password: z.string().min(1, "Vui lòng nhập mật khẩu").max(200),
  rememberMe: z.boolean().optional().default(true),
});

const RATE_LIMIT_MAX_ATTEMPTS = 10;
const RATE_LIMIT_WINDOW_SECONDS = 15 * 60; // 15 minutes

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "local";
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Dữ liệu đăng nhập không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_FAILED",
        message: parsed.error.issues[0]?.message || "Vui lòng nhập đầy đủ thông tin.",
      },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  const rateKey = `findimage:auth:fail:${ip}`;
  const redis = getRedisClient();

  if (redis) {
    try {
      const failCount = await redis.get<number>(rateKey);
      if (typeof failCount === "number" && failCount >= RATE_LIMIT_MAX_ATTEMPTS) {
        return NextResponse.json(
          {
            error: "TOO_MANY_ATTEMPTS",
            message:
              "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.",
          },
          { status: 429 }
        );
      }
    } catch {
      // Non-blocking if Redis unavailable
    }
  }

  const check = verifyAdminCredentials(
    parsed.data.username,
    parsed.data.password
  );

  if (!check.ok || !check.username) {
    if (redis) {
      try {
        const nextCount = await redis.incr(rateKey);
        if (nextCount === 1) {
          await redis.expire(rateKey, RATE_LIMIT_WINDOW_SECONDS);
        }
      } catch {
        // Non-blocking
      }
    }

    return NextResponse.json(
      { error: "INVALID_CREDENTIALS", message: check.message },
      { status: 401 }
    );
  }

  // Clear failure counter on successful login
  if (redis) {
    try {
      await redis.del(rateKey);
    } catch {
      // Non-blocking
    }
  }

  const { token, maxAge } = createSessionToken(
    check.username,
    parsed.data.rememberMe
  );

  const response = NextResponse.json({
    ok: true,
    user: { username: check.username, role: "admin" },
  });

  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(request),
    path: "/",
    maxAge,
  });

  return response;
}


import { NextRequest, NextResponse } from "next/server";
import { getRequestSession, isAuthConfigured } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = getRequestSession(request);
  return NextResponse.json({
    configured: isAuthConfigured(),
    authenticated: Boolean(session),
    user: session ? { username: session.username, role: session.role } : null,
  });
}


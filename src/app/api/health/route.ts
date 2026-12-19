import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { pingCloudinary } from "@/lib/cloudinary";
import { pingRedis } from "@/lib/redis";
import { isPasscodeRequired } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = {
    ok: false,
    database: { ok: false, error: "" },
    cloudinary: { ok: false, error: "" },
    redis: {
      configured: false,
      ok: false,
      latencyMs: undefined as number | undefined,
      error: "",
    },
    passcodeRequired: isPasscodeRequired(),
    timestamp: new Date().toISOString(),
  };

  await Promise.all([
    connectToDatabase()
      .then(async () => {
        if (mongoose.connection.db) {
          await mongoose.connection.db.admin().ping();
        }
        result.database.ok = true;
      })
      .catch((err: unknown) => {
        result.database.error =
          err instanceof Error ? err.message : "Không thể kết nối MongoDB";
      }),
    pingCloudinary()
      .then((ok) => {
        result.cloudinary.ok = ok;
        if (!ok) {
          result.cloudinary.error = "Cloudinary không phản hồi trạng thái ok";
        }
      })
      .catch((err: unknown) => {
        result.cloudinary.error =
          err instanceof Error ? err.message : "Không thể kết nối Cloudinary";
      }),
    pingRedis().then((r) => {
      result.redis = {
        configured: r.configured,
        ok: r.ok,
        latencyMs: r.latencyMs,
        error: r.error || "",
      };
    }),
  ]);

  // Redis is an acceleration cache (optional); core app health depends on MongoDB + Cloudinary
  result.ok = result.database.ok && result.cloudinary.ok;

  return NextResponse.json(result, {
    status: result.ok ? 200 : 503,
  });
}

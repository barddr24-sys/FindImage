import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Đăng nhập quản trị",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getServerSession();
  const params = await searchParams;
  const nextPath = params.next || "/";

  if (session) {
    redirect(nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/");
  }

  return <LoginForm nextPath={nextPath} />;
}


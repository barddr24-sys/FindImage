import Link from "next/link";
import { ArrowLeft, ImageOff } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#090b10] px-6 text-center text-slate-100">
      <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white/5 text-slate-400">
        <ImageOff className="h-8 w-8" />
      </div>
      <h1 className="mt-5 text-2xl font-bold text-white">
        Không tìm thấy bức ảnh này
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        Liên kết có thể đã hết hạn hoặc ảnh đã bị chủ sở hữu xóa khỏi thư viện.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
      >
        <ArrowLeft className="h-4 w-4" />
        Quay về thư viện FindImage
      </Link>
    </main>
  );
}


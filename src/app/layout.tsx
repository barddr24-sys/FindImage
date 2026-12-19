import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { getSiteUrl } from "@/lib/site";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "FindImage — Kho Lưu Trữ & Chia Sẻ Ảnh Chất Lượng Gốc",
    template: "%s | FindImage",
  },
  description:
    "Lưu trữ ảnh chất lượng gốc trên Cloudinary & MongoDB, tạo link chia sẻ đẹp cho Facebook, Zalo, Telegram, X và tải ảnh gốc về máy chỉ với 1 chạm.",
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: "FindImage",
    title: "FindImage — Kho Lưu Trữ & Chia Sẻ Ảnh Chất Lượng Gốc",
    description:
      "Lưu trữ ảnh chất lượng gốc, chia sẻ nhanh qua mạng xã hội và tải về máy giữ nguyên độ phân giải.",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export const viewport: Viewport = {
  themeColor: "#090b10",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="font-sans antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
      </body>
    </html>
  );
}

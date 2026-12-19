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
    default: "FindImage — Kho Thư Mục Ảnh Gốc & Chia Sẻ Zalo",
    template: "%s | FindImage",
  },
  description:
    "Lưu trữ ảnh chất lượng gốc theo thư mục, sắp xếp sẵn thứ tự để chia sẻ đẹp qua Zalo, Facebook, Telegram và tải ảnh gốc về máy chỉ với 1 chạm.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "FindImage",
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: "FindImage",
    title: "FindImage — Kho Thư Mục Ảnh Gốc & Chia Sẻ Zalo",
    description:
      "Lưu trữ ảnh chất lượng gốc theo thư mục, chia sẻ nhanh qua Zalo & tải về máy giữ nguyên độ phân giải.",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0d13",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <head>
        <link
          rel="preconnect"
          href="https://res.cloudinary.com"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
      </head>
      <body className="font-sans antialiased selection:bg-amber-400/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FindImage — Kho Ảnh Gốc & Chia Sẻ Zalo",
    short_name: "FindImage",
    description:
      "Lưu trữ ảnh chất lượng gốc theo thư mục, sắp xếp sẵn thứ tự để chia sẻ qua Zalo, Facebook và tải về máy.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b0d13",
    theme_color: "#0b0d13",
    lang: "vi",
  };
}


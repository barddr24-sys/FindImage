import { queryGallery } from "@/lib/images.service";
import { GalleryClient } from "@/components/GalleryClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  try {
    const initialData = await queryGallery({ page: 1, limit: 24, sort: "order" });
    return <GalleryClient initialData={initialData} />;
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Không thể kết nối MongoDB để tải dữ liệu ảnh.";
    return <GalleryClient initialData={null} initialError={message} />;
  }
}


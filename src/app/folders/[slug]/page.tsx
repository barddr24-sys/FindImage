import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { getServerSession } from "@/lib/auth";
import {
  getCachedFolderDetail,
  incrementFolderViewCount,
} from "@/lib/folders.service";
import { buildOgImageUrl, formatBytes } from "@/lib/imageUrls";
import { getSiteUrl } from "@/lib/site";
import { FolderDetailClient } from "@/components/FolderDetailClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getCachedFolderDetail(slug).catch(() => null);

  if (!detail) {
    return {
      title: "Không tìm thấy thư mục",
    };
  }

  const { folder, images } = detail;
  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}/folders/${folder.slug}`;
  const firstImage = images[0];
  const ogImage = firstImage ? buildOgImageUrl(firstImage.secureUrl) : undefined;

  const description =
    folder.description ||
    `Thư mục "${folder.name}" gồm ${folder.imageCount} ảnh gốc (${formatBytes(folder.totalBytes)}) đã được sắp xếp sẵn thứ tự — xem và tải ảnh gốc trên FindImage.`;

  return {
    title: `${folder.name} (${folder.imageCount} ảnh)`,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      url: canonicalUrl,
      siteName: "FindImage",
      title: `${folder.name} (${folder.imageCount} ảnh)`,
      description,
      images: ogImage
        ? [
            {
              url: ogImage,
              width: 1200,
              height: 630,
              alt: folder.name,
            },
            {
              url: firstImage.secureUrl,
              width: firstImage.width,
              height: firstImage.height,
              alt: firstImage.title,
            },
          ]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: `${folder.name} (${folder.imageCount} ảnh)`,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

export default async function FolderPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [detail, session] = await Promise.all([
    getCachedFolderDetail(slug),
    getServerSession(),
  ]);

  if (!detail) {
    notFound();
  }

  // Non-blocking view increment AFTER HTML streams to user (0ms added latency)
  after(() => {
    void incrementFolderViewCount(detail.folder.id).catch(() => {});
  });

  return (
    <FolderDetailClient
      initialDetail={detail}
      isAdmin={Boolean(session)}
    />
  );
}


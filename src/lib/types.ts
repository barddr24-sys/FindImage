import type { ImageAssetDoc } from "@/models/ImageAsset";

export interface ImageDTO {
  id: string;
  publicId: string;
  title: string;
  description: string;
  album: string;
  folderId: string | null;
  sortOrder: number;
  tags: string[];
  originalFilename: string;
  secureUrl: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
  viewCount: number;
  downloadCount: number;
  shareCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FolderSummaryDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  imageCount: number;
  totalBytes: number;
  totalDownloads: number;
  viewCount: number;
  shareCount: number;
  previewImages: Array<{
    id: string;
    title: string;
    secureUrl: string;
    width: number;
    height: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface FolderDetailDTO {
  folder: FolderSummaryDTO;
  images: ImageDTO[];
  passcodeRequired: boolean;
}

export interface GalleryStatsDTO {
  totalImages: number;
  totalFolders: number;
  totalBytes: number;
  totalDownloads: number;
  totalViews: number;
}

export interface GalleryResponseDTO {
  items: ImageDTO[];
  folders: FolderSummaryDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  albums: Array<{ name: string; count: number }>;
  topTags: Array<{ name: string; count: number }>;
  stats: GalleryStatsDTO;
  passcodeRequired: boolean;
}

export function serializeImage(doc: ImageAssetDoc): ImageDTO {
  return {
    id: doc._id.toString(),
    publicId: doc.publicId,
    title: doc.title,
    description: doc.description ?? "",
    album: doc.album || "Chung",
    folderId: doc.folderId ? doc.folderId.toString() : null,
    sortOrder: typeof doc.sortOrder === "number" ? doc.sortOrder : 0,
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    originalFilename: doc.originalFilename,
    secureUrl: doc.secureUrl,
    format: doc.format,
    width: doc.width,
    height: doc.height,
    bytes: doc.bytes,
    viewCount: doc.viewCount ?? 0,
    downloadCount: doc.downloadCount ?? 0,
    shareCount: doc.shareCount ?? 0,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt),
  };
}

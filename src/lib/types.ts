import type { ImageAssetDoc } from "@/models/ImageAsset";
import {
  classifyFileMeta,
  type CloudinaryResourceType,
  type FileCategory,
} from "@/lib/fileTypes";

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
  resourceType: CloudinaryResourceType;
  fileCategory: FileCategory;
  mimeType: string;
  duration: number;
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
    fileCategory?: FileCategory;
    resourceType?: CloudinaryResourceType;
    format?: string;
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
  const inferred = classifyFileMeta(
    doc.originalFilename || `${doc.title}.${doc.format || ""}`,
    doc.mimeType || ""
  );

  const resourceType: CloudinaryResourceType =
    doc.resourceType === "video" || doc.resourceType === "raw"
      ? doc.resourceType
      : doc.resourceType === "image"
      ? "image"
      : inferred.resourceType;

  const fileCategory: FileCategory =
    doc.fileCategory &&
    ["image", "video", "audio", "pdf", "document", "archive", "other"].includes(
      doc.fileCategory
    )
      ? (doc.fileCategory as FileCategory)
      : inferred.fileCategory;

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
    format: doc.format || inferred.format,
    width: typeof doc.width === "number" ? doc.width : 0,
    height: typeof doc.height === "number" ? doc.height : 0,
    bytes: doc.bytes,
    resourceType,
    fileCategory,
    mimeType: doc.mimeType ?? "",
    duration: typeof doc.duration === "number" ? doc.duration : 0,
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

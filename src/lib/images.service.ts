import { cache } from "react";
import mongoose, { type FilterQuery, type SortOrder } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import { isPasscodeRequired } from "@/lib/auth";
import { listFolderSummaries } from "@/lib/folders.service";
import { CACHE_KEYS, cacheGet, cacheSet } from "@/lib/redis";
import {
  serializeImage,
  type GalleryResponseDTO,
  type ImageDTO,
} from "@/lib/types";

import type { FileCategory } from "@/lib/fileTypes";

export interface QueryImagesParams {
  q?: string;
  album?: string;
  tag?: string;
  category?: FileCategory | "all";
  sort?: "order" | "newest" | "downloads" | "views";
  page?: number;
  limit?: number;
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function normalizeTags(raw: string[] | string | undefined): string[] {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : raw.split(",");
  const unique = new Set<string>();
  for (const item of arr) {
    const cleaned = item.trim().toLowerCase().replace(/^#+/, "");
    if (cleaned && cleaned.length <= 40) {
      unique.add(cleaned);
    }
    if (unique.size >= 15) break;
  }
  return Array.from(unique);
}

export async function queryGallery(
  params: QueryImagesParams = {}
): Promise<GalleryResponseDTO> {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(48, Math.max(1, Number(params.limit) || 24));
  const trimmedQ = params.q?.trim();
  const trimmedAlbum = params.album?.trim();
  const trimmedTag = params.tag?.trim().toLowerCase();
  const trimmedCategory = params.category?.trim().toLowerCase();
  const sortKey = params.sort || "newest";

  const isDefaultHomeQuery =
    !trimmedQ &&
    (!trimmedAlbum || trimmedAlbum === "all") &&
    !trimmedTag &&
    (!trimmedCategory || trimmedCategory === "all") &&
    sortKey === "order" &&
    page === 1 &&
    limit === 24;

  if (isDefaultHomeQuery) {
    const cached = await cacheGet<GalleryResponseDTO>(CACHE_KEYS.homeDefault);
    if (cached) return cached;
  }

  await connectToDatabase();

  const skip = (page - 1) * limit;

  const filter: FilterQuery<ImageAssetDoc> = {};

  if (trimmedQ) {
    const regex = new RegExp(escapeRegex(trimmedQ), "i");
    filter.$or = [
      { title: regex },
      { description: regex },
      { album: regex },
      { tags: regex },
      { originalFilename: regex },
    ];
  }

  if (trimmedAlbum && trimmedAlbum !== "all") {
    filter.album = trimmedAlbum;
  }

  if (trimmedTag) {
    filter.tags = trimmedTag;
  }

  if (trimmedCategory && trimmedCategory !== "all") {
    if (trimmedCategory === "image") {
      // Include legacy docs that predate fileCategory field
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { fileCategory: "image" },
            { fileCategory: { $exists: false } },
          ],
        },
      ];
    } else {
      filter.fileCategory = trimmedCategory;
    }
  }

  const sortMap: Record<string, Record<string, SortOrder>> = {
    order: { sortOrder: 1, createdAt: 1 },
    newest: { createdAt: -1 },
    downloads: { downloadCount: -1, createdAt: -1 },
    views: { viewCount: -1, createdAt: -1 },
  };
  const sortOption = sortMap[sortKey] || sortMap.newest;

  const [docs, total, albumAgg, tagAgg, statsAgg, folders] = await Promise.all([
    ImageAssetModel.find(filter)
      .sort(sortOption)
      .skip(skip)
      .limit(limit)
      .lean<ImageAssetDoc[]>(),
    ImageAssetModel.countDocuments(filter),
    ImageAssetModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$album", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 30 },
    ]),
    ImageAssetModel.aggregate<{ _id: string; count: number }>([
      { $unwind: "$tags" },
      { $group: { _id: "$tags", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 20 },
    ]),
    ImageAssetModel.aggregate<{
      _id: null;
      totalImages: number;
      totalBytes: number;
      totalDownloads: number;
      totalViews: number;
    }>([
      {
        $group: {
          _id: null,
          totalImages: { $sum: 1 },
          totalBytes: { $sum: "$bytes" },
          totalDownloads: { $sum: "$downloadCount" },
          totalViews: { $sum: "$viewCount" },
        },
      },
    ]),
    listFolderSummaries(trimmedQ),
  ]);

  const statsRow = statsAgg[0];

  const response: GalleryResponseDTO = {
    items: docs.map(serializeImage),
    folders,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    albums: albumAgg
      .filter((a) => Boolean(a._id))
      .map((a) => ({ name: a._id, count: a.count })),
    topTags: tagAgg
      .filter((t) => Boolean(t._id))
      .map((t) => ({ name: t._id, count: t.count })),
    stats: {
      totalImages: statsRow?.totalImages ?? 0,
      totalFolders: folders.length,
      totalBytes: statsRow?.totalBytes ?? 0,
      totalDownloads: statsRow?.totalDownloads ?? 0,
      totalViews: statsRow?.totalViews ?? 0,
    },
    passcodeRequired: isPasscodeRequired(),
  };

  if (isDefaultHomeQuery) {
    void cacheSet(CACHE_KEYS.homeDefault, response);
  }

  return response;
}

export async function getImageById(
  id: string,
  options?: { incrementView?: boolean }
): Promise<ImageDTO | null> {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return null;
  }

  if (!options?.incrementView) {
    const cached = await cacheGet<ImageDTO>(CACHE_KEYS.image(id));
    if (cached) return cached;
  }

  await connectToDatabase();

  const doc = options?.incrementView
    ? await ImageAssetModel.findByIdAndUpdate(
        id,
        { $inc: { viewCount: 1 } },
        { new: true }
      ).lean<ImageAssetDoc | null>()
    : await ImageAssetModel.findById(id).lean<ImageAssetDoc | null>();

  if (!doc) return null;
  const serialized = serializeImage(doc);
  void cacheSet(CACHE_KEYS.image(id), serialized);
  return serialized;
}

// Per-request deduplication between generateMetadata & Page component
export const getCachedImageById = cache(async (id: string) => {
  return getImageById(id, { incrementView: false });
});

export async function incrementImageViewCount(id: string): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(id)) return;
  await connectToDatabase();
  await ImageAssetModel.updateOne(
    { _id: new mongoose.Types.ObjectId(id) },
    { $inc: { viewCount: 1 } }
  );
}

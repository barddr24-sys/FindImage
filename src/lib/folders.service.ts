import { cache } from "react";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { FolderModel, type FolderDoc } from "@/models/Folder";
import { ImageAssetModel, type ImageAssetDoc } from "@/models/ImageAsset";
import { isPasscodeRequired } from "@/lib/auth";
import {
  CACHE_KEYS,
  cacheGet,
  cacheSet,
  invalidateCache,
} from "@/lib/redis";
import {
  serializeImage,
  type FolderDetailDTO,
  type FolderSummaryDTO,
} from "@/lib/types";

// Run legacy orphan backfill at most once per server runtime instead of on every page load
let orphanBackfillCompleted = false;

export function slugifyVietnamese(input: string): string {
  const normalized = input
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return normalized || "thu-muc";
}

async function generateUniqueSlug(
  baseName: string,
  excludeId?: mongoose.Types.ObjectId
): Promise<string> {
  const base = slugifyVietnamese(baseName);
  let candidate = base;
  let suffix = 2;

  while (true) {
    const existing = await FolderModel.findOne({ slug: candidate })
      .select("_id")
      .lean<{ _id: mongoose.Types.ObjectId } | null>();

    if (!existing || (excludeId && existing._id.equals(excludeId))) {
      return candidate;
    }
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

export async function ensureFolderByName(
  name: string,
  description?: string
): Promise<FolderDoc> {
  await connectToDatabase();
  const cleanName = name.trim() || "Chung";

  // Match existing folder by exact name (case-insensitive)
  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const existing = await FolderModel.findOne({
    name: { $regex: new RegExp(`^${escaped}$`, "i") },
  }).lean<FolderDoc | null>();

  if (existing) {
    return existing;
  }

  const lastFolder = await FolderModel.findOne({})
    .sort({ sortOrder: -1 })
    .select("sortOrder")
    .lean<{ sortOrder?: number } | null>();
  const nextSortOrder =
    typeof lastFolder?.sortOrder === "number" ? lastFolder.sortOrder + 1 : 0;

  const slug = await generateUniqueSlug(cleanName);
  const created = await FolderModel.create({
    name: cleanName,
    slug,
    description: description?.trim() || "",
    sortOrder: nextSortOrder,
  });

  return created.toObject() as FolderDoc;
}

export async function listFolderSummaries(search?: string): Promise<FolderSummaryDTO[]> {
  const trimmedSearch = search?.trim();
  if (!trimmedSearch) {
    const cached = await cacheGet<FolderSummaryDTO[]>(CACHE_KEYS.foldersAll);
    if (cached) return cached;
  }

  await connectToDatabase();

  // One-time backfill for legacy docs missing folderId (eliminates 2 full scans per page load)
  if (!orphanBackfillCompleted) {
    const [orphanAlbums, nullFolderAlbums] = await Promise.all([
      ImageAssetModel.distinct("album", { folderId: { $exists: false } }),
      ImageAssetModel.distinct("album", { folderId: null }),
    ]);
    const missingAlbums = Array.from(
      new Set(
        [...orphanAlbums, ...nullFolderAlbums].filter(
          (v): v is string => typeof v === "string" && v.trim().length > 0
        )
      )
    );

    if (missingAlbums.length > 0) {
      await Promise.all(
        missingAlbums.map(async (albumName) => {
          const folder = await ensureFolderByName(albumName);
          await ImageAssetModel.updateMany(
            {
              album: albumName,
              $or: [{ folderId: { $exists: false } }, { folderId: null }],
            },
            { $set: { folderId: folder._id, album: folder.name } }
          );
        })
      );
    }
    orphanBackfillCompleted = true;
  }

  const folderFilter: Record<string, unknown> = {};
  const q = search?.trim();
  if (q) {
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    folderFilter.$or = [{ name: regex }, { description: regex }];
  }

  const folders = await FolderModel.find(folderFilter)
    .sort({ sortOrder: 1, updatedAt: -1 })
    .lean<FolderDoc[]>();

  if (folders.length === 0) return [];

  const folderIds = folders.map((f) => f._id);

  // Aggregate real stats and top 3 ordered preview images per folder
  const imageGroups = await ImageAssetModel.aggregate<{
    _id: mongoose.Types.ObjectId;
    imageCount: number;
    totalBytes: number;
    totalDownloads: number;
    previews: Array<{
      _id: mongoose.Types.ObjectId;
      title: string;
      secureUrl: string;
      width: number;
      height: number;
      fileCategory?: string;
      resourceType?: string;
      format?: string;
    }>;
  }>([
    { $match: { folderId: { $in: folderIds } } },
    { $sort: { sortOrder: 1, createdAt: 1 } },
    {
      $group: {
        _id: "$folderId",
        imageCount: { $sum: 1 },
        totalBytes: { $sum: "$bytes" },
        totalDownloads: { $sum: "$downloadCount" },
        previews: {
          $push: {
            _id: "$_id",
            title: "$title",
            secureUrl: "$secureUrl",
            width: "$width",
            height: "$height",
            fileCategory: "$fileCategory",
            resourceType: "$resourceType",
            format: "$format",
          },
        },
      },
    },
    {
      $project: {
        imageCount: 1,
        totalBytes: 1,
        totalDownloads: 1,
        previews: { $slice: ["$previews", 3] },
      },
    },
  ]);

  const groupMap = new Map(imageGroups.map((g) => [g._id.toString(), g]));

  const summaries = folders.map((folder) => {
    const group = groupMap.get(folder._id.toString());
    return {
      id: folder._id.toString(),
      name: folder.name,
      slug: folder.slug,
      description: folder.description ?? "",
      sortOrder: typeof folder.sortOrder === "number" ? folder.sortOrder : 0,
      imageCount: group?.imageCount ?? 0,
      totalBytes: group?.totalBytes ?? 0,
      totalDownloads: group?.totalDownloads ?? 0,
      viewCount: folder.viewCount ?? 0,
      shareCount: folder.shareCount ?? 0,
      previewImages: (group?.previews ?? []).map((p) => ({
        id: p._id.toString(),
        title: p.title,
        secureUrl: p.secureUrl,
        width: p.width ?? 0,
        height: p.height ?? 0,
        fileCategory: (p.fileCategory || "image") as
          | "image"
          | "video"
          | "audio"
          | "pdf"
          | "document"
          | "archive"
          | "other",
        resourceType: (p.resourceType || "image") as "image" | "video" | "raw",
        format: p.format || "",
      })),
      createdAt:
        folder.createdAt instanceof Date
          ? folder.createdAt.toISOString()
          : String(folder.createdAt),
      updatedAt:
        folder.updatedAt instanceof Date
          ? folder.updatedAt.toISOString()
          : String(folder.updatedAt),
    };
  });

  if (!trimmedSearch) {
    void cacheSet(CACHE_KEYS.foldersAll, summaries);
  }

  return summaries;
}

export async function getFolderBySlugOrId(
  slugOrId: string,
  options?: { incrementView?: boolean }
): Promise<FolderDetailDTO | null> {
  const decoded = decodeURIComponent(slugOrId).trim();
  const isObjectId = mongoose.Types.ObjectId.isValid(decoded);

  if (!options?.incrementView && !isObjectId) {
    const cached = await cacheGet<FolderDetailDTO>(CACHE_KEYS.folder(decoded));
    if (cached) return cached;
  }

  await connectToDatabase();

  const query = isObjectId
    ? { $or: [{ slug: decoded.toLowerCase() }, { _id: decoded }] }
    : { slug: decoded.toLowerCase() };

  const folder = options?.incrementView
    ? await FolderModel.findOneAndUpdate(
        query,
        { $inc: { viewCount: 1 } },
        { new: true }
      ).lean<FolderDoc | null>()
    : await FolderModel.findOne(query).lean<FolderDoc | null>();

  if (!folder) return null;

  // Always return images in strict authoritative sortOrder ascending (exact upload/arranged order!)
  const imageDocs = await ImageAssetModel.find({ folderId: folder._id })
    .sort({ sortOrder: 1, createdAt: 1 })
    .lean<ImageAssetDoc[]>();

  const images = imageDocs.map(serializeImage);
  const totalBytes = images.reduce((acc, img) => acc + img.bytes, 0);
  const totalDownloads = images.reduce((acc, img) => acc + img.downloadCount, 0);

  const detail: FolderDetailDTO = {
    folder: {
      id: folder._id.toString(),
      name: folder.name,
      slug: folder.slug,
      description: folder.description ?? "",
      sortOrder: typeof folder.sortOrder === "number" ? folder.sortOrder : 0,
      imageCount: images.length,
      totalBytes,
      totalDownloads,
      viewCount: folder.viewCount ?? 0,
      shareCount: folder.shareCount ?? 0,
      previewImages: images.slice(0, 3).map((img) => ({
        id: img.id,
        title: img.title,
        secureUrl: img.secureUrl,
        width: img.width,
        height: img.height,
        fileCategory: img.fileCategory,
        resourceType: img.resourceType,
        format: img.format,
      })),
      createdAt:
        folder.createdAt instanceof Date
          ? folder.createdAt.toISOString()
          : String(folder.createdAt),
      updatedAt:
        folder.updatedAt instanceof Date
          ? folder.updatedAt.toISOString()
          : String(folder.updatedAt),
    },
    images,
    passcodeRequired: isPasscodeRequired(),
  };

  void cacheSet(CACHE_KEYS.folder(folder.slug), detail);
  return detail;
}

// Per-request React.cache() deduplication so generateMetadata + Page share 1 DB read instead of 2
export const getCachedFolderDetail = cache(async (slugOrId: string) => {
  return getFolderBySlugOrId(slugOrId, { incrementView: false });
});

export async function incrementFolderViewCount(folderId: string): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(folderId)) return;
  await connectToDatabase();
  await FolderModel.updateOne(
    { _id: new mongoose.Types.ObjectId(folderId) },
    { $inc: { viewCount: 1 } }
  );
}

export async function updateFolderMetadata(
  slugOrId: string,
  updates: { name?: string; description?: string }
): Promise<FolderDoc | null> {
  await connectToDatabase();
  const decoded = decodeURIComponent(slugOrId).trim();
  const isObjectId = mongoose.Types.ObjectId.isValid(decoded);
  const query = isObjectId
    ? { $or: [{ slug: decoded.toLowerCase() }, { _id: decoded }] }
    : { slug: decoded.toLowerCase() };

  const existing = await FolderModel.findOne(query);
  if (!existing) return null;

  const previousSlug = existing.slug;

  if (updates.name !== undefined && updates.name.trim()) {
    const newName = updates.name.trim();
    if (newName !== existing.name) {
      existing.name = newName;
      existing.slug = await generateUniqueSlug(newName, existing._id);
      await ImageAssetModel.updateMany(
        { folderId: existing._id },
        { $set: { album: newName } }
      );
    }
  }

  if (updates.description !== undefined) {
    existing.description = updates.description.trim();
  }

  await existing.save();
  await invalidateCache({ folderSlugs: [previousSlug, existing.slug] });
  return existing.toObject() as FolderDoc;
}

export async function reorderFolderImages(
  slugOrId: string,
  orderedImageIds: string[]
): Promise<boolean> {
  await connectToDatabase();
  const decoded = decodeURIComponent(slugOrId).trim();
  const isObjectId = mongoose.Types.ObjectId.isValid(decoded);
  const query = isObjectId
    ? { $or: [{ slug: decoded.toLowerCase() }, { _id: decoded }] }
    : { slug: decoded.toLowerCase() };

  const folder = await FolderModel.findOne(query).lean<FolderDoc | null>();
  if (!folder) return false;

  const validIds = orderedImageIds.filter((id) =>
    mongoose.Types.ObjectId.isValid(id)
  );
  if (validIds.length === 0) return true;

  const ops = validIds.map((id, index) => ({
    updateOne: {
      filter: {
        _id: new mongoose.Types.ObjectId(id),
        folderId: folder._id,
      },
      update: { $set: { sortOrder: index } },
    },
  }));

  await ImageAssetModel.bulkWrite(ops);
  await FolderModel.updateOne({ _id: folder._id }, { $set: { updatedAt: new Date() } });
  await invalidateCache({ folderSlugs: [folder.slug] });
  return true;
}

export async function reorderFolders(
  orderedFolderIds: string[]
): Promise<boolean> {
  await connectToDatabase();

  const validIds = orderedFolderIds.filter((id) =>
    mongoose.Types.ObjectId.isValid(id)
  );
  if (validIds.length === 0) return true;

  const ops = validIds.map((id, index) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(id) },
      update: { $set: { sortOrder: index } },
    },
  }));

  await FolderModel.bulkWrite(ops);
  await invalidateCache();
  return true;
}

export async function getNextSortOrderForFolder(
  folderId: mongoose.Types.ObjectId
): Promise<number> {
  const last = await ImageAssetModel.findOne({ folderId })
    .sort({ sortOrder: -1 })
    .select("sortOrder")
    .lean<{ sortOrder?: number } | null>();

  return typeof last?.sortOrder === "number" ? last.sortOrder + 1 : 0;
}

import { v2 as cloudinary } from "cloudinary";
import {
  MAX_BYTES_BY_RESOURCE,
  type CloudinaryResourceType,
} from "@/lib/fileTypes";

export interface CloudinaryParsedConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

let cachedConfig: CloudinaryParsedConfig | null = null;

export function getCloudinaryConfig(): CloudinaryParsedConfig {
  if (cachedConfig) return cachedConfig;

  const rawUrl = process.env.CLOUDINARY_URL;
  if (!rawUrl) {
    throw new Error(
      "CLOUDINARY_URL chưa được cấu hình trong biến môi trường (.env.local hoặc Vercel Environment Variables)."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(
      "CLOUDINARY_URL không đúng định dạng cloudinary://api_key:api_secret@cloud_name"
    );
  }

  const cloudName = parsed.hostname;
  const apiKey = decodeURIComponent(parsed.username);
  const apiSecret = decodeURIComponent(parsed.password);

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("CLOUDINARY_URL thiếu cloud_name, api_key hoặc api_secret.");
  }

  const folder =
    (process.env.CLOUDINARY_FOLDER || "findimage").trim() || "findimage";

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  cachedConfig = { cloudName, apiKey, apiSecret, folder };
  return cachedConfig;
}

export function getCloudinaryClient() {
  getCloudinaryConfig();
  return cloudinary;
}

export function createSignedUploadParams(options?: {
  customFolder?: string;
  resourceType?: CloudinaryResourceType;
}) {
  const {
    cloudName,
    apiKey,
    apiSecret,
    folder: defaultFolder,
  } = getCloudinaryConfig();
  const timestamp = Math.round(Date.now() / 1000);
  const folder = options?.customFolder?.trim() || defaultFolder;
  const resourceType: CloudinaryResourceType =
    options?.resourceType === "video" || options?.resourceType === "raw"
      ? options.resourceType
      : "image";

  // Keep original file untouched (no incoming compression/transformation)
  const paramsToSign: Record<string, string | number> = {
    folder,
    timestamp,
    unique_filename: "true",
    use_filename: "true",
  };

  const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);

  return {
    cloudName,
    apiKey,
    folder,
    timestamp,
    signature,
    resourceType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
    maxFileBytes: MAX_BYTES_BY_RESOURCE[resourceType],
  };
}

export interface VerifiedCloudinaryAsset {
  publicId: string;
  assetId?: string;
  secureUrl: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
  duration: number;
  resourceType: CloudinaryResourceType;
}

export async function verifyCloudinaryAsset(
  publicId: string,
  resourceType: CloudinaryResourceType = "image"
): Promise<VerifiedCloudinaryAsset> {
  const client = getCloudinaryClient();
  const { folder } = getCloudinaryConfig();

  if (folder && !publicId.startsWith(`${folder}/`)) {
    throw new Error(
      "Tệp tải lên không thuộc thư mục lưu trữ hợp lệ của ứng dụng."
    );
  }

  const resource = await client.api.resource(publicId, {
    resource_type: resourceType,
  });

  if (!resource || !resource.secure_url || !resource.public_id) {
    throw new Error("Không tìm thấy tệp hợp lệ trên Cloudinary.");
  }

  const inferredExt =
    String(resource.public_id).split(".").pop()?.toLowerCase() || "";
  const format = String(resource.format || inferredExt || "bin").toLowerCase();

  return {
    publicId: String(resource.public_id),
    assetId: resource.asset_id ? String(resource.asset_id) : undefined,
    secureUrl: String(resource.secure_url),
    format,
    width: Number(resource.width || 0),
    height: Number(resource.height || 0),
    bytes: Number(resource.bytes || 1),
    duration: Number(resource.duration || 0),
    resourceType,
  };
}

export async function deleteCloudinaryAsset(
  publicId: string,
  resourceType: CloudinaryResourceType = "image"
): Promise<void> {
  const client = getCloudinaryClient();
  await client.uploader.destroy(publicId, {
    resource_type: resourceType,
    invalidate: true,
  });
}

export function getAuthenticatedAssetUrl(
  publicId: string,
  resourceType: CloudinaryResourceType = "raw",
  options?: {
    attachment?: boolean;
    expiresInSeconds?: number;
  }
): string {
  const client = getCloudinaryClient();
  const expiresAt =
    Math.floor(Date.now() / 1000) + (options?.expiresInSeconds ?? 300);

  return client.utils.private_download_url(publicId, "", {
    resource_type: resourceType,
    type: "upload",
    attachment: Boolean(options?.attachment),
    expires_at: expiresAt,
  });
}

export async function pingCloudinary(): Promise<boolean> {
  const client = getCloudinaryClient();
  const res = await client.api.ping();
  return res?.status === "ok";
}

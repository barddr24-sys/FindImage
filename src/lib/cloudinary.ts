import { v2 as cloudinary } from "cloudinary";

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
    throw new Error("CLOUDINARY_URL không đúng định dạng cloudinary://api_key:api_secret@cloud_name");
  }

  const cloudName = parsed.hostname;
  const apiKey = decodeURIComponent(parsed.username);
  const apiSecret = decodeURIComponent(parsed.password);

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("CLOUDINARY_URL thiếu cloud_name, api_key hoặc api_secret.");
  }

  const folder = (process.env.CLOUDINARY_FOLDER || "findimage").trim() || "findimage";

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

export function createSignedUploadParams(customFolder?: string) {
  const { cloudName, apiKey, apiSecret, folder: defaultFolder } = getCloudinaryConfig();
  const timestamp = Math.round(Date.now() / 1000);
  const folder = customFolder?.trim() || defaultFolder;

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
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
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
  resourceType: string;
}

export async function verifyCloudinaryAsset(
  publicId: string
): Promise<VerifiedCloudinaryAsset> {
  const client = getCloudinaryClient();
  const { folder } = getCloudinaryConfig();

  // Ensure asset lives inside our configured folder prefix when folder is set
  if (folder && !publicId.startsWith(`${folder}/`)) {
    throw new Error("Ảnh tải lên không thuộc thư mục lưu trữ hợp lệ của ứng dụng.");
  }

  const resource = await client.api.resource(publicId, {
    resource_type: "image",
  });

  if (!resource || !resource.secure_url || !resource.public_id) {
    throw new Error("Không tìm thấy ảnh hợp lệ trên Cloudinary.");
  }

  return {
    publicId: String(resource.public_id),
    assetId: resource.asset_id ? String(resource.asset_id) : undefined,
    secureUrl: String(resource.secure_url),
    format: String(resource.format || "jpg").toLowerCase(),
    width: Number(resource.width || 1),
    height: Number(resource.height || 1),
    bytes: Number(resource.bytes || 1),
    resourceType: String(resource.resource_type || "image"),
  };
}

export async function deleteCloudinaryAsset(publicId: string): Promise<void> {
  const client = getCloudinaryClient();
  await client.uploader.destroy(publicId, {
    resource_type: "image",
    invalidate: true,
  });
}

export async function pingCloudinary(): Promise<boolean> {
  const client = getCloudinaryClient();
  const res = await client.api.ping();
  return res?.status === "ok";
}


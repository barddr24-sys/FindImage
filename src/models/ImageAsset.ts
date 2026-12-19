import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const ImageAssetSchema = new Schema(
  {
    publicId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    assetId: {
      type: String,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
    album: {
      type: String,
      default: "Chung",
      trim: true,
      maxlength: 80,
      index: true,
    },
    folderId: {
      type: Schema.Types.ObjectId,
      ref: "Folder",
      index: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
      index: true,
    },
    tags: {
      type: [String],
      default: [],
      index: true,
    },
    originalFilename: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    secureUrl: {
      type: String,
      required: true,
      trim: true,
    },
    format: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    width: {
      type: Number,
      default: 0,
      min: 0,
    },
    height: {
      type: Number,
      default: 0,
      min: 0,
    },
    bytes: {
      type: Number,
      required: true,
      min: 1,
    },
    resourceType: {
      type: String,
      default: "image",
      enum: ["image", "video", "raw"],
      trim: true,
      index: true,
    },
    fileCategory: {
      type: String,
      default: "image",
      enum: ["image", "video", "audio", "pdf", "document", "archive", "other"],
      trim: true,
      index: true,
    },
    mimeType: {
      type: String,
      default: "",
      trim: true,
    },
    duration: {
      type: Number,
      default: 0,
      min: 0,
    },
    viewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    downloadCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    shareCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

ImageAssetSchema.index({ createdAt: -1 });
ImageAssetSchema.index({ folderId: 1, sortOrder: 1, createdAt: 1 });
ImageAssetSchema.index({ album: 1, sortOrder: 1, createdAt: 1 });
ImageAssetSchema.index({ downloadCount: -1, createdAt: -1 });
ImageAssetSchema.index({ viewCount: -1, createdAt: -1 });

export type ImageAssetDoc = InferSchemaType<typeof ImageAssetSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ImageAssetModel: Model<ImageAssetDoc> =
  (mongoose.models.ImageAsset as Model<ImageAssetDoc>) ||
  mongoose.model<ImageAssetDoc>("ImageAsset", ImageAssetSchema);


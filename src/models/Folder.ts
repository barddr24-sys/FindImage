import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const FolderSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    sortOrder: {
      type: Number,
      default: 0,
      index: true,
    },
    viewCount: {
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

FolderSchema.index({ sortOrder: 1, updatedAt: -1 });
FolderSchema.index({ updatedAt: -1 });
FolderSchema.index({ name: 1 });

export type FolderDoc = InferSchemaType<typeof FolderSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const FolderModel: Model<FolderDoc> =
  (mongoose.models.Folder as Model<FolderDoc>) ||
  mongoose.model<FolderDoc>("Folder", FolderSchema);


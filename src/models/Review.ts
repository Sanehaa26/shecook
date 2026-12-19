import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type ReviewStatus = "pending" | "published" | "hidden";

export interface IReview extends Document {
  customerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  dishId: Types.ObjectId;
  orderId: Types.ObjectId;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  reviewStatus: ReviewStatus;
  moderatedBy?: Types.ObjectId | null;
  moderatedAt?: Date | null;
  moderationNote?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const ReviewSchema = new Schema<IReview>(
  {
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Customer reference is required for review"],
      index: true,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "Seller",
      required: [true, "Seller reference is required for review"],
      index: true,
    },
    dishId: {
      type: Schema.Types.ObjectId,
      ref: "Dish",
      required: [true, "Dish reference is required for review"],
      index: true,
    },
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
      required: [true, "Order reference is required for review verification"],
      index: true,
    },
    rating: {
      type: Number,
      required: [true, "Rating is required"],
      min: [1, "Rating must be at least 1 star"],
      max: [5, "Rating cannot exceed 5 stars"],
      validate: {
        validator(val: number) {
          return Number.isInteger(val);
        },
        message: "Rating must be an integer between 1 and 5",
      },
    },
    comment: {
      type: String,
      trim: true,
      default: "",
      maxlength: [1000, "Review comment cannot exceed 1000 characters"],
      validate: {
        validator(val: string) {
          if (!val || val.trim().length === 0) return true;
          return val.trim().length >= 5 && val.trim().length <= 1000;
        },
        message: "Review comment must be at least 5 characters if provided",
      },
    },
    isVerifiedPurchase: {
      type: Boolean,
      default: false,
      // Verification must be authoritatively verified by server-side logic
      required: true,
      index: true,
    },
    reviewStatus: {
      type: String,
      enum: {
        values: ["pending", "published", "hidden"],
        message: "Review status must be pending, published, or hidden",
      },
      default: "pending",
      index: true,
    },
    moderatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    moderatedAt: {
      type: Date,
      default: null,
    },
    moderationNote: {
      type: String,
      trim: true,
      default: null,
      maxlength: [500, "Moderation note cannot exceed 500 characters"],
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique index: Strictly prevent duplicate reviews by the same customer for the same dish on the same order
ReviewSchema.index(
  { orderId: 1, customerId: 1, dishId: 1 },
  { unique: true }
);

// Indexes for query performance
ReviewSchema.index({ dishId: 1, reviewStatus: 1, createdAt: -1 });
ReviewSchema.index({ sellerId: 1, reviewStatus: 1, createdAt: -1 });
ReviewSchema.index({ dishId: 1, reviewStatus: 1, isVerifiedPurchase: 1 });
ReviewSchema.index({ sellerId: 1, reviewStatus: 1, isVerifiedPurchase: 1 });
ReviewSchema.index({ customerId: 1, createdAt: -1 });
ReviewSchema.index({ reviewStatus: 1, createdAt: -1 });

// Ensure Next.js HMR clears cached model if schema paths or constraints were updated
if (
  mongoose.models.Review &&
  (!mongoose.models.Review.schema.paths.moderatedBy ||
    !mongoose.models.Review.schema.paths.moderationNote ||
    (mongoose.models.Review.schema.paths.comment as { isRequired?: boolean })?.isRequired)
) {
  delete mongoose.models.Review;
}

// Reuse existing model across Next.js HMR reloads
export const Review: Model<IReview> =
  mongoose.models.Review || mongoose.model<IReview>("Review", ReviewSchema);

export default Review;


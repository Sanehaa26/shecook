import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface ISeller extends Document {
  userId: Types.ObjectId;
  displayName: string;
  description: string;
  cuisineTypes: string[];
  publicLocation: string;
  profileImage: string;
  isAvailable: boolean;
  averageRating: number;
  totalReviews: number;
  createdAt: Date;
  updatedAt: Date;
}

const SellerSchema = new Schema<ISeller>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Seller must be linked to a valid user account"],
      unique: true,
      index: true,
    },
    displayName: {
      type: String,
      required: [true, "Display name / kitchen name is required"],
      trim: true,
      minlength: [2, "Display name must be at least 2 characters"],
      maxlength: [100, "Display name cannot exceed 100 characters"],
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [1000, "Description cannot exceed 1000 characters"],
    },
    cuisineTypes: {
      type: [String],
      default: [],
    },
    publicLocation: {
      type: String,
      required: [true, "Public locality or service area is required"],
      trim: true,
      maxlength: [200, "Public location cannot exceed 200 characters"],
    },
    profileImage: {
      type: String,
      default: "",
      trim: true,
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },
    averageRating: {
      type: Number,
      default: 0,
      min: [0, "Average rating cannot be negative"],
      max: [5, "Average rating cannot exceed 5"],
    },
    totalReviews: {
      type: Number,
      default: 0,
      min: [0, "Total reviews cannot be negative"],
    },
  },
  {
    timestamps: true,
  }
);

// Helpful index for sorting top-rated available sellers
SellerSchema.index({ isAvailable: 1, averageRating: -1 });

// Ensure Next.js HMR clears cached model if schema paths or constraints were updated
if (
  mongoose.models.Seller &&
  (!mongoose.models.Seller.schema.paths.averageRating ||
    !mongoose.models.Seller.schema.paths.totalReviews)
) {
  delete mongoose.models.Seller;
}

// Reuse existing model across Next.js HMR reloads
export const Seller: Model<ISeller> =
  mongoose.models.Seller || mongoose.model<ISeller>("Seller", SellerSchema);

export default Seller;


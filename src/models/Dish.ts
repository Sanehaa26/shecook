import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface IDish extends Document {
  sellerId: Types.ObjectId;
  name: string;
  description: string;
  price: number;
  currency: string;
  portionSize: string;
  category: string;
  imageUrl: string;
  isAvailable: boolean;
  isActive: boolean;
  averageRating: number;
  totalReviews: number;
  createdAt: Date;
  updatedAt: Date;
}

const DishSchema = new Schema<IDish>(
  {
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "Seller",
      required: [true, "Dish must belong to a valid seller"],
      index: true,
    },
    name: {
      type: String,
      required: [true, "Dish name is required"],
      trim: true,
      minlength: [2, "Dish name must be at least 2 characters"],
      maxlength: [120, "Dish name cannot exceed 120 characters"],
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [1000, "Description cannot exceed 1000 characters"],
    },
    price: {
      type: Number,
      required: [true, "Dish price is required"],
      min: [0, "Dish price cannot be negative"],
    },
    currency: {
      type: String,
      default: "INR",
      trim: true,
      uppercase: true,
    },
    portionSize: {
      type: String,
      required: [true, "Portion size is required (e.g., '1 plate', 'Serves 1-2')"],
      trim: true,
      maxlength: [50, "Portion size description cannot exceed 50 characters"],
    },
    category: {
      type: String,
      required: [true, "Dish category is required"],
      trim: true,
      index: true,
    },
    imageUrl: {
      type: String,
      default: "",
      trim: true,
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },
    isActive: {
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

// Compound index for querying active, available dishes for a seller or category
DishSchema.index({ sellerId: 1, isAvailable: 1, isActive: 1 });
DishSchema.index({ category: 1, isAvailable: 1, isActive: 1 });
DishSchema.index({ sellerId: 1, isAvailable: 1, isActive: 1, averageRating: -1 });
DishSchema.index({ averageRating: -1, totalReviews: -1 });

// Ensure Next.js HMR clears cached model if schema paths or constraints were updated
if (
  mongoose.models.Dish &&
  (!mongoose.models.Dish.schema.paths.averageRating ||
    !mongoose.models.Dish.schema.paths.totalReviews)
) {
  delete mongoose.models.Dish;
}

// Reuse existing model across Next.js HMR reloads
export const Dish: Model<IDish> =
  mongoose.models.Dish || mongoose.model<IDish>("Dish", DishSchema);

export default Dish;


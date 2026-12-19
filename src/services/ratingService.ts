import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { Review, IReview } from "@/models/Review";
import { Dish, IDish } from "@/models/Dish";
import { Seller, ISeller } from "@/models/Seller";
import { isValidObjectId } from "@/lib/validation";

export interface RatingCalculationResult {
  averageRating: number;
  totalReviews: number;
}

export interface ReviewRecalculationResult {
  dish: RatingCalculationResult;
  seller: RatingCalculationResult;
}

/**
 * Calculates and synchronizes the average rating and total review count for a specific Dish
 * strictly based on published and verified customer reviews.
 *
 * Rules:
 * - isVerifiedPurchase: true
 * - reviewStatus: "published"
 * - If no eligible reviews exist, averageRating = 0 and totalReviews = 0.
 * - Rounded to one decimal place.
 */
export async function calculateDishRating(
  dishId: string | Types.ObjectId
): Promise<RatingCalculationResult> {
  const dId = typeof dishId === "string" ? dishId.trim() : dishId.toString();
  if (!dId || !isValidObjectId(dId)) {
    return { averageRating: 0, totalReviews: 0 };
  }

  await connectDB();
  const objectId = new Types.ObjectId(dId);

  const stats = await Review.aggregate([
    {
      $match: {
        dishId: objectId,
        reviewStatus: "published",
        isVerifiedPurchase: true,
      },
    },
    {
      $group: {
        _id: "$dishId",
        avgRating: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]);

  const rawAvg = stats.length > 0 && typeof stats[0].avgRating === "number" ? stats[0].avgRating : 0;
  const count = stats.length > 0 && typeof stats[0].count === "number" ? stats[0].count : 0;

  // Round consistently to one decimal place (e.g. 4.666 -> 4.7)
  const averageRating = count > 0 ? Math.round(rawAvg * 10) / 10 : 0;
  const totalReviews = count;

  // Persist directly into the Dish document
  await Dish.findByIdAndUpdate(
    objectId,
    { averageRating, totalReviews },
    { returnDocument: "after" }
  );

  return { averageRating, totalReviews };
}

/**
 * Calculates and synchronizes the average rating and total review count for a specific Seller
 * strictly based on all published, verified customer reviews across that seller's dishes.
 *
 * Rules:
 * - isVerifiedPurchase: true
 * - reviewStatus: "published"
 * - If no eligible reviews exist, averageRating = 0 and totalReviews = 0.
 * - Rounded to one decimal place.
 */
export async function calculateSellerRating(
  sellerId: string | Types.ObjectId
): Promise<RatingCalculationResult> {
  const sId = typeof sellerId === "string" ? sellerId.trim() : sellerId.toString();
  if (!sId || !isValidObjectId(sId)) {
    return { averageRating: 0, totalReviews: 0 };
  }

  await connectDB();
  const objectId = new Types.ObjectId(sId);

  const stats = await Review.aggregate([
    {
      $match: {
        sellerId: objectId,
        reviewStatus: "published",
        isVerifiedPurchase: true,
      },
    },
    {
      $group: {
        _id: "$sellerId",
        avgRating: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]);

  const rawAvg = stats.length > 0 && typeof stats[0].avgRating === "number" ? stats[0].avgRating : 0;
  const count = stats.length > 0 && typeof stats[0].count === "number" ? stats[0].count : 0;

  // Round consistently to one decimal place
  const averageRating = count > 0 ? Math.round(rawAvg * 10) / 10 : 0;
  const totalReviews = count;

  // Persist directly into the Seller document
  await Seller.findByIdAndUpdate(
    objectId,
    { averageRating, totalReviews },
    { returnDocument: "after" }
  );

  return { averageRating, totalReviews };
}

/**
 * Automatically recalculates both Dish and Seller ratings when a review's moderation state changes.
 *
 * Guaranteed Idempotent:
 * Because ratings are derived from the true database state via MongoDB aggregation,
 * repeated requests do not cause drift or double counting.
 */
export async function recalculateRatingsForReview(
  review: IReview | { dishId: Types.ObjectId | string; sellerId: Types.ObjectId | string }
): Promise<ReviewRecalculationResult> {
  const [dish, seller] = await Promise.all([
    calculateDishRating(review.dishId),
    calculateSellerRating(review.sellerId),
  ]);

  return { dish, seller };
}

/**
 * Synchronizes all dishes and sellers in the database with their authoritative review metrics.
 * Useful for data migration or test teardown/setup.
 */
export async function syncAllDatabaseRatings(): Promise<{
  dishesUpdated: number;
  sellersUpdated: number;
}> {
  await connectDB();

  const [dishes, sellers] = await Promise.all([
    Dish.find().select("_id").lean<IDish[]>(),
    Seller.find().select("_id").lean<ISeller[]>(),
  ]);

  await Promise.all([
    ...dishes.map((d) => calculateDishRating(d._id)),
    ...sellers.map((s) => calculateSellerRating(s._id)),
  ]);

  return {
    dishesUpdated: dishes.length,
    sellersUpdated: sellers.length,
  };
}

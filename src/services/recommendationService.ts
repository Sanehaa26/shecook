/**
 * SheCook Recommendation Engine
 *
 * Provides review-based food recommendations for the SheCook marketplace using
 * genuine, verified customer reviews and Bayesian weighted rating calculations.
 *
 * -----------------------------------------------------------------------------
 * Bayesian Weighted Rating Formula:
 *
 *   Weighted Score = (v / (v + m)) * R + (m / (v + m)) * C
 *
 * Where:
 *   - R = dish average rating (from published verified reviews).
 *   - v = number of published verified reviews for the dish.
 *   - m = configurable minimum review threshold (default = 3).
 *   - C = overall average rating across all eligible published verified reviews in the system.
 *
 * Intuition:
 *   A dish with only one 5-star review has high uncertainty, so its score is shrunk
 *   toward the system-wide mean C. As review volume (v) increases, the score converges
 *   toward the dish's true sample mean R.
 * -----------------------------------------------------------------------------
 */

import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { Dish } from "@/models/Dish";
import { Seller } from "@/models/Seller";
import { Review } from "@/models/Review";
import "@/models/User";
import { PaginationMeta } from "@/lib/apiResponse";
import { isValidObjectId } from "@/lib/validation";

export type RecommendationSection = "top-rated" | "popular" | "category" | "all";

export interface GetRecommendationsOptions {
  limit?: number;
  page?: number;
  category?: string;
  sellerId?: string;
  section?: RecommendationSection;
  m?: number;
}

export interface RecommendedDish {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  price: number;
  currency: string;
  portionSize: string;
  category: string;
  seller: {
    id: string;
    displayName: string;
    publicLocation: string;
    isAvailable: boolean;
  };
  averageRating: number;
  totalReviews: number;
  recommendationScore: number;
  label?: string;
}

export interface RecommendationResult {
  recommendations: RecommendedDish[];
  pagination: PaginationMeta;
  meta: {
    section: RecommendationSection;
    overallMean: number;
    minimumReviewThreshold: number;
    totalEligibleReviews: number;
    totalMatchingDishes: number;
  };
}

interface DishSellerUserRef {
  accountStatus?: string;
}

interface DishSellerRef {
  _id?: { toString(): string };
  displayName?: string;
  publicLocation?: string;
  isAvailable?: boolean;
  userId?: DishSellerUserRef | null;
}

interface PopulatedRecommendationDishDoc {
  _id: { toString(): string };
  name: string;
  description: string;
  price: number;
  currency?: string;
  portionSize: string;
  category: string;
  imageUrl?: string;
  isAvailable?: boolean;
  isActive?: boolean;
  averageRating?: number;
  totalReviews?: number;
  sellerId?: DishSellerRef | { toString(): string } | null;
}

/**
 * Calculates the system-wide overall average rating (C) and total count
 * across all published and verified customer reviews in MongoDB.
 */
export async function getGlobalReviewAverage(): Promise<{
  overallMean: number;
  totalEligibleReviews: number;
}> {
  await connectDB();

  const stats = await Review.aggregate([
    {
      $match: {
        reviewStatus: "published",
        isVerifiedPurchase: true,
      },
    },
    {
      $group: {
        _id: null,
        overallMean: { $avg: "$rating" },
        totalEligibleReviews: { $sum: 1 },
      },
    },
  ]);

  if (!stats || stats.length === 0 || !stats[0].totalEligibleReviews) {
    return { overallMean: 0, totalEligibleReviews: 0 };
  }

  const rawMean = typeof stats[0].overallMean === "number" ? stats[0].overallMean : 0;
  // Keep high precision for calculation, rounded to 2 decimal places for display
  return {
    overallMean: Math.round(rawMean * 100) / 100,
    totalEligibleReviews: stats[0].totalEligibleReviews,
  };
}

/**
 * Calculates the Bayesian weighted score for a single dish.
 *
 * Formula:
 *   Score = (v / (v + m)) * R + (m / (v + m)) * C
 */
export function calculateBayesianScore(
  dishRating: number,
  dishReviews: number,
  globalMean: number,
  minThreshold = 3
): number {
  const v = Math.max(0, dishReviews);
  const R = Math.max(0, dishRating);
  const C = Math.max(0, globalMean);
  const m = Math.max(1, minThreshold);

  if (v === 0) return 0;

  const score = (v / (v + m)) * R + (m / (v + m)) * C;
  return Math.round(score * 100) / 100;
}

/**
 * Retrieves rule-based dish recommendations sorted by genuine verified reviews.
 *
 * Strict Eligibility Rules:
 * - Dish is active (isActive = true)
 * - Dish is available (isAvailable = true)
 * - Seller account is active (accountStatus = "active")
 * - Seller is currently open/available (isAvailable = true)
 * - Dish has at least one published verified review (totalReviews >= 1 and averageRating > 0)
 *
 * If no eligible reviews exist in the system, returns an empty list.
 */
export async function getRecommendedDishes(
  options: GetRecommendationsOptions = {}
): Promise<RecommendationResult> {
  await connectDB();

  const limit = Math.min(Math.max(1, options.limit || 10), 50);
  const page = Math.max(1, options.page || 1);
  const skip = (page - 1) * limit;
  const section: RecommendationSection = options.section || "top-rated";
  const m = Math.max(1, options.m || 3);

  // 1. Calculate overall system average rating (C)
  const { overallMean, totalEligibleReviews } = await getGlobalReviewAverage();

  // If there are no eligible reviews in the system, return no review-based recommendations
  if (totalEligibleReviews === 0 || overallMean === 0) {
    return {
      recommendations: [],
      pagination: {
        total: 0,
        page,
        limit,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
      meta: {
        section,
        overallMean: 0,
        minimumReviewThreshold: m,
        totalEligibleReviews: 0,
        totalMatchingDishes: 0,
      },
    };
  }

  // 2. Find all eligible sellers:
  //    - Seller isAvailable: true
  //    - Linked User accountStatus: "active" (not suspended)
  const sellerQuery: Record<string, unknown> = {
    isAvailable: true,
  };
  if (options.sellerId && isValidObjectId(options.sellerId)) {
    sellerQuery._id = new Types.ObjectId(options.sellerId);
  }

  const eligibleSellers = await Seller.find(sellerQuery)
    .populate<{ userId: { accountStatus?: string } | null }>({
      path: "userId",
      select: "accountStatus",
      match: { accountStatus: "active" },
    })
    .lean<Array<{ _id: Types.ObjectId; displayName: string; publicLocation: string; isAvailable: boolean; userId?: { accountStatus?: string } | null }>>();

  const activeSellers = eligibleSellers.filter(
    (s) => s.userId !== null && s.userId !== undefined && s.userId.accountStatus === "active"
  );

  const eligibleSellerIds = activeSellers.map((s) => s._id);

  if (eligibleSellerIds.length === 0) {
    return {
      recommendations: [],
      pagination: {
        total: 0,
        page,
        limit,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
      meta: {
        section,
        overallMean,
        minimumReviewThreshold: m,
        totalEligibleReviews,
        totalMatchingDishes: 0,
      },
    };
  }

  // 3. Build dish query enforcing:
  //    - isActive = true
  //    - isAvailable = true
  //    - sellerId in eligibleSellerIds
  //    - totalReviews >= 1 (Must have at least one verified published review)
  //    - averageRating > 0
  const dishQuery: Record<string, unknown> = {
    isActive: true,
    isAvailable: true,
    sellerId: { $in: eligibleSellerIds },
    totalReviews: { $gte: 1 },
    averageRating: { $gt: 0 },
  };

  if (options.category && options.category.trim() && options.category.trim().toLowerCase() !== "all") {
    dishQuery.category = {
      $regex: `^${options.category.trim()}$`,
      $options: "i",
    };
  }

  const rawDishes = await Dish.find(dishQuery)
    .populate<{
      sellerId: DishSellerRef;
    }>({
      path: "sellerId",
      select: "displayName publicLocation isAvailable",
    })
    .lean<PopulatedRecommendationDishDoc[]>();

  if (!rawDishes || rawDishes.length === 0) {
    return {
      recommendations: [],
      pagination: {
        total: 0,
        page,
        limit,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
      meta: {
        section,
        overallMean,
        minimumReviewThreshold: m,
        totalEligibleReviews,
        totalMatchingDishes: 0,
      },
    };
  }

  // 4. Calculate Bayesian Weighted Score for each eligible dish
  const scoredDishes: RecommendedDish[] = rawDishes.map((dish) => {
    const seller = (
      dish.sellerId && typeof dish.sellerId === "object" && "displayName" in dish.sellerId
        ? dish.sellerId
        : null
    ) as DishSellerRef | null;

    const R = typeof dish.averageRating === "number" ? dish.averageRating : 0;
    const v = typeof dish.totalReviews === "number" ? dish.totalReviews : 0;
    const score = calculateBayesianScore(R, v, overallMean, m);

    // Labeling according to section and metrics
    let label = "Recommended";
    if (section === "popular" || (v >= 3 && R >= 4.0)) {
      label = "Popular with Customers";
    } else if (score >= 4.0 || (v >= m && R >= 4.5)) {
      label = "Top Rated";
    } else if (section === "category") {
      label = `${dish.category} Favorite`;
    }

    return {
      id: dish._id.toString(),
      name: dish.name,
      description: dish.description,
      imageUrl: dish.imageUrl || "",
      price: dish.price,
      currency: dish.currency || "INR",
      portionSize: dish.portionSize,
      category: dish.category,
      seller: {
        id: seller?._id?.toString() || "",
        displayName: seller?.displayName || "Home Kitchen",
        publicLocation: seller?.publicLocation || "",
        isAvailable: Boolean(seller?.isAvailable),
      },
      averageRating: R,
      totalReviews: v,
      recommendationScore: score,
      label,
    };
  });

  // 5. Section-specific Sorting
  if (section === "popular") {
    // Popularity combines good rating with higher review volume
    scoredDishes.sort((a, b) => {
      // Primary sort: review volume (activity)
      if (b.totalReviews !== a.totalReviews) {
        return b.totalReviews - a.totalReviews;
      }
      // Secondary sort: recommendation score
      if (b.recommendationScore !== a.recommendationScore) {
        return b.recommendationScore - a.recommendationScore;
      }
      return b.averageRating - a.averageRating;
    });
  } else {
    // "top-rated", "category", "all": Sort by Bayesian weighted score descending
    scoredDishes.sort((a, b) => {
      if (b.recommendationScore !== a.recommendationScore) {
        return b.recommendationScore - a.recommendationScore;
      }
      if (b.totalReviews !== a.totalReviews) {
        return b.totalReviews - a.totalReviews;
      }
      return b.averageRating - a.averageRating;
    });
  }

  // 6. Pagination
  const totalMatchingDishes = scoredDishes.length;
  const totalPages = Math.ceil(totalMatchingDishes / limit) || 1;
  const paginatedDishes = scoredDishes.slice(skip, skip + limit);

  return {
    recommendations: paginatedDishes,
    pagination: {
      total: totalMatchingDishes,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
    meta: {
      section,
      overallMean,
      minimumReviewThreshold: m,
      totalEligibleReviews,
      totalMatchingDishes,
    },
  };
}

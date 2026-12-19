import { NextRequest } from "next/server";
import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { Review, ReviewStatus } from "@/models/Review";
import { Dish } from "@/models/Dish";
import "@/models/User";
import { isValidObjectId, parsePaginationParams } from "@/lib/validation";
import { apiPaginated, apiError } from "@/lib/apiResponse";
import { formatCustomerDisplayName } from "@/services/reviewService";

interface PopulatedDishReview {
  _id: Types.ObjectId;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  reviewStatus: ReviewStatus;
  createdAt: Date;
  customerId?: {
    _id: Types.ObjectId | string;
    name?: string;
  };
}

/**
 * GET /api/reviews/dish/[dishId]
 * Public endpoint to retrieve verified, published customer reviews for a given dish.
 *
 * Privacy & Security Guarantees:
 * - Only returns reviews that are both "published" and "isVerifiedPurchase: true".
 * - Never returns pending, rejected, or hidden reviews.
 * - Customer names are privacy-masked (e.g. "Rahul S.").
 * - No email, phone, address, or customer ID exposed.
 * - Supports pagination (default: 10 per page, max: 50).
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ dishId: string }> }
) {
  try {
    const { dishId } = await context.params;

    if (!dishId || !isValidObjectId(dishId)) {
      return apiError("Invalid dish identifier provided.", 400, "INVALID_DISH_ID");
    }

    await connectDB();

    // Verify dish exists
    const dishRecord = await Dish.findById(dishId).select("_id averageRating totalReviews").lean();
    if (!dishRecord) {
      return apiError("Dish not found.", 404, "DISH_NOT_FOUND");
    }

    const { page, limit, skip, error: paginationError } = parsePaginationParams(
      request.nextUrl.searchParams,
      10,
      50
    );

    if (paginationError) {
      return apiError(paginationError, 400, "INVALID_PAGINATION");
    }

    // Filter strictly for published, verified reviews
    const filter: Record<string, unknown> = {
      dishId,
      reviewStatus: "published",
      isVerifiedPurchase: true,
    };

    const [total, rawReviews] = await Promise.all([
      Review.countDocuments(filter),
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("customerId", "name")
        .lean(),
    ]);

    const reviews = rawReviews as unknown as PopulatedDishReview[];
    const totalPages = Math.ceil(total / limit) || 1;

    // Sanitize reviews with privacy-safe display names
    const sanitizedReviews = reviews.map((r) => ({
      id: r._id.toString(),
      rating: r.rating,
      comment: r.comment,
      customerName: formatCustomerDisplayName(r.customerId?.name),
      isVerifiedPurchase: r.isVerifiedPurchase,
      createdAt: r.createdAt,
    }));

    return apiPaginated(
      sanitizedReviews,
      {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      200,
      {
        averageRating:
          dishRecord && typeof (dishRecord as { averageRating?: number }).averageRating === "number"
            ? (dishRecord as { averageRating?: number }).averageRating
            : 0,
        totalReviews:
          dishRecord && typeof (dishRecord as { totalReviews?: number }).totalReviews === "number"
            ? (dishRecord as { totalReviews?: number }).totalReviews
            : 0,
      }
    );
  } catch (error: unknown) {
    console.error("GET /api/reviews/dish/[dishId] unexpected error:", error);
    return apiError(
      "An error occurred while retrieving reviews for this dish.",
      500,
      "INTERNAL_ERROR"
    );
  }
}

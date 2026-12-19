import { NextRequest } from "next/server";
import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { authenticate } from "@/lib/auth/guard";
import { Review, ReviewStatus } from "@/models/Review";
import "@/models/Dish";
import "@/models/Seller";
import { parsePaginationParams } from "@/lib/validation";
import { apiPaginated, apiError } from "@/lib/apiResponse";

interface PopulatedCustomerReview {
  _id: Types.ObjectId;
  orderId: Types.ObjectId;
  dishId: {
    _id?: Types.ObjectId | string;
    name?: string;
    imageUrl?: string;
    price?: number;
  };
  sellerId: {
    _id?: Types.ObjectId | string;
    displayName?: string;
  };
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  reviewStatus: ReviewStatus;
  createdAt: Date;
}

/**
 * GET /api/reviews/mine
 * Retrieves the authenticated customer's own review history.
 *
 * Security & Ownership Guarantees:
 * - Requires customer authentication.
 * - Strictly scoped to user's own customerId.
 * - Cannot view other customers' reviews or moderation statuses.
 * - Includes dish name, kitchen name, rating, comment, submission date, and moderation status.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if (!auth.success) {
      return auth.response;
    }

    const { user } = auth.context;

    await connectDB();

    const { page, limit, skip, error: paginationError } = parsePaginationParams(
      request.nextUrl.searchParams,
      10,
      50
    );

    if (paginationError) {
      return apiError(paginationError, 400, "INVALID_PAGINATION");
    }

    // Query strictly for reviews authored by this authenticated user
    const filter: Record<string, unknown> = { customerId: user.id };

    const [total, rawReviews] = await Promise.all([
      Review.countDocuments(filter),
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("dishId", "name imageUrl price")
        .populate("sellerId", "displayName")
        .lean(),
    ]);

    const reviews = rawReviews as unknown as PopulatedCustomerReview[];
    const totalPages = Math.ceil(total / limit) || 1;

    const formattedReviews = reviews.map((r) => ({
      id: r._id.toString(),
      orderId: r.orderId.toString(),
      dishId: r.dishId?._id ? r.dishId._id.toString() : r.dishId.toString(),
      dishName: r.dishId?.name || "Dish",
      dishImage: r.dishId?.imageUrl || "",
      sellerId: r.sellerId?._id ? r.sellerId._id.toString() : r.sellerId.toString(),
      sellerName: r.sellerId?.displayName || "Home Kitchen",
      rating: r.rating,
      comment: r.comment,
      isVerifiedPurchase: r.isVerifiedPurchase,
      reviewStatus: r.reviewStatus,
      moderationStatus: r.reviewStatus, // Customer can track whether review is pending, published, or hidden
      createdAt: r.createdAt,
      submissionDate: r.createdAt,
    }));

    return apiPaginated(formattedReviews, {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    });
  } catch (error: unknown) {
    console.error("GET /api/reviews/mine unexpected error:", error);
    return apiError(
      "An error occurred while retrieving your review history.",
      500,
      "INTERNAL_ERROR"
    );
  }
}

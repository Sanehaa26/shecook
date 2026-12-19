import { NextRequest } from "next/server";
import { Types } from "mongoose";
import { authenticate } from "@/lib/auth/guard";
import { connectDB } from "@/lib/mongodb";
import { Review } from "@/models/Review";
import "@/models/User";
import "@/models/Seller";
import "@/models/Dish";
import "@/models/Order";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import { isValidObjectId } from "@/lib/validation";
import {
  moderateReview,
  verifyReviewPublishability,
  getAdminReviewStats,
  ReviewVerificationError,
} from "@/services/reviewService";

interface PopulatedReviewDetail {
  _id: Types.ObjectId;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  reviewStatus: "pending" | "published" | "hidden";
  customerId?: {
    _id: Types.ObjectId;
    name?: string;
    email?: string;
  } | null;
  sellerId?: {
    _id: Types.ObjectId;
    displayName?: string;
    publicLocation?: string;
    averageRating?: number;
    totalReviews?: number;
  } | null;
  dishId?: {
    _id: Types.ObjectId;
    name?: string;
    price?: number;
    portionSize?: string;
    category?: string;
    imageUrl?: string;
    description?: string;
    averageRating?: number;
    totalReviews?: number;
  } | null;
  orderId?: {
    _id: Types.ObjectId;
    orderNumber?: string;
    orderStatus?: string;
    paymentStatus?: string;
    paymentMethod?: string;
    totalAmount?: number;
    createdAt?: Date;
  } | null;
  moderatedBy?: {
    _id: Types.ObjectId;
    name?: string;
    email?: string;
  } | null;
  moderatedAt?: Date | null;
  moderationNote?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * GET /api/admin/reviews/[id]
 * Inspects a specific review for moderation, returning detailed dish, seller, order,
 * customer, and server-side verification status.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const { id } = await context.params;
    if (!id || !isValidObjectId(id)) {
      return apiError("Invalid review identifier provided.", 400, "INVALID_ID");
    }

    await connectDB();

    const review = await Review.findById(id);
    if (!review) {
      return apiError("Review not found.", 404, "REVIEW_NOT_FOUND");
    }

    // Pre-flight publication check
    const publishCheck = await verifyReviewPublishability(review);

    await review.populate([
      { path: "customerId", select: "name email phone" },
      { path: "sellerId", select: "displayName publicLocation profileImage averageRating totalReviews" },
      { path: "dishId", select: "name price portionSize category imageUrl description averageRating totalReviews" },
      { path: "orderId", select: "orderNumber orderStatus paymentStatus paymentMethod totalAmount createdAt" },
      { path: "moderatedBy", select: "name email" },
    ]);

    const populated = review as unknown as PopulatedReviewDetail;

    return apiSuccess({
      id: populated._id.toString(),
      rating: populated.rating,
      comment: populated.comment || "",
      isVerifiedPurchase: populated.isVerifiedPurchase,
      reviewStatus: populated.reviewStatus,
      customer: {
        id: populated.customerId?._id?.toString() || "",
        name: populated.customerId?.name || "Customer",
        email: populated.customerId?.email || "",
      },
      seller: {
        id: populated.sellerId?._id?.toString() || "",
        displayName: populated.sellerId?.displayName || "Home Kitchen",
        publicLocation: populated.sellerId?.publicLocation || "",
        averageRating: populated.sellerId?.averageRating ?? 0,
        totalReviews: populated.sellerId?.totalReviews ?? 0,
      },
      dish: {
        id: populated.dishId?._id?.toString() || "",
        name: populated.dishId?.name || "Dish",
        price: populated.dishId?.price || 0,
        portionSize: populated.dishId?.portionSize || "",
        category: populated.dishId?.category || "",
        imageUrl: populated.dishId?.imageUrl || "",
        description: populated.dishId?.description || "",
      },
      order: {
        id: populated.orderId?._id?.toString() || "",
        orderNumber: populated.orderId?.orderNumber || "Unknown",
        orderStatus: populated.orderId?.orderStatus || "unknown",
        paymentStatus: populated.orderId?.paymentStatus || "unknown",
        paymentMethod: populated.orderId?.paymentMethod || "unknown",
        totalAmount: populated.orderId?.totalAmount || 0,
        createdAt: populated.orderId?.createdAt || null,
      },
      moderation: {
        moderatedBy: populated.moderatedBy?.name || null,
        moderatedAt: populated.moderatedAt || null,
        moderationNote: populated.moderationNote || null,
      },
      publishCheck: {
        canPublish: publishCheck.canPublish,
        reason: publishCheck.reason || null,
        code: publishCheck.code || null,
      },
      createdAt: populated.createdAt,
      updatedAt: populated.updatedAt,
    });
  } catch (error: unknown) {
    console.error("GET /api/admin/reviews/[id] error:", error);
    return apiError("Failed to fetch review details.", 500);
  }
}

/**
 * PATCH /api/admin/reviews/[id]
 * Moderates a review:
 * - action = "publish": Re-verifies delivery and payment before publishing. Updates seller rating.
 * - action = "hide": Hides review from public cards. Strips contribution from seller rating.
 *
 * Enforces admin role strictly. Preserves original review text and customer rating.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const { user } = auth.context;
    const { id } = await context.params;
    if (!id || !isValidObjectId(id)) {
      return apiError("Invalid review identifier provided.", 400, "INVALID_ID");
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body. Expected a JSON object.", 400, "INVALID_BODY");
    }

    const rawAction = body.action || body.status || body.reviewStatus;
    let newStatus: "published" | "hidden";

    if (rawAction === "publish" || rawAction === "published") {
      newStatus = "published";
    } else if (rawAction === "hide" || rawAction === "hidden") {
      newStatus = "hidden";
    } else {
      return apiError(
        "Invalid moderation action. Must be 'publish' or 'hide'.",
        400,
        "INVALID_ACTION"
      );
    }

    const moderationNote = typeof body.moderationNote === "string" ? body.moderationNote : undefined;

    // Execute server-side moderation with purchase re-verification
    const moderated = await moderateReview({
      reviewId: id,
      adminUserId: user.id,
      newStatus,
      moderationNote,
    });

    const updatedStats = await getAdminReviewStats();

    return apiSuccess({
      review: {
        id: moderated._id.toString(),
        rating: moderated.rating,
        comment: moderated.comment,
        isVerifiedPurchase: moderated.isVerifiedPurchase,
        reviewStatus: moderated.reviewStatus,
        moderatedBy: user.name || user.email,
        moderatedAt: moderated.moderatedAt,
        moderationNote: moderated.moderationNote,
      },
      stats: updatedStats,
    });
  } catch (error: unknown) {
    if (error instanceof ReviewVerificationError) {
      return apiError(error.message, error.statusCode, error.code);
    }
    console.error("PATCH /api/admin/reviews/[id] error:", error);
    return apiError("An unexpected error occurred while moderating the review.", 500);
  }
}

import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import {
  validateReviewInput,
  createVerifiedReview,
  ReviewVerificationError,
} from "@/services/reviewService";

/**
 * POST /api/reviews
 * Submits a new verified purchase review for an item in a delivered, paid order.
 *
 * Security & Integrity Protections:
 * - Requires authenticated customer session.
 * - Enforces order ownership, delivered status, and paid status.
 * - Strictly sets reviewStatus to "pending" for admin moderation.
 * - Prevents mass assignment: ignores any client-supplied customerId, sellerId,
 *   isVerifiedPurchase, or reviewStatus.
 * - Derives sellerId authoritatively from the verified dish record.
 * - Blocks duplicate reviews at both service and compound unique index levels.
 */
export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate the customer
    const auth = await authenticate(request);
    if (!auth.success) {
      return auth.response;
    }

    const { user } = auth.context;

    // 2. Parse request body
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError(
        "Invalid request body. Expected a JSON object.",
        400,
        "INVALID_REQUEST_BODY"
      );
    }

    // 3. Strict destructuring to prevent mass assignment
    const { orderId, dishId, rating, comment } = body as {
      orderId?: unknown;
      dishId?: unknown;
      rating?: unknown;
      comment?: unknown;
    };

    // 4. Validate input types and bounds
    const validation = validateReviewInput({ orderId, dishId, rating, comment });
    if (!validation.isValid || !validation.sanitized) {
      return apiError(
        validation.errors.join("; "),
        400,
        "VALIDATION_FAILED",
        { errors: validation.errors }
      );
    }

    // 5-9. Verify purchase eligibility & persist review
    const review = await createVerifiedReview({
      customerId: user.id,
      orderId: validation.sanitized.orderId,
      dishId: validation.sanitized.dishId,
      rating: validation.sanitized.rating,
      comment: validation.sanitized.comment,
      reviewStatus: "pending", // Mandated: Newly submitted reviews default to pending
    });

    // 10. Return safe response without internal credentials
    return apiSuccess(
      {
        id: review._id.toString(),
        orderId: review.orderId.toString(),
        dishId: review.dishId.toString(),
        sellerId: review.sellerId.toString(),
        rating: review.rating,
        comment: review.comment,
        isVerifiedPurchase: review.isVerifiedPurchase,
        reviewStatus: review.reviewStatus,
        createdAt: review.createdAt,
      },
      201
    );
  } catch (error: unknown) {
    if (error instanceof ReviewVerificationError) {
      return apiError(error.message, error.statusCode, error.code);
    }
    console.error("POST /api/reviews unexpected error:", error);
    return apiError(
      "An unexpected error occurred while submitting your review.",
      500,
      "INTERNAL_ERROR"
    );
  }
}


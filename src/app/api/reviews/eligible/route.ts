import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import { getCustomerEligibleReviewItems } from "@/services/reviewService";

/**
 * GET /api/reviews/eligible
 * Discovers which delivered, paid orders contain dishes eligible for review
 * by the authenticated customer.
 *
 * Privacy & Security Guarantees:
 * - Requires authenticated customer session.
 * - Strictly returns items belonging to that customer.
 * - Automatically excludes already-reviewed dish/order combinations.
 * - Excludes pending, undelivered, unpaid, or cancelled orders.
 * - Does not expose any other customer's orders or data.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if (!auth.success) {
      return auth.response;
    }

    const { user } = auth.context;

    const eligibleItems = await getCustomerEligibleReviewItems(user.id);

    return apiSuccess({
      eligibleItems,
      count: eligibleItems.length,
    });
  } catch (error: unknown) {
    console.error("GET /api/reviews/eligible unexpected error:", error);
    return apiError(
      "An error occurred while retrieving eligible review items.",
      500,
      "INTERNAL_ERROR"
    );
  }
}


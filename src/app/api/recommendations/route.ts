import { NextRequest } from "next/server";
import {
  getRecommendedDishes,
  RecommendationSection,
} from "@/services/recommendationService";
import { apiPaginated, apiError } from "@/lib/apiResponse";
import {
  isValidObjectId,
  parsePaginationParams,
  sanitizeSearchString,
} from "@/lib/validation";

const ALLOWED_SECTIONS: RecommendationSection[] = [
  "top-rated",
  "popular",
  "category",
  "all",
];

/**
 * GET /api/recommendations
 *
 * Public recommendation endpoint based on Bayesian weighted ratings and
 * genuine verified customer reviews.
 *
 * Query Parameters:
 * - limit: Number of dishes per page (default: 10, max: 50).
 * - page: Page number (default: 1).
 * - category: Optional category filter (e.g. "Biryani", "Curry").
 * - sellerId: Optional seller filter (valid ObjectId).
 * - section / type: Recommendation section ("top-rated" | "popular" | "category" | "all").
 * - m: Optional Bayesian minimum review threshold (default: 3, min: 1, max: 20).
 *
 * Privacy Guarantees:
 * - Exposes only public dish and seller information.
 * - Never returns customer identities, emails, phones, or delivery details.
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    // 1. Pagination Validation
    const pagination = parsePaginationParams(searchParams, 10, 50);
    if (pagination.error) {
      return apiError(pagination.error, 400, "INVALID_PAGINATION");
    }

    // 2. Section / Type Validation
    const rawSection = (
      searchParams.get("section") ||
      searchParams.get("type") ||
      "top-rated"
    ).toLowerCase();

    if (!ALLOWED_SECTIONS.includes(rawSection as RecommendationSection)) {
      return apiError(
        `Invalid recommendation section '${rawSection}'. Allowed values: ${ALLOWED_SECTIONS.join(", ")}`,
        400,
        "INVALID_SECTION"
      );
    }
    const section = rawSection as RecommendationSection;

    // 3. Category Filter
    const category = sanitizeSearchString(searchParams.get("category"));

    // 4. Seller Filter
    const rawSellerId = searchParams.get("sellerId")?.trim();
    if (rawSellerId && !isValidObjectId(rawSellerId)) {
      return apiError(
        "Invalid sellerId format. Expected a 24-character hexadecimal ObjectId.",
        400,
        "INVALID_SELLER_ID"
      );
    }

    // 5. Configurable Threshold m
    let m = 3;
    const rawM = searchParams.get("m");
    if (rawM !== null && rawM !== undefined) {
      const parsedM = Number(rawM);
      if (!Number.isInteger(parsedM) || parsedM < 1 || parsedM > 20) {
        return apiError(
          "Parameter 'm' must be an integer between 1 and 20.",
          400,
          "INVALID_THRESHOLD"
        );
      }
      m = parsedM;
    }

    // 6. Execute Recommendation Engine
    const { recommendations, pagination: metaPagination, meta } =
      await getRecommendedDishes({
        limit: pagination.limit,
        page: pagination.page,
        category: category || undefined,
        sellerId: rawSellerId || undefined,
        section,
        m,
      });

    return apiPaginated(recommendations, metaPagination, 200, meta);
  } catch (error: unknown) {
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      (error as { digest: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
    ) {
      throw error;
    }
    console.error("GET /api/recommendations error:", error);
    return apiError(
      "Failed to calculate food recommendations.",
      500,
      "RECOMMENDATION_ERROR"
    );
  }
}

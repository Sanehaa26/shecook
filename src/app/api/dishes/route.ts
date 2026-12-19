import { NextRequest } from "next/server";
import { getPublicDishes } from "@/services/dishService";
import { apiPaginated, apiError } from "@/lib/apiResponse";
import {
  isValidObjectId,
  parsePaginationParams,
  parseSortParams,
  sanitizeSearchString,
} from "@/lib/validation";

const ALLOWED_SORT_FIELDS = ["price", "rating", "name", "createdAt"];

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    // 1. Pagination validation
    const pagination = parsePaginationParams(searchParams, 12, 100);
    if (pagination.error) {
      return apiError(pagination.error, 400, "INVALID_PAGINATION");
    }

    // 2. Sort validation
    const sort = parseSortParams(
      searchParams,
      ALLOWED_SORT_FIELDS,
      "createdAt",
      "desc"
    );
    if (sort.error) {
      return apiError(sort.error, 400, "INVALID_SORT");
    }

    // 3. Search and category filters
    const search = sanitizeSearchString(
      searchParams.get("search") || searchParams.get("q")
    );
    const category = sanitizeSearchString(searchParams.get("category"));

    // 4. Seller ID filter
    const sellerId = searchParams.get("sellerId")?.trim();
    if (sellerId && !isValidObjectId(sellerId)) {
      return apiError(
        "Invalid sellerId format. Expected a 24-character hexadecimal ObjectId.",
        400,
        "INVALID_SELLER_ID"
      );
    }

    // 5. Dish availability filter
    let isAvailable: boolean | undefined;
    const availableParam =
      searchParams.get("available") || searchParams.get("isAvailable");
    if (availableParam !== null && availableParam !== undefined) {
      if (availableParam === "true") isAvailable = true;
      else if (availableParam === "false") isAvailable = false;
      else {
        return apiError(
          "Query parameter 'available' must be 'true' or 'false'.",
          400,
          "INVALID_FILTER"
        );
      }
    }

    // 6. Seller availability filter
    let sellerAvailable: boolean | undefined;
    const sellerAvailableParam = searchParams.get("sellerAvailable");
    if (sellerAvailableParam !== null && sellerAvailableParam !== undefined) {
      if (sellerAvailableParam === "true") sellerAvailable = true;
      else if (sellerAvailableParam === "false") sellerAvailable = false;
      else {
        return apiError(
          "Query parameter 'sellerAvailable' must be 'true' or 'false'.",
          400,
          "INVALID_FILTER"
        );
      }
    }

    const { dishes, pagination: meta } = await getPublicDishes({
      search: search || undefined,
      category: category || undefined,
      sellerId: sellerId || undefined,
      isAvailable,
      sellerAvailable,
      sortBy: sort.sortBy as "price" | "rating" | "name" | "createdAt",
      order: sort.order,
      page: pagination.page,
      limit: pagination.limit,
      skip: pagination.skip,
    });

    return apiPaginated(dishes, meta, 200);
  } catch (error: unknown) {
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      (error as { digest: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
    ) {
      throw error;
    }
    console.error("GET /api/dishes error:", error);
    return apiError("Failed to fetch dishes", 500, "DATABASE_ERROR");
  }
}

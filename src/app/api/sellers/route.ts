import { NextRequest } from "next/server";
import { getActiveSellers } from "@/services/sellerService";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import { sanitizeSearchString } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    let isAvailable: boolean | undefined;
    const availableParam =
      searchParams.get("available") || searchParams.get("isAvailable");
    if (availableParam !== null) {
      if (availableParam === "true") isAvailable = true;
      else if (availableParam === "false") isAvailable = false;
      else {
        return apiError(
          "Query parameter 'available' must be 'true' or 'false'.",
          400
        );
      }
    }

    const search = sanitizeSearchString(
      searchParams.get("search") || searchParams.get("q")
    );
    const cuisine = sanitizeSearchString(searchParams.get("cuisine"));

    const sellers = await getActiveSellers({
      isAvailable,
      search: search || undefined,
      cuisine: cuisine || undefined,
    });

    return apiSuccess(sellers, 200, { count: sellers.length });
  } catch (error: unknown) {
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      (error as { digest: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
    ) {
      throw error;
    }
    console.error("GET /api/sellers error:", error);
    return apiError("Failed to fetch seller profiles", 500, "DATABASE_ERROR");
  }
}

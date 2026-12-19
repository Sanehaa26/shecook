import { NextRequest } from "next/server";
import { getSellerById } from "@/services/sellerService";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import { isValidObjectId } from "@/lib/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: NextRequest,
  context: RouteContext
) {
  try {
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(
        "Invalid seller ID format. Expected a 24-character hexadecimal ObjectId.",
        400,
        "INVALID_ID"
      );
    }

    const seller = await getSellerById(id);

    if (!seller) {
      return apiError(
        `Seller profile with ID '${id}' was not found or is unavailable.`,
        404,
        "NOT_FOUND"
      );
    }

    return apiSuccess(seller, 200);
  } catch (error: unknown) {
    console.error("GET /api/sellers/[id] error:", error);
    return apiError(
      "Failed to retrieve seller profile",
      500,
      "DATABASE_ERROR"
    );
  }
}


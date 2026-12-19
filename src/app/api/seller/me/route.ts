import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError(
        "Seller profile not found for this user account.",
        404,
        "SELLER_NOT_FOUND"
      );
    }

    return apiSuccess({
      user: auth.context.user,
      seller: auth.context.seller,
    });
  } catch (error: unknown) {
    console.error("GET /api/seller/me error:", error);
    return apiError("Failed to fetch seller profile", 500);
  }
}


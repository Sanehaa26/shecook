import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if (!auth.success) {
      return auth.response;
    }

    return apiSuccess({
      user: auth.context.user,
      seller: auth.context.seller,
    });
  } catch (error: unknown) {
    console.error("GET /api/auth/me error:", error);
    return apiError("Failed to retrieve current user session", 500);
  }
}


import { NextRequest } from "next/server";
import { optionalAuthenticate } from "@/lib/auth/guard";
import {
  createOrders,
  OrderValidationError,
} from "@/services/orderService";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError(
        "Invalid request body. Expected JSON object with items, customer and paymentMethod.",
        400,
        "INVALID_REQUEST_BODY"
      );
    }

    // Determine if authenticated or guest
    const authContext = await optionalAuthenticate(request);

    const result = await createOrders({
      items: body.items,
      customer: body.customer,
      paymentMethod: body.paymentMethod,
      idempotencyKey: body.idempotencyKey,
      authenticatedUser: authContext?.user || null,
    });

    const response = apiSuccess(result, 201);

    if (result.guestToken) {
      // Store guest tracking credential in a secure HttpOnly cookie
      response.cookies.set({
        name: "shecook_guest_token",
        value: result.guestToken,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7, // 7 days
      });
    }

    return response;
  } catch (error: unknown) {
    if (error instanceof OrderValidationError) {
      return apiError(error.message, error.statusCode, error.code);
    }

    // Check Next.js prerender bailout if any
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      (error as { digest: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
    ) {
      throw error;
    }

    console.error("POST /api/orders error:", error);
    return apiError(
      "Failed to process and create orders. Please try again.",
      500,
      "ORDER_CREATION_FAILED"
    );
  }
}


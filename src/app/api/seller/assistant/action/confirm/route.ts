import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import {
  confirmAndExecuteAction,
  ActionExecutionError,
} from "@/services/actionExecutionService";

/**
 * POST /api/seller/assistant/action/confirm
 *
 * Authenticated seller endpoint for confirming and executing a pending assistant action.
 * Atomically transitions pending action to confirmed and executes the verified MongoDB mutation.
 *
 * Request Body:
 *  - actionId: string (required)
 */
export async function POST(request: NextRequest) {
  try {
    // 1. Role-based Authentication (Strict Seller Only)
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

    // 2. Parse & Validate Payload
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid JSON request body.", 400, "INVALID_REQUEST_BODY");
    }

    const actionId = typeof body.actionId === "string" ? body.actionId.trim() : "";
    if (!actionId) {
      return apiError("Action ID is required.", 400, "ACTION_ID_REQUIRED");
    }

    const language = typeof body.language === "string" ? body.language.trim() : undefined;

    // 3. Confirm and Execute the Pending Action
    // Seller identity is strictly derived from the authenticated backend session!
    const result = await confirmAndExecuteAction({
      actionId,
      sellerId: auth.context.seller.id,
      language,
    });

    return apiSuccess(result);
  } catch (error: unknown) {
    if (error instanceof ActionExecutionError) {
      return apiError(error.message, error.statusCode, error.code);
    }

    console.error("POST /api/seller/assistant/action/confirm error:", error);
    const msg = error instanceof Error ? error.message : "Internal server error";
    return apiError(`Failed to execute action: ${msg}`, 500, "ACTION_EXECUTION_FAILED");
  }
}


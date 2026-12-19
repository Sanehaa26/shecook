import { NextRequest } from "next/server";
import { optionalAuthenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import {
  processSimulatedOrderPayment,
  processSimulatedGroupPayment,
  PaymentSimulationError,
  SimulatedPaymentOutcome,
  normalizePaymentChannel,
} from "@/services/mockPaymentService";

/**
 * POST /api/payments/simulate
 * Simulates online payment completion, failure, or cancellation for demo purposes.
 *
 * Payload:
 * {
 *   orderId?: string;           // Mongo ObjectId or orderNumber
 *   checkoutGroupId?: string;   // Alternative: pay all orders in a checkout session
 *   outcome: "success" | "failure" | "cancel";
 *   guestToken?: string;        // Required for unauthenticated guest orders
 * }
 */
export async function POST(request: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return apiError("Invalid JSON request body.", 400, "INVALID_JSON");
    }

    const targetOrderId = (body.orderId || body.orderIdentifier) as string | undefined;
    const { checkoutGroupId, outcome, guestToken, paymentChannel } = body;
    const normalizedChannel = normalizePaymentChannel(
      typeof paymentChannel === "string" ? paymentChannel : undefined
    );

    if (!outcome || typeof outcome !== "string" || !["success", "failure", "cancel"].includes(outcome)) {
      return apiError(
        "Invalid or missing outcome parameter. Must be 'success', 'failure', or 'cancel'.",
        400,
        "INVALID_OUTCOME"
      );
    }

    if (!targetOrderId && !checkoutGroupId) {
      return apiError(
        "Either 'orderId' or 'checkoutGroupId' must be provided.",
        400,
        "MISSING_TARGET_IDENTIFIER"
      );
    }

    const auth = await optionalAuthenticate(request);
    const authenticatedUserId = auth ? auth.user.id : null;
    const isAdmin = auth ? auth.user.role === "admin" : false;
    const token = typeof guestToken === "string" ? guestToken.trim() : null;

    if (targetOrderId && typeof targetOrderId === "string") {
      const result = await processSimulatedOrderPayment({
        orderIdentifier: targetOrderId.trim(),
        outcome: outcome as SimulatedPaymentOutcome,
        paymentChannel: normalizedChannel,
        authenticatedUserId,
        isAdmin,
        guestToken: token,
      });
      return apiSuccess(result, result.success ? 200 : 200);
    }

    if (checkoutGroupId && typeof checkoutGroupId === "string") {
      const result = await processSimulatedGroupPayment({
        checkoutGroupId: checkoutGroupId.trim(),
        outcome: outcome as SimulatedPaymentOutcome,
        paymentChannel: normalizedChannel,
        authenticatedUserId,
        isAdmin,
        guestToken: token,
      });
      return apiSuccess(result, 200);
    }

    return apiError("Invalid request parameters.", 400, "BAD_REQUEST");
  } catch (err: unknown) {
    if (err instanceof PaymentSimulationError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    console.error("Payment simulation unexpected error:", err);
    return apiError("An error occurred while simulating payment.", 500, "SIMULATION_INTERNAL_ERROR");
  }
}


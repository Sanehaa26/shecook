import crypto from "crypto";
import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Order } from "@/models/Order";
import "@/models/Seller";
import { optionalAuthenticate } from "@/lib/auth/guard";
import { isValidObjectId } from "@/lib/validation";
import { apiSuccess, apiError } from "@/lib/apiResponse";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    if (!id || typeof id !== "string") {
      return apiError("Missing order identifier.", 400, "MISSING_ID");
    }

    await connectDB();

    let orderQuery: Record<string, unknown>;
    if (isValidObjectId(id)) {
      orderQuery = { _id: id };
    } else {
      orderQuery = { orderNumber: id.trim() };
    }

    const order = await Order.findOne(orderQuery);
    if (!order) {
      return apiError("Order not found.", 404, "ORDER_NOT_FOUND");
    }

    // Check authorization: Authenticated user OR Guest tracking token
    const auth = await optionalAuthenticate(request);
    const body = await request.json().catch(() => null);

    const tokenFromHeader = request.headers.get("x-guest-token");
    const tokenFromCookie = request.cookies.get("shecook_guest_token")?.value;
    const tokenFromBody = body?.guestToken;
    const tokenFromQuery = request.nextUrl.searchParams.get("token") || request.nextUrl.searchParams.get("guestToken");

    const providedToken = tokenFromBody || tokenFromHeader || tokenFromCookie || tokenFromQuery;

    let isAuthorized = false;

    if (auth?.user) {
      // Check if user is the customer who placed the order or an admin
      if (auth.user.role === "admin" || (order.customerId && String(order.customerId) === auth.user.id)) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized && providedToken && order.guestTokenHash) {
      const hashedToken = crypto.createHash("sha256").update(providedToken.trim()).digest("hex");
      if (hashedToken === order.guestTokenHash) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return apiError(
        "You are not authorized to cancel this order. A valid session or tracking token is required.",
        403,
        "UNAUTHORIZED_ORDER_CANCELLATION"
      );
    }

    // Cancellation restrictions
    if (order.orderStatus === "cancelled") {
      return apiError("This order is already cancelled.", 400, "ORDER_ALREADY_CANCELLED");
    }

    if (order.orderStatus === "delivered") {
      return apiError("Delivered orders cannot be cancelled.", 400, "ORDER_DELIVERED");
    }

    if (order.orderStatus === "preparing") {
      return apiError(
        "Order cannot be cancelled because the chef has already started cooking.",
        400,
        "ORDER_PREPARATION_STARTED"
      );
    }

    if (order.orderStatus === "ready" || order.orderStatus === "out_for_delivery") {
      return apiError(
        "Order cannot be cancelled once it is packed or out for delivery.",
        400,
        "ORDER_DISPATCHED"
      );
    }

    if (order.orderStatus !== "pending" && order.orderStatus !== "confirmed") {
      return apiError(
        `Order cannot be cancelled in '${order.orderStatus}' status.`,
        400,
        "INVALID_CANCELLATION_STATUS"
      );
    }

    // Apply cancellation
    const prevStatus = order.orderStatus;
    order.orderStatus = "cancelled";

    if (!order.statusHistory) {
      order.statusHistory = [];
    }
    const actorRole = auth?.user?.role === "admin" ? "admin" : "customer";
    const actorName = auth?.user?.name || order.deliveryDetails?.customerName || "Customer";
    order.statusHistory.push({
      previousStatus: prevStatus,
      newStatus: "cancelled",
      timestamp: new Date(),
      actorRole,
      actorName,
      reason: body?.reason || "Cancelled by customer before preparation",
    });

    // Maintain payment status consistency
    if (order.paymentMethod === "ONLINE" && order.paymentStatus === "paid") {
      order.paymentStatus = "refunded";
      order.paymentFailureReason = "Simulated demo refund - cancelled by customer before food preparation.";
    }

    await order.save();

    return apiSuccess({
      id: order._id.toString(),
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      totalAmount: order.totalAmount,
      updatedAt: order.updatedAt,
      message: "Order successfully cancelled.",
      refundNotice:
        order.paymentMethod === "ONLINE"
          ? "Demo Payment Mode: This was a simulated transaction. No real money was charged or transferred."
          : null,
    });
  } catch (error: unknown) {
    console.error("POST /api/orders/[id]/cancel error:", error);
    return apiError("Failed to cancel order.", 500, "ORDER_CANCELLATION_FAILED");
  }
}


import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Order, IOrder, OrderStatus } from "@/models/Order";
import "@/models/User";
import "@/models/Seller";
import { authenticate } from "@/lib/auth/guard";
import { isValidObjectId } from "@/lib/validation";
import { apiSuccess, apiError } from "@/lib/apiResponse";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

/**
 * GET /api/admin/orders/[id]
 * Fetch full order details for authorized administrators
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const { id } = await params;
    if (!id || typeof id !== "string") {
      return apiError("Missing order identifier.", 400, "MISSING_ID");
    }

    await connectDB();

    const query: Record<string, unknown> = isValidObjectId(id)
      ? { _id: id }
      : { orderNumber: id.trim() };

    const order = await Order.findOne(query)
      .populate({
        path: "sellerId",
        select: "displayName publicLocation cuisineTypes isAvailable averageRating",
      })
      .populate({
        path: "customerId",
        select: "name email phone accountStatus",
      })
      .lean<IOrder | null>();

    if (!order) {
      return apiError("Order not found.", 404, "ORDER_NOT_FOUND");
    }

    return apiSuccess(order);
  } catch (error: unknown) {
    console.error("GET /api/admin/orders/[id] error:", error);
    return apiError("Failed to fetch order details.", 500, "ADMIN_ORDER_FETCH_FAILED");
  }
}

/**
 * PATCH /api/admin/orders/[id]
 * Administrator order management:
 * - Cancel orders when permitted by business rules with recorded reason
 * - Audit status history recording
 * - Protection against arbitrary price edits and online payment tampering
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const { id } = await params;
    if (!id || typeof id !== "string") {
      return apiError("Missing order identifier.", 400, "MISSING_ID");
    }

    await connectDB();

    const query: Record<string, unknown> = isValidObjectId(id)
      ? { _id: id }
      : { orderNumber: id.trim() };

    const order = await Order.findOne(query);
    if (!order) {
      return apiError("Order not found.", 404, "ORDER_NOT_FOUND");
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400, "INVALID_BODY");
    }

    // 1. Protection against arbitrary price/amount edits
    if (
      body.items !== undefined ||
      body.subtotal !== undefined ||
      body.deliveryFee !== undefined ||
      body.totalAmount !== undefined
    ) {
      return apiError(
        "Arbitrary price or amount modifications are strictly prohibited on placed orders.",
        400,
        "PRICE_EDIT_PROHIBITED"
      );
    }

    // 2. Protection against arbitrary online payment marking
    if (order.paymentMethod === "ONLINE" && body.paymentStatus === "paid") {
      return apiError(
        "Online payments cannot be manually altered to paid without verified gateway collection.",
        400,
        "ONLINE_PAYMENT_TAMPER_PROHIBITED"
      );
    }

    let hasChanges = false;
    const adminName = auth.context.user.name || "Administrator";

    // 3. Admin Cancellation
    const isCancelAction =
      body.action === "cancel" ||
      (body.orderStatus !== undefined && String(body.orderStatus).trim().toLowerCase() === "cancelled");

    if (isCancelAction) {
      if (order.orderStatus === "cancelled") {
        return apiError("This order is already cancelled.", 400, "ORDER_ALREADY_CANCELLED");
      }

      if (order.orderStatus === "delivered") {
        return apiError(
          "Delivered orders cannot be cancelled by administrator.",
          400,
          "ORDER_ALREADY_DELIVERED"
        );
      }

      const cancellationReason = body.reason ? String(body.reason).trim() : "";
      if (!cancellationReason || cancellationReason.length < 3) {
        return apiError(
          "A valid cancellation reason (at least 3 characters) is required for admin order cancellation.",
          400,
          "REASON_REQUIRED"
        );
      }

      const prevStatus = order.orderStatus;
      order.orderStatus = "cancelled";

      // If online order was paid, set payment status to refunded
      if (order.paymentMethod === "ONLINE" && order.paymentStatus === "paid") {
        order.paymentStatus = "refunded";
        order.paymentFailureReason = `Simulated demo refund - cancelled by admin (${adminName}): ${cancellationReason}`;
      }

      if (!order.statusHistory) {
        order.statusHistory = [];
      }

      order.statusHistory.push({
        previousStatus: prevStatus,
        newStatus: "cancelled",
        timestamp: new Date(),
        actorRole: "admin",
        actorName: adminName,
        reason: cancellationReason,
      });

      order.markModified("statusHistory");
      hasChanges = true;
    } else if (body.orderStatus !== undefined) {
      // 4. Other status transitions
      const nextStatus = String(body.orderStatus).trim().toLowerCase() as OrderStatus;
      if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
        return apiError(
          `Invalid order status '${body.orderStatus}'. Allowed: ${VALID_ORDER_STATUSES.join(", ")}`,
          400,
          "INVALID_ORDER_STATUS"
        );
      }

      if (nextStatus !== order.orderStatus) {
        if (order.orderStatus === "delivered" || order.orderStatus === "cancelled") {
          return apiError(
            `Cannot transition order from terminal status '${order.orderStatus}'.`,
            400,
            "TERMINAL_STATUS_IMMUTABLE"
          );
        }

        const reason = body.reason ? String(body.reason).trim() : `Status updated by admin to ${nextStatus}`;
        const prevStatus = order.orderStatus;
        order.orderStatus = nextStatus;

        if (!order.statusHistory) {
          order.statusHistory = [];
        }

        order.statusHistory.push({
          previousStatus: prevStatus,
          newStatus: nextStatus,
          timestamp: new Date(),
          actorRole: "admin",
          actorName: adminName,
          reason,
        });

        order.markModified("statusHistory");
        hasChanges = true;
      }
    }

    // 5. COD Cash Collection update (if COD order)
    if (order.paymentMethod === "COD" && body.paymentStatus !== undefined) {
      const pStatus = String(body.paymentStatus).trim().toLowerCase();
      if (pStatus === "paid" || pStatus === "pending") {
        if (order.orderStatus === "cancelled" && pStatus === "paid") {
          return apiError("Cannot mark payment as paid on a cancelled order.", 400, "ORDER_ALREADY_CANCELLED");
        }

        if (order.paymentStatus !== pStatus) {
          order.paymentStatus = pStatus as "paid" | "pending";
          order.paidAt = pStatus === "paid" ? new Date() : null;
          hasChanges = true;
        }
      }
    }

    if (!hasChanges) {
      return apiError("No valid changes provided or order is already in the requested state.", 400, "NO_CHANGES");
    }

    await order.save();

    const populatedOrder = await Order.findById(order._id)
      .populate({
        path: "sellerId",
        select: "displayName publicLocation cuisineTypes",
      })
      .populate({
        path: "customerId",
        select: "name email phone",
      })
      .lean();

    return apiSuccess({
      order: populatedOrder,
      message: `Order ${order.orderNumber} updated successfully.`,
    });
  } catch (error: unknown) {
    console.error("PATCH /api/admin/orders/[id] error:", error);
    return apiError("Failed to update order.", 500, "ADMIN_ORDER_UPDATE_FAILED");
  }
}

import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Order, IOrder, OrderStatus } from "@/models/Order";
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

// Permitted lifecycle state machine transitions for food seller
const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: [], // Terminal state
  cancelled: [], // Terminal state
};

/**
 * Format order into standard response payload
 */
function sanitizeSellerOrder(order: IOrder) {
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    checkoutGroupId: order.checkoutGroupId || null,
    orderStatus: order.orderStatus,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentReference: order.paymentReference || null,
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    paymentFailureReason: order.paymentFailureReason || null,
    isDemoPayment: Boolean(order.isDemoPayment),
    items: order.items.map((i) => ({
      dishId: i.dishId.toString(),
      dishName: i.dishNameSnapshot,
      price: i.priceSnapshot,
      portionSize: i.portionSizeSnapshot,
      quantity: i.quantity,
      itemTotal: i.itemTotal,
    })),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    totalAmount: order.totalAmount,
    deliveryDetails: {
      customerName: order.deliveryDetails?.customerName || "Customer",
      customerPhone: order.deliveryDetails?.customerPhone || "",
      deliveryAddress: order.deliveryDetails?.deliveryAddress || "",
      locality: order.deliveryDetails?.locality || "",
      city: order.deliveryDetails?.city || "",
      pincode: order.deliveryDetails?.pincode || "",
      landmark: order.deliveryDetails?.landmark || "",
    },
    customerName: order.deliveryDetails?.customerName || "Customer",
    customerPhone: order.deliveryDetails?.customerPhone || "",
    deliveryAddress: order.deliveryDetails?.deliveryAddress || "",
    customerNote: order.customerNote || "",
    statusHistory: order.statusHistory || [],
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

/**
 * GET /api/seller/orders/[id]
 * Fetch single order for authenticated seller
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found.", 404, "SELLER_NOT_FOUND");
    }

    const { id } = await params;
    await connectDB();

    const query: Record<string, unknown> = {
      sellerId: auth.context.seller.id,
    };

    if (isValidObjectId(id)) {
      query._id = id;
    } else {
      query.orderNumber = id.trim();
    }

    const order = await Order.findOne(query).lean<IOrder | null>();
    if (!order) {
      return apiError(
        "Order not found or does not belong to your kitchen.",
        404,
        "ORDER_NOT_FOUND"
      );
    }

    return apiSuccess(sanitizeSellerOrder(order));
  } catch (error: unknown) {
    console.error("GET /api/seller/orders/[id] error:", error);
    return apiError("Failed to fetch order.", 500, "SELLER_ORDER_FETCH_FAILED");
  }
}

/**
 * PATCH /api/seller/orders/[id]
 * Updates order status or records COD cash collection.
 * Enforces strict state transitions, seller kitchen isolation, and online payment rules.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found.", 404, "SELLER_NOT_FOUND");
    }

    const { id } = await params;
    await connectDB();

    const query: Record<string, unknown> = {
      sellerId: auth.context.seller.id,
    };

    if (isValidObjectId(id)) {
      query._id = id;
    } else {
      query.orderNumber = id.trim();
    }

    const order = await Order.findOne(query);
    if (!order) {
      return apiError(
        "Order not found or does not belong to your kitchen.",
        404,
        "ORDER_NOT_FOUND"
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400, "INVALID_BODY");
    }

    let hasChanges = false;

    // 1. Online Payment Protection
    // Sellers CANNOT alter payment status for Online orders. That is controlled solely by payment simulator.
    if (order.paymentMethod === "ONLINE") {
      if (body.paymentStatus !== undefined || body.collectCash !== undefined) {
        return apiError(
          "Sellers cannot manually alter payment status for online orders.",
          400,
          "SELLER_CANNOT_MODIFY_ONLINE_PAYMENT"
        );
      }
    }

    // 2. Order Status Transition Validation
    if (body.orderStatus !== undefined) {
      const nextStatus = String(body.orderStatus).trim().toLowerCase() as OrderStatus;

      if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
        return apiError(
          `Invalid order status '${body.orderStatus}'. Valid statuses are: ${VALID_ORDER_STATUSES.join(", ")}`,
          400,
          "INVALID_ORDER_STATUS"
        );
      }

      if (nextStatus !== order.orderStatus) {
        // Cannot change terminal states
        if (order.orderStatus === "delivered" || order.orderStatus === "cancelled") {
          return apiError(
            `Cannot modify order in terminal state '${order.orderStatus}'.`,
            400,
            "TERMINAL_ORDER_STATUS"
          );
        }

        // Validate allowed forward transition or cancellation
        const allowedTransitions = ALLOWED_STATUS_TRANSITIONS[order.orderStatus] || [];
        if (!allowedTransitions.includes(nextStatus)) {
          return apiError(
            `Invalid status transition from '${order.orderStatus}' to '${nextStatus}'. Permitted transitions: ${allowedTransitions.join(", ") || "none"}`,
            400,
            "INVALID_STATUS_TRANSITION"
          );
        }

        // Online payment rule: Cannot advance preparation on unpaid online order
        if (
          order.paymentMethod === "ONLINE" &&
          order.paymentStatus !== "paid" &&
          nextStatus !== "cancelled"
        ) {
          return apiError(
            "Online orders must be paid before they can be confirmed or prepared.",
            400,
            "ONLINE_ORDER_UNPAID"
          );
        }

        const prevStatus = order.orderStatus;
        order.orderStatus = nextStatus;
        if (!order.statusHistory) {
          order.statusHistory = [];
        }
        order.statusHistory.push({
          previousStatus: prevStatus,
          newStatus: nextStatus,
          timestamp: new Date(),
          actorRole: "seller",
          actorName: auth.context.seller.displayName || "Food Seller",
          reason: body.reason ? String(body.reason).trim() : `Kitchen status update: ${nextStatus}`,
        });
        hasChanges = true;
      }
    }

    // 3. Cash on Delivery (COD) Payment Collection
    if (order.paymentMethod === "COD") {
      const isCollectingCash =
        body.collectCash === true || body.paymentStatus === "paid";
      const isSettingPending =
        body.paymentStatus === "pending" || body.collectCash === false;

      if (isCollectingCash) {
        if (order.orderStatus === "cancelled") {
          return apiError(
            "Cannot collect cash on a cancelled order.",
            400,
            "ORDER_ALREADY_CANCELLED"
          );
        }
        if (order.paymentStatus !== "paid") {
          order.paymentStatus = "paid";
          order.paidAt = new Date();
          hasChanges = true;
        }
      } else if (isSettingPending && body.paymentStatus !== undefined) {
        if (order.paymentStatus !== "pending") {
          order.paymentStatus = "pending";
          order.paidAt = undefined;
          hasChanges = true;
        }
      } else if (
        body.paymentStatus !== undefined &&
        body.paymentStatus !== "paid" &&
        body.paymentStatus !== "pending"
      ) {
        return apiError(
          `Invalid payment status '${body.paymentStatus}' for COD order. Allowed: pending, paid.`,
          400,
          "INVALID_PAYMENT_STATUS"
        );
      }
    }

    if (!hasChanges && body.orderStatus === undefined && body.paymentStatus === undefined && body.collectCash === undefined) {
      return apiError(
        "No valid fields provided to update.",
        400,
        "NO_UPDATE_FIELDS"
      );
    }

    if (hasChanges) {
      await order.save();
    }

    return apiSuccess(sanitizeSellerOrder(order));
  } catch (error: unknown) {
    console.error("PATCH /api/seller/orders/[id] error:", error);
    return apiError("Failed to update order.", 500, "SELLER_ORDER_UPDATE_FAILED");
  }
}

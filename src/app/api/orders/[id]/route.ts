import crypto from "crypto";
import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Order, PaymentStatus, OrderStatus } from "@/models/Order";
import "@/models/Seller";
import { authenticate, optionalAuthenticate } from "@/lib/auth/guard";
import { isValidObjectId } from "@/lib/validation";
import { apiSuccess, apiError } from "@/lib/apiResponse";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/orders/[id]
 * Retrieves order details for tracking.
 * Supported lookups: MongoDB ObjectId or human-readable orderNumber (e.g. ORD-261105-XXXXXX).
 * Access Control:
 * - Authenticated customer: can only view their own orders.
 * - Authenticated seller: can view orders assigned to their kitchen.
 * - Authenticated admin: can view any order.
 * - Guest customer: must supply valid ?token= matching the stored guestTokenHash.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    if (!id || typeof id !== "string") {
      return apiError("Missing order identifier.", 400);
    }

    await connectDB();

    // Query by MongoDB ObjectId, orderNumber, or checkoutGroupId
    let orderQuery: Record<string, unknown>;
    if (isValidObjectId(id)) {
      orderQuery = { _id: id };
    } else {
      orderQuery = {
        $or: [{ orderNumber: id.trim() }, { checkoutGroupId: id.trim() }],
      };
    }

    const order = await Order.findOne(orderQuery)
      .populate<{ sellerId: { _id: string; displayName: string; publicLocation: string } }>({
        path: "sellerId",
        select: "displayName publicLocation",
      })
      .lean();

    if (!order) {
      return apiError("Order not found.", 404, "ORDER_NOT_FOUND");
    }

    // Access authorization check
    const auth = await optionalAuthenticate(request);
    const searchParams = request.nextUrl.searchParams;
    const queryToken = searchParams.get("token") || searchParams.get("guestToken");
    const headerToken = request.headers.get("x-guest-token");
    const cookieToken = request.cookies.get("shecook_guest_token")?.value;

    const tokenToCheck = queryToken || headerToken || cookieToken;

    let isAuthorized = false;

    if (auth) {
      const { user, seller } = auth;
      if (user.role === "admin") {
        isAuthorized = true;
      } else if (user.role === "seller" && seller) {
        if (order.sellerId && String(order.sellerId._id) === seller.id) {
          isAuthorized = true;
        }
      } else if (order.customerId && String(order.customerId) === user.id) {
        isAuthorized = true;
      }
    }

    // If not authorized through user session, check guest tracking token
    if (!isAuthorized && tokenToCheck && order.guestTokenHash) {
      const hashedToken = crypto.createHash("sha256").update(tokenToCheck.trim()).digest("hex");
      if (hashedToken === order.guestTokenHash) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      // Return 403/404 to protect customer privacy and prevent sequential ID enumeration
      return apiError(
        "You are not authorized to view this order. Guest orders require a valid tracking token.",
        403,
        "UNAUTHORIZED_ORDER_ACCESS"
      );
    }

    // Fetch sibling orders in the same checkout group for multi-seller checkout tracking
    const rawGroupOrders = order.checkoutGroupId
      ? await Order.find({ checkoutGroupId: order.checkoutGroupId })
          .sort({ createdAt: 1 })
          .populate<{ sellerId: { _id: string; displayName: string; publicLocation: string } }>({
            path: "sellerId",
            select: "displayName publicLocation",
          })
          .lean()
      : [order];

    const formatOrder = (o: typeof order) => {
      const sellerInfo = o.sellerId as unknown as {
        _id?: { toString(): string };
        displayName?: string;
        publicLocation?: string;
      };

      const canCancel = o.orderStatus === "pending" || o.orderStatus === "confirmed";

      return {
        id: o._id.toString(),
        orderNumber: o.orderNumber,
        checkoutGroupId: o.checkoutGroupId || null,
        seller: {
          id: sellerInfo?._id ? sellerInfo._id.toString() : String(o.sellerId),
          displayName: sellerInfo?.displayName || "Home Kitchen",
          publicLocation: sellerInfo?.publicLocation || "Local Kitchen",
        },
        items: o.items.map((i) => ({
          dishId: i.dishId.toString(),
          name: i.dishNameSnapshot,
          price: i.priceSnapshot,
          portionSize: i.portionSizeSnapshot,
          quantity: i.quantity,
          itemTotal: i.itemTotal,
        })),
        subtotal: o.subtotal,
        deliveryFee: o.deliveryFee,
        totalAmount: o.totalAmount,
        orderStatus: o.orderStatus,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        paymentReference: o.paymentReference || null,
        paidAt: o.paidAt ? o.paidAt.toISOString() : null,
        paymentFailureReason: o.paymentFailureReason || null,
        isDemoPayment: Boolean(o.isDemoPayment),
        deliveryDetails: o.deliveryDetails,
        customerNote: o.customerNote || "",
        isGuest: !Boolean(o.customerId),
        canCancel,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      };
    };

    const formattedOrder = formatOrder(order);
    const formattedGroupOrders = rawGroupOrders.map(formatOrder);

    return apiSuccess({
      ...formattedOrder,
      isMultiSellerCheckout: formattedGroupOrders.length > 1,
      groupOrders: formattedGroupOrders,
    });
  } catch (error: unknown) {
    console.error("GET /api/orders/[id] error:", error);
    return apiError("Failed to fetch order details.", 500);
  }
}

/**
 * PATCH /api/orders/[id]
 * Allows authorized sellers or admins to record COD cash collection and update order progress.
 * STRICT COD RULES:
 * - Customers CANNOT modify payment status (HTTP 403).
 * - Unauthenticated calls CANNOT modify payment status (HTTP 401).
 * - Sellers can only update orders for their own kitchen.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    if (!id || typeof id !== "string") {
      return apiError("Missing order identifier.", 400);
    }

    // Authenticate: Must be seller or admin
    const auth = await authenticate(request);
    if (!auth.success) {
      return auth.response;
    }

    const { user, seller } = auth.context;

    // Strict Rule: Customers cannot modify order or payment status
    if (user.role === "customer") {
      return apiError(
        "Customers are not permitted to modify order or payment status. COD payment collection must be recorded by the kitchen or delivery administrator.",
        403,
        "CUSTOMER_CANNOT_MODIFY_PAYMENT"
      );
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

    // If seller, verify kitchen ownership
    if (user.role === "seller") {
      if (!seller || order.sellerId.toString() !== seller.id) {
        return apiError(
          "You are not authorized to update orders for another home kitchen.",
          403,
          "FORBIDDEN_KITCHEN_ORDER"
        );
      }
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    // Optional paymentStatus update (e.g. recording COD collection as 'paid')
    if (body.paymentStatus !== undefined) {
      const allowedPaymentStatuses: PaymentStatus[] = ["pending", "paid", "failed", "refunded"];
      if (!allowedPaymentStatuses.includes(body.paymentStatus)) {
        return apiError(
          `Invalid payment status: ${body.paymentStatus}. Must be one of: ${allowedPaymentStatuses.join(", ")}`,
          400,
          "INVALID_PAYMENT_STATUS"
        );
      }
      order.paymentStatus = body.paymentStatus;
    }

    // Optional orderStatus update
    if (body.orderStatus !== undefined) {
      const allowedOrderStatuses: OrderStatus[] = [
        "pending",
        "confirmed",
        "preparing",
        "ready",
        "out_for_delivery",
        "delivered",
        "cancelled",
      ];
      if (!allowedOrderStatuses.includes(body.orderStatus)) {
        return apiError(
          `Invalid order status: ${body.orderStatus}. Must be one of: ${allowedOrderStatuses.join(", ")}`,
          400,
          "INVALID_ORDER_STATUS"
        );
      }
      order.orderStatus = body.orderStatus;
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
    });
  } catch (error: unknown) {
    console.error("PATCH /api/orders/[id] error:", error);
    return apiError("Failed to update order status.", 500);
  }
}

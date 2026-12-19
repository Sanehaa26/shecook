import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { authenticate } from "@/lib/auth/guard";
import { Order, OrderStatus } from "@/models/Order";
import "@/models/Seller";
import { apiSuccess, apiError } from "@/lib/apiResponse";

const ACTIVE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
];

const VALID_STATUS_FILTERS = [
  "all",
  "active",
  "delivered",
  "cancelled",
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
];

export async function GET(request: NextRequest) {
  try {
    // Authenticate: Must have a logged-in user session
    const auth = await authenticate(request);
    if (!auth.success) {
      return auth.response;
    }

    const { user } = auth.context;

    await connectDB();

    const searchParams = request.nextUrl.searchParams;
    const statusParam = searchParams.get("status")?.trim().toLowerCase();

    if (statusParam && !VALID_STATUS_FILTERS.includes(statusParam)) {
      return apiError(
        `Invalid status filter '${statusParam}'. Valid filters are: ${VALID_STATUS_FILTERS.join(", ")}`,
        400,
        "INVALID_STATUS_FILTER"
      );
    }

    // Fetch all orders strictly belonging to this authenticated user
    const allCustomerOrders = await Order.find({ customerId: user.id })
      .sort({ createdAt: -1 })
      .populate<{ sellerId: { _id: string; displayName: string; publicLocation: string } }>({
        path: "sellerId",
        select: "displayName publicLocation",
      })
      .lean();

    // Calculate status counts for filtering badges
    const statusCounts = {
      all: allCustomerOrders.length,
      active: 0,
      delivered: 0,
      cancelled: 0,
    };

    for (const o of allCustomerOrders) {
      if (ACTIVE_STATUSES.includes(o.orderStatus as OrderStatus)) {
        statusCounts.active++;
      } else if (o.orderStatus === "delivered") {
        statusCounts.delivered++;
      } else if (o.orderStatus === "cancelled") {
        statusCounts.cancelled++;
      }
    }

    // Apply filter
    let filteredOrders = allCustomerOrders;
    if (statusParam && statusParam !== "all") {
      if (statusParam === "active") {
        filteredOrders = allCustomerOrders.filter((o) =>
          ACTIVE_STATUSES.includes(o.orderStatus as OrderStatus)
        );
      } else {
        filteredOrders = allCustomerOrders.filter((o) => o.orderStatus === statusParam);
      }
    }

    const sanitizedOrders = filteredOrders.map((o) => {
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
        canCancel,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      };
    });

    return apiSuccess(sanitizedOrders, 200, {
      count: sanitizedOrders.length,
      statusCounts,
      activeFilter: statusParam || "all",
    });
  } catch (error: unknown) {
    console.error("GET /api/customer/orders error:", error);
    return apiError("Failed to fetch customer orders.", 500, "CUSTOMER_ORDERS_FETCH_FAILED");
  }
}

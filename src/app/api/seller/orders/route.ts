import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { authenticate } from "@/lib/auth/guard";
import { Order, IOrder, OrderStatus } from "@/models/Order";
import { apiSuccess, apiError } from "@/lib/apiResponse";

const VALID_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found.", 404, "SELLER_NOT_FOUND");
    }

    await connectDB();

    const searchParams = request.nextUrl.searchParams;
    const statusParam = searchParams.get("status")?.trim().toLowerCase();

    const filter: Record<string, unknown> = {
      sellerId: auth.context.seller.id,
    };

    if (statusParam && statusParam !== "all") {
      if (!VALID_STATUSES.includes(statusParam as OrderStatus)) {
        return apiError(
          `Invalid status filter '${statusParam}'. Valid statuses are: all, ${VALID_STATUSES.join(", ")}`,
          400,
          "INVALID_STATUS_FILTER"
        );
      }
      filter.orderStatus = statusParam;
    }

    // Fetch all orders for this seller
    const allSellerOrders = await Order.find({ sellerId: auth.context.seller.id })
      .sort({ createdAt: -1 })
      .lean<IOrder[]>();

    // Calculate status counts for filter badges
    const statusCounts: Record<string, number> = {
      all: allSellerOrders.length,
      pending: 0,
      confirmed: 0,
      preparing: 0,
      ready: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled: 0,
    };

    for (const o of allSellerOrders) {
      if (statusCounts[o.orderStatus] !== undefined) {
        statusCounts[o.orderStatus]++;
      }
    }

    // Calculate total revenue from non-cancelled orders
    const totalRevenue = allSellerOrders
      .filter((o) => o.orderStatus !== "cancelled")
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    // Apply filter if specified
    const filteredOrders = statusParam && statusParam !== "all"
      ? allSellerOrders.filter((o) => o.orderStatus === statusParam)
      : allSellerOrders;

    const sanitizedOrders = filteredOrders.map((o) => ({
      id: o._id.toString(),
      orderNumber: o.orderNumber,
      checkoutGroupId: o.checkoutGroupId || null,
      orderStatus: o.orderStatus,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      paymentReference: o.paymentReference || null,
      paidAt: o.paidAt ? o.paidAt.toISOString() : null,
      paymentFailureReason: o.paymentFailureReason || null,
      isDemoPayment: Boolean(o.isDemoPayment),
      items: o.items.map((item) => ({
        dishId: item.dishId.toString(),
        dishName: item.dishNameSnapshot,
        price: item.priceSnapshot,
        portionSize: item.portionSizeSnapshot,
        quantity: item.quantity,
        itemTotal: item.itemTotal,
      })),
      subtotal: o.subtotal,
      deliveryFee: o.deliveryFee,
      totalAmount: o.totalAmount,
      deliveryDetails: {
        customerName: o.deliveryDetails?.customerName || "Customer",
        customerPhone: o.deliveryDetails?.customerPhone || "",
        deliveryAddress: o.deliveryDetails?.deliveryAddress || "",
        locality: o.deliveryDetails?.locality || "",
        city: o.deliveryDetails?.city || "",
        pincode: o.deliveryDetails?.pincode || "",
        landmark: o.deliveryDetails?.landmark || "",
      },
      customerName: o.deliveryDetails?.customerName || "Customer",
      customerPhone: o.deliveryDetails?.customerPhone || "",
      deliveryAddress: o.deliveryDetails?.deliveryAddress || "",
      customerNote: o.customerNote || "",
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    }));

    return apiSuccess(sanitizedOrders, 200, {
      count: sanitizedOrders.length,
      statusCounts,
      totalRevenue,
      activeFilter: statusParam || "all",
    });
  } catch (error: unknown) {
    console.error("GET /api/seller/orders error:", error);
    return apiError("Failed to fetch seller orders.", 500, "SELLER_ORDERS_FETCH_FAILED");
  }
}

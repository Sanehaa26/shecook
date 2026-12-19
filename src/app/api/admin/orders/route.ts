import { NextRequest } from "next/server";
import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { authenticate } from "@/lib/auth/guard";
import { Order, OrderStatus, PaymentMethod, PaymentStatus } from "@/models/Order";
import "@/models/User";
import "@/models/Seller";
import { apiPaginated, apiError } from "@/lib/apiResponse";
import { isValidObjectId } from "@/lib/validation";

const VALID_ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

const VALID_PAYMENT_METHODS: PaymentMethod[] = ["COD", "ONLINE"];
const VALID_PAYMENT_STATUSES: PaymentStatus[] = ["pending", "paid", "failed", "refunded"];

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    await connectDB();

    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get("search")?.trim() || "";
    const sellerId = searchParams.get("sellerId")?.trim() || "";
    const orderStatus = searchParams.get("orderStatus")?.trim().toLowerCase() || "";
    const paymentMethod = searchParams.get("paymentMethod")?.trim().toUpperCase() || "";
    const paymentStatus = searchParams.get("paymentStatus")?.trim().toLowerCase() || "";
    const startDate = searchParams.get("startDate")?.trim() || "";
    const endDate = searchParams.get("endDate")?.trim() || "";

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "10", 10) || 10));

    // Construct filter query
    const filter: Record<string, unknown> = {};

    if (search) {
      const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { orderNumber: { $regex: safeSearch, $options: "i" } },
        { "deliveryDetails.customerName": { $regex: safeSearch, $options: "i" } },
        { "deliveryDetails.customerPhone": { $regex: safeSearch, $options: "i" } },
      ];
    }

    if (sellerId && isValidObjectId(sellerId)) {
      filter.sellerId = new Types.ObjectId(sellerId);
    }

    if (orderStatus && orderStatus !== "all") {
      if (VALID_ORDER_STATUSES.includes(orderStatus as OrderStatus)) {
        filter.orderStatus = orderStatus as OrderStatus;
      }
    }

    if (paymentMethod && paymentMethod !== "all") {
      if (VALID_PAYMENT_METHODS.includes(paymentMethod as PaymentMethod)) {
        filter.paymentMethod = paymentMethod as PaymentMethod;
      }
    }

    if (paymentStatus && paymentStatus !== "all") {
      if (VALID_PAYMENT_STATUSES.includes(paymentStatus as PaymentStatus)) {
        filter.paymentStatus = paymentStatus as PaymentStatus;
      }
    }

    if (startDate || endDate) {
      const dateFilter: Record<string, Date> = {};
      if (startDate) {
        const start = new Date(startDate);
        if (!isNaN(start.getTime())) {
          dateFilter.$gte = start;
        }
      }
      if (endDate) {
        const end = new Date(endDate);
        if (!isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
          dateFilter.$lte = end;
        }
      }
      if (Object.keys(dateFilter).length > 0) {
        filter.createdAt = dateFilter;
      }
    }

    // Calculate real database-backed overview statistics across the entire Order collection
    const [
      totalOrders,
      pendingOrders,
      confirmedOrders,
      preparingOrders,
      readyOrders,
      outForDeliveryOrders,
      deliveredOrders,
      cancelledOrders,
      codOrders,
      onlineOrders,
      paidPaymentsCount,
      pendingPaymentsCount,
      failedPaymentsCount,
      refundedPaymentsCount,
      filteredCount,
      demoVolumeResult,
    ] = await Promise.all([
      Order.countDocuments(),
      Order.countDocuments({ orderStatus: "pending" }),
      Order.countDocuments({ orderStatus: "confirmed" }),
      Order.countDocuments({ orderStatus: "preparing" }),
      Order.countDocuments({ orderStatus: "ready" }),
      Order.countDocuments({ orderStatus: "out_for_delivery" }),
      Order.countDocuments({ orderStatus: "delivered" }),
      Order.countDocuments({ orderStatus: "cancelled" }),
      Order.countDocuments({ paymentMethod: "COD" }),
      Order.countDocuments({ paymentMethod: "ONLINE" }),
      Order.countDocuments({ paymentStatus: "paid" }),
      Order.countDocuments({ paymentStatus: "pending" }),
      Order.countDocuments({ paymentStatus: "failed" }),
      Order.countDocuments({ paymentStatus: "refunded" }),
      Order.countDocuments(filter),
      Order.aggregate([
        { $match: { paymentStatus: "paid" } },
        { $group: { _id: null, total: { $sum: "$totalAmount" } } },
      ]),
    ]);

    const simulatedDemoVolume =
      demoVolumeResult && demoVolumeResult.length > 0 && demoVolumeResult[0].total
        ? Number(demoVolumeResult[0].total)
        : 0;

    const totalPages = Math.ceil(filteredCount / limit) || 1;
    const skip = (page - 1) * limit;

    const orders = await Order.find(filter)
      .populate({
        path: "sellerId",
        select: "displayName publicLocation cuisineTypes",
      })
      .populate({
        path: "customerId",
        select: "name email phone",
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const overviewStats = {
      totalOrders,
      pendingOrders,
      confirmedOrders,
      preparingOrders,
      readyOrders,
      outForDeliveryOrders,
      deliveredOrders,
      cancelledOrders,
      codOrders,
      onlineOrders,
      paidPaymentsCount,
      pendingPaymentsCount,
      failedPaymentsCount,
      refundedPaymentsCount,
      simulatedDemoVolume,
      isSimulatedVolumeOnly: true,
    };

    const paginationMeta = {
      total: filteredCount,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    };

    return apiPaginated(orders, paginationMeta, 200, { stats: overviewStats });
  } catch (error: unknown) {
    console.error("GET /api/admin/orders error:", error);
    return apiError("Failed to fetch admin orders", 500);
  }
}

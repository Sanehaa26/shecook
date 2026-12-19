import { NextRequest } from "next/server";
import { Types } from "mongoose";
import { authenticate } from "@/lib/auth/guard";
import { connectDB } from "@/lib/mongodb";
import { Review } from "@/models/Review";
import { User } from "@/models/User";
import { Dish } from "@/models/Dish";
import "@/models/Seller";
import "@/models/Order";
import { apiPaginated, apiError } from "@/lib/apiResponse";
import { parsePaginationParams, isValidObjectId } from "@/lib/validation";
import { getAdminReviewStats } from "@/services/reviewService";

interface PopulatedDoc {
  _id: Types.ObjectId;
  rating: number;
  comment?: string;
  isVerifiedPurchase: boolean;
  reviewStatus: "pending" | "published" | "hidden";
  customerId?: {
    _id: Types.ObjectId;
    name: string;
    email: string;
  } | null;
  sellerId?: {
    _id: Types.ObjectId;
    displayName: string;
    publicLocation: string;
  } | null;
  dishId?: {
    _id: Types.ObjectId;
    name: string;
    price: number;
    portionSize?: string;
    imageUrl?: string;
  } | null;
  orderId?: {
    _id: Types.ObjectId;
    orderNumber: string;
    orderStatus: string;
    paymentStatus: string;
    createdAt?: Date;
  } | null;
  moderatedBy?: {
    _id: Types.ObjectId;
    name: string;
    email: string;
  } | null;
  moderatedAt?: Date | null;
  moderationNote?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * GET /api/admin/reviews
 * Retrieves reviews for admin moderation with multi-criteria filtering, pagination,
 * and comprehensive review statistics calculated directly from MongoDB.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    await connectDB();

    const searchParams = request.nextUrl.searchParams;
    const statusParam = searchParams.get("status") || "all";
    const ratingParam = searchParams.get("rating") || "all";
    const sellerIdParam = searchParams.get("sellerId") || "";
    const dishIdParam = searchParams.get("dishId") || "";
    const searchParam = searchParams.get("search")?.trim() || "";

    const { page, limit, skip, error: paginationError } = parsePaginationParams(
      searchParams,
      10,
      50
    );

    if (paginationError) {
      return apiError(paginationError, 400, "INVALID_PAGINATION");
    }

    // Build filter query
    const filter: Record<string, unknown> = {};

    if (statusParam !== "all" && ["pending", "published", "hidden"].includes(statusParam)) {
      filter.reviewStatus = statusParam;
    }

    if (ratingParam !== "all") {
      const parsedRating = Number(ratingParam);
      if (!Number.isNaN(parsedRating) && parsedRating >= 1 && parsedRating <= 5) {
        filter.rating = parsedRating;
      }
    }

    if (sellerIdParam && isValidObjectId(sellerIdParam)) {
      filter.sellerId = new Types.ObjectId(sellerIdParam);
    }

    if (dishIdParam && isValidObjectId(dishIdParam)) {
      filter.dishId = new Types.ObjectId(dishIdParam);
    }

    // Text search matching customer, dish, or comment
    if (searchParam) {
      const searchRegex = new RegExp(searchParam.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const [matchedUsers, matchedDishes] = await Promise.all([
        User.find({
          $or: [{ name: searchRegex }, { email: searchRegex }],
        }).select("_id").lean(),
        Dish.find({
          name: searchRegex,
        }).select("_id").lean(),
      ]);

      const userIds = matchedUsers.map((u) => u._id);
      const dishIds = matchedDishes.map((d) => d._id);

      filter.$or = [
        { comment: searchRegex },
        ...(userIds.length > 0 ? [{ customerId: { $in: userIds } }] : []),
        ...(dishIds.length > 0 ? [{ dishId: { $in: dishIds } }] : []),
      ];
    }

    // Parallel fetch: statistics, total count matching filter, paginated items
    const [stats, totalMatching, rawReviews] = await Promise.all([
      getAdminReviewStats(),
      Review.countDocuments(filter),
      Review.find(filter)
        .populate("customerId", "name email")
        .populate("sellerId", "displayName publicLocation")
        .populate("dishId", "name price portionSize imageUrl")
        .populate("orderId", "orderNumber orderStatus paymentStatus createdAt")
        .populate("moderatedBy", "name email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const reviews = rawReviews as unknown as PopulatedDoc[];
    const totalPages = Math.ceil(totalMatching / limit) || 1;

    const items = reviews.map((r) => ({
      id: r._id.toString(),
      rating: r.rating,
      comment: r.comment || "",
      isVerifiedPurchase: r.isVerifiedPurchase,
      reviewStatus: r.reviewStatus,
      customer: {
        id: r.customerId?._id?.toString() || "",
        name: r.customerId?.name || "Customer",
        email: r.customerId?.email || "",
      },
      seller: {
        id: r.sellerId?._id?.toString() || "",
        displayName: r.sellerId?.displayName || "Home Kitchen",
        publicLocation: r.sellerId?.publicLocation || "",
      },
      dish: {
        id: r.dishId?._id?.toString() || "",
        name: r.dishId?.name || "Dish",
        price: r.dishId?.price || 0,
        portionSize: r.dishId?.portionSize || "",
        imageUrl: r.dishId?.imageUrl || "",
      },
      order: {
        id: r.orderId?._id?.toString() || "",
        orderNumber: r.orderId?.orderNumber || "Unknown",
        orderStatus: r.orderId?.orderStatus || "unknown",
        paymentStatus: r.orderId?.paymentStatus || "unknown",
        createdAt: r.orderId?.createdAt || null,
      },
      moderation: {
        moderatedBy: r.moderatedBy?.name || null,
        moderatedAt: r.moderatedAt || null,
        moderationNote: r.moderationNote || null,
      },
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    return apiPaginated(
      items,
      {
        total: totalMatching,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      200,
      { stats }
    );
  } catch (error: unknown) {
    console.error("GET /api/admin/reviews error:", error);
    return apiError("Failed to fetch admin reviews", 500);
  }
}

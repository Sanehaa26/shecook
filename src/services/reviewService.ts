import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { Review, IReview, ReviewStatus } from "@/models/Review";
import { Order, IOrder, IOrderItem } from "@/models/Order";
import { Dish, IDish } from "@/models/Dish";
import { Seller } from "@/models/Seller";
import { isValidObjectId } from "@/lib/validation";
import {
  calculateDishRating,
  calculateSellerRating,
  recalculateRatingsForReview,
  syncAllDatabaseRatings,
} from "./ratingService";

export {
  calculateDishRating,
  calculateSellerRating,
  recalculateRatingsForReview,
  syncAllDatabaseRatings,
};

// ---------------------------------------------------------------------------
// Types & Error Definitions
// ---------------------------------------------------------------------------

export type ReviewVerificationErrorCode =
  | "ELIGIBLE"
  | "UNAUTHENTICATED"
  | "INVALID_ID"
  | "ORDER_NOT_FOUND"
  | "GUEST_ORDER_NOT_ALLOWED"
  | "ORDER_NOT_OWNED"
  | "ORDER_NOT_DELIVERED"
  | "ORDER_NOT_PAID"
  | "ORDER_CANCELLED"
  | "DISH_NOT_IN_ORDER"
  | "ALREADY_REVIEWED";

export interface ReviewEligibilityResult {
  eligible: boolean;
  code: ReviewVerificationErrorCode;
  reason: string;
  order?: IOrder;
  sellerId?: string;
  dishSnapshot?: {
    dishId: string;
    dishNameSnapshot: string;
    priceSnapshot: number;
    portionSizeSnapshot: string;
    quantity: number;
    itemTotal: number;
  };
}

export interface ReviewInputValidation {
  isValid: boolean;
  errors: string[];
  sanitized?: {
    rating: number;
    comment: string;
    dishId: string;
    orderId: string;
  };
}

export interface CreateVerifiedReviewParams {
  customerId: string;
  orderId: string;
  dishId: string;
  rating: number;
  comment: string;
  reviewStatus?: ReviewStatus;
}

export interface ModerateReviewParams {
  reviewId: string;
  adminUserId: string;
  newStatus: ReviewStatus;
  moderationNote?: string;
}

export interface EligibleCustomerReviewItem {
  orderId: string;
  orderNumber: string;
  deliveryDate: Date;
  sellerId: string;
  sellerName?: string;
  dishId: string;
  dishName: string;
  price: number;
  portionSize: string;
  imageUrl?: string;
}

export class ReviewVerificationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = "REVIEW_VERIFICATION_ERROR") {
    super(message);
    this.name = "ReviewVerificationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Privacy-Safe Display Name Formatter
// ---------------------------------------------------------------------------

/**
 * Formats a customer name safely for public review display (e.g. "Rahul S.").
 * Preserves customer privacy while communicating verified authenticity.
 */
export function formatCustomerDisplayName(fullName?: string | null): string {
  if (!fullName || typeof fullName !== "string") {
    return "Verified Customer";
  }
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) {
    return "Verified Customer";
  }
  if (parts.length === 1) {
    return parts[0];
  }
  const firstName = parts[0];
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
  return `${firstName} ${lastInitial}.`;
}

// ---------------------------------------------------------------------------
// 1. Validation Logic
// ---------------------------------------------------------------------------

/**
 * Validates review input values:
 * - Rating must be an integer between 1 and 5.
 * - Review comment must be trimmed, between 5 and 1000 characters.
 * - Referenced IDs must be valid 24-character hexadecimal MongoDB ObjectIds.
 */
export function validateReviewInput(data: {
  rating?: unknown;
  comment?: unknown;
  dishId?: unknown;
  orderId?: unknown;
}): ReviewInputValidation {
  const errors: string[] = [];

  // Rating validation: integer between 1 and 5
  if (data.rating === undefined || data.rating === null) {
    errors.push("Rating is required.");
  } else {
    const numRating = Number(data.rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      errors.push("Rating must be an integer between 1 and 5 stars.");
    }
  }

  // Comment validation: optional, but if supplied, must be 5-1000 characters and not pure whitespace
  let sanitizedComment = "";
  if (data.comment !== undefined && data.comment !== null) {
    if (typeof data.comment !== "string") {
      errors.push("Review comment must be text.");
    } else {
      const raw = data.comment;
      const trimmed = raw.trim();
      if (raw.length > 0 && trimmed.length === 0) {
        errors.push("Review comment cannot be only whitespace.");
      } else if (trimmed.length > 0 && trimmed.length < 5) {
        errors.push("Review comment must be at least 5 characters in length.");
      } else if (trimmed.length > 1000) {
        errors.push("Review comment cannot exceed 1000 characters in length.");
      } else {
        sanitizedComment = trimmed;
      }
    }
  }

  // Dish ID validation
  if (!data.dishId || typeof data.dishId !== "string" || !isValidObjectId(data.dishId)) {
    errors.push("A valid 24-character dish identifier is required.");
  }

  // Order ID validation
  if (!data.orderId || typeof data.orderId !== "string" || !isValidObjectId(data.orderId)) {
    errors.push("A valid 24-character order identifier is required.");
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    sanitized: {
      rating: Number(data.rating),
      comment: sanitizedComment,
      dishId: (data.dishId as string).trim(),
      orderId: (data.orderId as string).trim(),
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Verified Purchase Eligibility Verification
// ---------------------------------------------------------------------------

/**
 * Authoritatively verifies whether a customer is eligible to submit a verified purchase review.
 * Enforces all Stage 5 verified purchase rules:
 * 1. The customer is authenticated.
 * 2. Guest orders are prohibited from submitting reviews (no order number guessing).
 * 3. The order belongs to that authenticated customer.
 * 4. The order status is delivered.
 * 5. The payment status is paid (COD collected or simulated online payment confirmed).
 * 6. The order has not been cancelled.
 * 7. The requested dish exists in that order's items snapshot.
 * 8. The customer has not already reviewed that dish for that order.
 */
export async function checkReviewEligibility(
  customerId: string,
  orderIdOrOrder: string | IOrder,
  dishId: string
): Promise<ReviewEligibilityResult> {
  // Rule 1: Customer must be authenticated with a valid ObjectId
  if (!customerId || !isValidObjectId(customerId)) {
    return {
      eligible: false,
      code: "UNAUTHENTICATED",
      reason: "Customer must be authenticated to submit a verified purchase review.",
    };
  }

  // Rule 2: Dish ID must be valid ObjectId
  if (!dishId || !isValidObjectId(dishId)) {
    return {
      eligible: false,
      code: "INVALID_ID",
      reason: "Invalid dish identifier provided.",
    };
  }

  await connectDB();

  // Fetch or resolve the order
  let order: IOrder | null = null;
  if (typeof orderIdOrOrder === "string") {
    if (!isValidObjectId(orderIdOrOrder)) {
      return {
        eligible: false,
        code: "INVALID_ID",
        reason: "Invalid order identifier provided.",
      };
    }
    order = await Order.findById(orderIdOrOrder).lean<IOrder | null>();
  } else if (orderIdOrOrder && typeof orderIdOrOrder === "object") {
    order = orderIdOrOrder;
  }

  if (!order) {
    return {
      eligible: false,
      code: "ORDER_NOT_FOUND",
      reason: "Order not found.",
    };
  }

  // Rule 3: Guest orders cannot submit verified reviews (no identity verification)
  if (!order.customerId) {
    return {
      eligible: false,
      code: "GUEST_ORDER_NOT_ALLOWED",
      reason:
        "Guest orders cannot create verified reviews. Please sign in or link your order to a verified customer account.",
    };
  }

  // Rule 4: Ownership enforcement — order must belong to the authenticated customer
  if (order.customerId.toString() !== customerId.toString()) {
    return {
      eligible: false,
      code: "ORDER_NOT_OWNED",
      reason: "This order does not belong to the authenticated customer.",
    };
  }

  // Rule 5: Order must not be cancelled
  if (order.orderStatus === "cancelled") {
    return {
      eligible: false,
      code: "ORDER_CANCELLED",
      reason: "Cancelled orders are not eligible for review.",
    };
  }

  // Rule 6: Order status must be delivered
  if (order.orderStatus !== "delivered") {
    return {
      eligible: false,
      code: "ORDER_NOT_DELIVERED",
      reason: `Order must be delivered before writing a review. Current order status: '${order.orderStatus}'.`,
    };
  }

  // Rule 7: Payment status must be paid (COD collected or demo payment confirmed)
  if (order.paymentStatus !== "paid") {
    return {
      eligible: false,
      code: "ORDER_NOT_PAID",
      reason: `Order payment has not been recorded as collected or paid. Current payment status: '${order.paymentStatus}'.`,
    };
  }

  // Rule 8: The requested dish must exist in the order items
  const matchingItem = order.items.find(
    (item: IOrderItem) => item.dishId.toString() === dishId.toString()
  );

  if (!matchingItem) {
    return {
      eligible: false,
      code: "DISH_NOT_IN_ORDER",
      reason: "The requested dish was not part of this order.",
    };
  }

  // Rule 9: Customer must not have already reviewed this dish for this order
  const existingReview = await Review.findOne({
    orderId: order._id,
    customerId: new Types.ObjectId(customerId),
    dishId: new Types.ObjectId(dishId),
  }).lean();

  if (existingReview) {
    return {
      eligible: false,
      code: "ALREADY_REVIEWED",
      reason: "You have already reviewed this dish for this order.",
    };
  }

  // All 9 verification rules passed!
  return {
    eligible: true,
    code: "ELIGIBLE",
    reason: "Order and dish qualify for a verified purchase review.",
    order,
    sellerId: order.sellerId.toString(),
    dishSnapshot: {
      dishId: matchingItem.dishId.toString(),
      dishNameSnapshot: matchingItem.dishNameSnapshot,
      priceSnapshot: matchingItem.priceSnapshot,
      portionSizeSnapshot: matchingItem.portionSizeSnapshot,
      quantity: matchingItem.quantity,
      itemTotal: matchingItem.itemTotal,
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Create Verified Review (Server-Side Only)
// ---------------------------------------------------------------------------

/**
 * Creates a verified review for a completed order item.
 * Never trusts client-supplied `isVerifiedPurchase`; sets `isVerifiedPurchase: true`
 * strictly after server-side verification succeeds.
 */
export async function createVerifiedReview(
  params: CreateVerifiedReviewParams
): Promise<IReview> {
  const { customerId, orderId, dishId, rating, comment, reviewStatus } = params;

  // 1. Validate review inputs
  const validation = validateReviewInput({ rating, comment, dishId, orderId });
  if (!validation.isValid || !validation.sanitized) {
    throw new ReviewVerificationError(
      validation.errors.join(" "),
      400,
      "VALIDATION_FAILED"
    );
  }

  // 2. Authoritatively check purchase verification eligibility
  const eligibility = await checkReviewEligibility(
    customerId,
    validation.sanitized.orderId,
    validation.sanitized.dishId
  );

  if (!eligibility.eligible) {
    const statusCode =
      eligibility.code === "UNAUTHENTICATED"
        ? 401
        : eligibility.code === "ORDER_NOT_OWNED" ||
          eligibility.code === "GUEST_ORDER_NOT_ALLOWED"
        ? 403
        : eligibility.code === "ALREADY_REVIEWED"
        ? 409
        : 400;

    throw new ReviewVerificationError(eligibility.reason, statusCode, eligibility.code);
  }

  // 3. Derive sellerId directly from the authoritative dish record
  const dishRecord = await Dish.findById(validation.sanitized.dishId).lean<IDish | null>();
  const verifiedSellerId = dishRecord ? dishRecord.sellerId.toString() : eligibility.sellerId;

  // 4. Persist verified review document with server-enforced flags (default reviewStatus: pending)
  try {
    const review = await Review.create({
      customerId: new Types.ObjectId(customerId),
      sellerId: new Types.ObjectId(verifiedSellerId),
      dishId: new Types.ObjectId(validation.sanitized.dishId),
      orderId: new Types.ObjectId(validation.sanitized.orderId),
      rating: validation.sanitized.rating,
      comment: validation.sanitized.comment,
      isVerifiedPurchase: true, // Authoritatively set by server logic
      reviewStatus: reviewStatus || "pending",
    });

    if (review.reviewStatus === "published") {
      await recalculateRatingsForReview(review);
    }

    return review;
  } catch (error: unknown) {
    // Gracefully handle MongoDB compound unique index collision
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code: number }).code === 11000
    ) {
      throw new ReviewVerificationError(
        "You have already submitted a review for this dish on this order.",
        409,
        "DUPLICATE_REVIEW"
      );
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// 4. Eligible Review Items Discovery for Authenticated Customers
// ---------------------------------------------------------------------------

/**
 * Discovers dishes purchased by an authenticated customer in delivered & paid orders
 * that have not yet been reviewed.
 */
export async function getCustomerEligibleReviewItems(
  customerId: string
): Promise<EligibleCustomerReviewItem[]> {
  if (!customerId || !isValidObjectId(customerId)) {
    return [];
  }

  await connectDB();

  // Find all delivered, paid, non-cancelled orders for customer
  const orders = await Order.find({
    customerId: new Types.ObjectId(customerId),
    orderStatus: "delivered",
    paymentStatus: "paid",
  })
    .sort({ createdAt: -1 })
    .lean<IOrder[]>();

  if (!orders || orders.length === 0) {
    return [];
  }

  // Find all existing reviews written by this customer
  const existingReviews = await Review.find({
    customerId: new Types.ObjectId(customerId),
  })
    .select("orderId dishId")
    .lean<Array<{ orderId: Types.ObjectId; dishId: Types.ObjectId }>>();

  const reviewedSet = new Set(
    existingReviews.map(
      (r) => `${r.orderId.toString()}_${r.dishId.toString()}`
    )
  );

  const eligibleItems: EligibleCustomerReviewItem[] = [];
  const dishIdsToFetch = new Set<string>();
  const sellerIdsToFetch = new Set<string>();

  for (const order of orders) {
    for (const item of order.items) {
      const key = `${order._id.toString()}_${item.dishId.toString()}`;
      if (!reviewedSet.has(key)) {
        dishIdsToFetch.add(item.dishId.toString());
        sellerIdsToFetch.add(order.sellerId.toString());
      }
    }
  }

  // Batch fetch dish images and seller names for rich client presentation
  const [dishes, sellers] = await Promise.all([
    Dish.find({ _id: { $in: Array.from(dishIdsToFetch).map((id) => new Types.ObjectId(id)) } })
      .select("imageUrl")
      .lean<Array<{ _id: Types.ObjectId; imageUrl?: string }>>(),
    Seller.find({ _id: { $in: Array.from(sellerIdsToFetch).map((id) => new Types.ObjectId(id)) } })
      .select("displayName")
      .lean<Array<{ _id: Types.ObjectId; displayName: string }>>(),
  ]);

  const dishImageMap = new Map(dishes.map((d) => [d._id.toString(), d.imageUrl || ""]));
  const sellerNameMap = new Map(sellers.map((s) => [s._id.toString(), s.displayName]));

  for (const order of orders) {
    for (const item of order.items) {
      const key = `${order._id.toString()}_${item.dishId.toString()}`;
      if (!reviewedSet.has(key)) {
        eligibleItems.push({
          orderId: order._id.toString(),
          orderNumber: order.orderNumber,
          deliveryDate: order.updatedAt || order.createdAt,
          sellerId: order.sellerId.toString(),
          sellerName: sellerNameMap.get(order.sellerId.toString()) || "Home Kitchen",
          dishId: item.dishId.toString(),
          dishName: item.dishNameSnapshot,
          price: item.priceSnapshot,
          portionSize: item.portionSizeSnapshot,
          imageUrl: dishImageMap.get(item.dishId.toString()) || "",
        });
      }
    }
  }

  return eligibleItems;
}

// ---------------------------------------------------------------------------
// 5. Admin Moderation Service
// ---------------------------------------------------------------------------

export interface AdminReviewStats {
  total: number;
  pending: number;
  published: number;
  hidden: number;
  verified: number;
}

/**
 * Calculates real-time review statistics from MongoDB.
 */
export async function getAdminReviewStats(): Promise<AdminReviewStats> {
  await connectDB();
  const [total, pending, published, hidden, verified] = await Promise.all([
    Review.countDocuments({}),
    Review.countDocuments({ reviewStatus: "pending" }),
    Review.countDocuments({ reviewStatus: "published" }),
    Review.countDocuments({ reviewStatus: "hidden" }),
    Review.countDocuments({ isVerifiedPurchase: true }),
  ]);

  return { total, pending, published, hidden, verified };
}

/**
 * Recalculates seller average rating and review count based strictly on published, verified reviews.
 */
export async function recalculateSellerRating(
  sellerId: string | Types.ObjectId
): Promise<{ averageRating: number; totalReviews: number }> {
  return calculateSellerRating(sellerId);
}

/**
 * Recalculates dish average rating and review count based strictly on published, verified reviews.
 */
export async function recalculateDishRating(
  dishId: string | Types.ObjectId
): Promise<{ averageRating: number; totalReviews: number }> {
  return calculateDishRating(dishId);
}

/**
 * Verifies whether a review satisfies all business requirements to be published:
 * - Must be an authentic verified purchase (admins cannot force unverified reviews to verified).
 * - Associated order must exist, be delivered, paid, not cancelled, and contain the dish.
 * - Customer ID must match the order's customer ID.
 */
export async function verifyReviewPublishability(
  review: IReview
): Promise<{ canPublish: boolean; reason?: string; code?: string; order?: IOrder }> {
  // 1. Must be marked as verified purchase
  if (!review.isVerifiedPurchase) {
    return {
      canPublish: false,
      code: "UNVERIFIED_REVIEW_CANNOT_BE_PUBLISHED",
      reason: "Cannot publish an unverified review. Administrators cannot force unverified reviews to be published.",
    };
  }

  // 2. Associated order must exist
  const order = await Order.findById(review.orderId);
  if (!order) {
    return {
      canPublish: false,
      code: "ORDER_NOT_FOUND",
      reason: "Cannot publish review because the associated order could not be found.",
    };
  }

  // 3. Confirm order is not cancelled
  if (order.orderStatus === "cancelled") {
    return {
      canPublish: false,
      code: "ORDER_CANCELLED",
      reason: "Review cannot be published because the associated order was cancelled.",
      order,
    };
  }

  // 4. Confirm order is delivered
  if (order.orderStatus !== "delivered") {
    return {
      canPublish: false,
      code: "ORDER_NOT_DELIVERED",
      reason: `Cannot publish review because the order status is '${order.orderStatus}' (must be 'delivered').`,
      order,
    };
  }

  // 5. Confirm payment is paid
  if (order.paymentStatus !== "paid") {
    return {
      canPublish: false,
      code: "ORDER_NOT_PAID",
      reason: `Cannot publish review because payment status is '${order.paymentStatus}' (must be 'paid').`,
      order,
    };
  }

  // 6. Confirm dish belongs to order
  const hasDish = order.items.some(
    (item) => item.dishId.toString() === review.dishId.toString()
  );
  if (!hasDish) {
    return {
      canPublish: false,
      code: "DISH_NOT_IN_ORDER",
      reason: "Cannot publish review because the dish is not part of the associated order items.",
      order,
    };
  }

  // 7. Confirm customer ownership matches
  if (
    order.customerId &&
    order.customerId.toString() !== review.customerId.toString()
  ) {
    return {
      canPublish: false,
      code: "ORDER_CUSTOMER_MISMATCH",
      reason: "Cannot publish review because the order customer does not match the review author.",
      order,
    };
  }

  return { canPublish: true, order };
}

/**
 * Allows an authorized administrator to moderate a review (publish, hide, or set pending)
 * and records moderation audit metadata.
 *
 * Security & Integrity Protections:
 * - When publishing: Authoritatively re-verifies delivery, payment, dish snapshot, and verified purchase.
 * - When hiding: Strips review contribution from public dish reviews and seller ratings.
 * - Prevents manual forgery of unverified purchases.
 * - Preserves the original review text and customer rating.
 */
export async function moderateReview(
  params: ModerateReviewParams
): Promise<IReview> {
  const { reviewId, adminUserId, newStatus, moderationNote } = params;

  if (!reviewId || !isValidObjectId(reviewId)) {
    throw new ReviewVerificationError("Invalid review identifier.", 400, "INVALID_ID");
  }

  if (!adminUserId || !isValidObjectId(adminUserId)) {
    throw new ReviewVerificationError("Invalid administrator identifier.", 400, "INVALID_ID");
  }

  const allowedStatuses: ReviewStatus[] = ["pending", "published", "hidden"];
  if (!allowedStatuses.includes(newStatus)) {
    throw new ReviewVerificationError(
      `Invalid review status '${newStatus}'. Allowed: ${allowedStatuses.join(", ")}`,
      400,
      "INVALID_STATUS"
    );
  }

  await connectDB();

  const review = await Review.findById(reviewId);
  if (!review) {
    throw new ReviewVerificationError("Review not found.", 404, "REVIEW_NOT_FOUND");
  }

  // Server-side re-verification before publishing
  if (newStatus === "published") {
    const publishCheck = await verifyReviewPublishability(review);
    if (!publishCheck.canPublish) {
      throw new ReviewVerificationError(
        publishCheck.reason || "Review failed publication verification checks.",
        400,
        publishCheck.code || "VERIFICATION_FAILED"
      );
    }
  }

  review.reviewStatus = newStatus;
  review.moderatedBy = new Types.ObjectId(adminUserId);
  review.moderatedAt = new Date();
  if (moderationNote !== undefined) {
    review.moderationNote = moderationNote ? moderationNote.trim() : null;
  }

  await review.save();

  // Recalculate both dish and seller rating metrics strictly from published verified reviews
  await recalculateRatingsForReview(review);

  return review;
}

/**
 * SheCook Stage 5, Task 1 — Automated Test Suite
 * Validates Review Database Structure, Schema Constraints, Compound Unique Index,
 * and Authoritative Server-Side Verified Purchase Validation Rules.
 *
 * Usage:
 *   node --env-file=.env.local scripts/test-stage5-review-model-validation.mjs
 */

import { connectDB } from "../src/lib/mongodb.ts";
import { Review } from "../src/models/Review.ts";
import { Order } from "../src/models/Order.ts";
import { Dish } from "../src/models/Dish.ts";
import { Seller } from "../src/models/Seller.ts";
import { User } from "../src/models/User.ts";
import {
  validateReviewInput,
  checkReviewEligibility,
  createVerifiedReview,
  getCustomerEligibleReviewItems,
  moderateReview,
  ReviewVerificationError,
} from "../src/services/reviewService.ts";
import mongoose from "mongoose";

let passedCount = 0;
let failedCount = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passedCount++;
  } else {
    console.error(`  [FAIL] ${testName}`);
    failedCount++;
  }
}

async function runTests() {
  console.log("\n=======================================================");
  console.log("   SHECOOK STAGE 5 TASK 1: REVIEW MODEL & VERIFICATION  ");
  console.log("=======================================================\n");

  await connectDB();

  // Fetch or create baseline demo entities for testing
  const customerA = await User.findOne({ role: "customer" }).lean();
  if (!customerA) {
    throw new Error("No customer user found in MongoDB. Please run seed script first.");
  }

  // Create or find a second customer user for ownership checks
  let customerB = await User.findOne({ email: "customer_b_test@shecook.internal" });
  if (!customerB) {
    customerB = await User.create({
      name: "Customer B Test",
      email: "customer_b_test@shecook.internal",
      passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqr",
      role: "customer",
      accountStatus: "active",
    });
  }

  const adminUser = await User.findOne({ role: "admin" }).lean();
  if (!adminUser) {
    throw new Error("No admin user found in MongoDB.");
  }

  // Find seller with multiple dishes for rich item testing
  const allDishes = await Dish.find().lean();
  if (allDishes.length < 2) {
    throw new Error("Need at least 2 dishes in MongoDB for full test suite.");
  }

  // Group dishes by sellerId to pick a seller with at least 2 dishes
  const sellerDishMap = new Map();
  for (const d of allDishes) {
    const sId = d.sellerId.toString();
    if (!sellerDishMap.has(sId)) sellerDishMap.set(sId, []);
    sellerDishMap.get(sId).push(d);
  }

  let selectedSellerId = null;
  let dishesForSeller = [];
  for (const [sId, dList] of sellerDishMap.entries()) {
    if (dList.length >= 2) {
      selectedSellerId = sId;
      dishesForSeller = dList;
      break;
    }
  }

  if (!selectedSellerId) {
    selectedSellerId = allDishes[0].sellerId.toString();
    dishesForSeller = [allDishes[0], allDishes[1]];
  }

  const seller = await Seller.findById(selectedSellerId).lean();
  const dishA = dishesForSeller[0];
  const dishB = dishesForSeller[1];

  const testIdsToClean = {
    reviewIds: [],
    orderIds: [],
    userIds: [customerB._id],
  };

  try {
    // -------------------------------------------------------------------------
    // DOMAIN 1: Review Input Validation Helper
    // -------------------------------------------------------------------------
    console.log("\n--- DOMAIN 1: Review Input Validation Helper ---");

    // Test 1: Valid inputs pass
    const validResult = validateReviewInput({
      rating: 5,
      comment: "Absolutely delicious food and prompt delivery!",
      dishId: dishA._id.toString(),
      orderId: new mongoose.Types.ObjectId().toString(),
    });
    assert(validResult.isValid === true && validResult.errors.length === 0, "Valid input produces isValid=true");
    assert(validResult.sanitized.rating === 5, "Sanitized rating matches integer");

    // Test 2: Rating bounds (integer 1-5)
    assert(
      validateReviewInput({ rating: 0, comment: "Valid comment", dishId: dishA._id.toString(), orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "Rating < 1 is rejected"
    );
    assert(
      validateReviewInput({ rating: 6, comment: "Valid comment", dishId: dishA._id.toString(), orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "Rating > 5 is rejected"
    );
    assert(
      validateReviewInput({ rating: 4.5, comment: "Valid comment", dishId: dishA._id.toString(), orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "Non-integer rating (4.5) is rejected"
    );
    assert(
      validateReviewInput({ rating: "five", comment: "Valid comment", dishId: dishA._id.toString(), orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "String rating ('five') is rejected"
    );

    // Test 3: Comment length bounds (5-1000)
    assert(
      validateReviewInput({ rating: 4, comment: "Ok", dishId: dishA._id.toString(), orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "Comment < 5 characters is rejected"
    );
    assert(
      validateReviewInput({ rating: 4, comment: "   ", dishId: dishA._id.toString(), orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "Whitespace-only comment is rejected"
    );
    assert(
      validateReviewInput({ rating: 4, comment: "a".repeat(1001), dishId: dishA._id.toString(), orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "Comment > 1000 characters is rejected"
    );

    // Test 4: ObjectId format validation
    assert(
      validateReviewInput({ rating: 4, comment: "Great food!", dishId: "invalid-dish-id", orderId: new mongoose.Types.ObjectId().toString() }).isValid === false,
      "Malformed dishId is rejected"
    );
    assert(
      validateReviewInput({ rating: 4, comment: "Great food!", dishId: dishA._id.toString(), orderId: "invalid-order-id" }).isValid === false,
      "Malformed orderId is rejected"
    );

    // -------------------------------------------------------------------------
    // DOMAIN 2: Review Model Schema & Constraints
    // -------------------------------------------------------------------------
    console.log("\n--- DOMAIN 2: Review Model Schema & Constraints ---");

    const dummyOrderId = new mongoose.Types.ObjectId();

    // Test 5: Direct Mongoose schema validation for ratings
    const invalidRatingReview = new Review({
      customerId: customerA._id,
      sellerId: seller._id,
      dishId: dishA._id,
      orderId: dummyOrderId,
      rating: 0,
      comment: "Should fail validation",
    });
    let schemaErr = null;
    try {
      await invalidRatingReview.validate();
    } catch (err) {
      schemaErr = err;
    }
    assert(!!schemaErr && !!schemaErr.errors["rating"], "Mongoose schema rejects rating < 1");

    // Test 6: Non-integer rating in Mongoose schema
    const floatRatingReview = new Review({
      customerId: customerA._id,
      sellerId: seller._id,
      dishId: dishA._id,
      orderId: dummyOrderId,
      rating: 3.5,
      comment: "Should fail validation",
    });
    schemaErr = null;
    try {
      await floatRatingReview.validate();
    } catch (err) {
      schemaErr = err;
    }
    assert(!!schemaErr && !!schemaErr.errors["rating"], "Mongoose schema rejects float rating (3.5)");

    // Test 7: Comment min length in schema
    const shortCommentReview = new Review({
      customerId: customerA._id,
      sellerId: seller._id,
      dishId: dishA._id,
      orderId: dummyOrderId,
      rating: 4,
      comment: "bad",
    });
    schemaErr = null;
    try {
      await shortCommentReview.validate();
    } catch (err) {
      schemaErr = err;
    }
    assert(!!schemaErr && !!schemaErr.errors["comment"], "Mongoose schema rejects comment with < 5 characters");

    // Test 8: Moderation fields support
    const moderatedReview = new Review({
      customerId: customerA._id,
      sellerId: seller._id,
      dishId: dishA._id,
      orderId: dummyOrderId,
      rating: 4,
      comment: "Delicious home food!",
      isVerifiedPurchase: true,
      reviewStatus: "hidden",
      moderatedBy: adminUser._id,
      moderatedAt: new Date(),
      moderationNote: "Hidden pending review of community guidelines compliance",
    });
    schemaErr = null;
    try {
      await moderatedReview.validate();
    } catch (err) {
      schemaErr = err;
    }
    assert(!schemaErr, "Review model supports optional moderatedBy, moderatedAt, and moderationNote");

    // -------------------------------------------------------------------------
    // DOMAIN 3: Compound Unique Index (Duplicate Review Prevention)
    // -------------------------------------------------------------------------
    console.log("\n--- DOMAIN 3: Compound Unique Index (Duplicate Prevention) ---");

    // Ensure index is built in MongoDB
    await Review.init();

    const uniqueOrderId = new mongoose.Types.ObjectId();
    const reviewFirst = await Review.create({
      customerId: customerA._id,
      sellerId: seller._id,
      dishId: dishA._id,
      orderId: uniqueOrderId,
      rating: 5,
      comment: "First review for this order item.",
      isVerifiedPurchase: true,
      reviewStatus: "published",
    });
    testIdsToClean.reviewIds.push(reviewFirst._id);

    assert(reviewFirst._id !== null, "First review successfully saved to database");

    // Attempt second review with exact same orderId, customerId, dishId
    let duplicateRejected = false;
    try {
      await Review.create({
        customerId: customerA._id,
        sellerId: seller._id,
        dishId: dishA._id,
        orderId: uniqueOrderId,
        rating: 4,
        comment: "Second duplicate review attempting to overwrite.",
        isVerifiedPurchase: true,
        reviewStatus: "published",
      });
    } catch (err) {
      if (err.code === 11000) {
        duplicateRejected = true;
      }
    }
    assert(duplicateRejected === true, "Compound unique index {orderId, customerId, dishId} strictly blocks duplicate review");

    // -------------------------------------------------------------------------
    // DOMAIN 4: Server-Side Verified Purchase Rules
    // -------------------------------------------------------------------------
    console.log("\n--- DOMAIN 4: Server-Side Verified Purchase Rules ---");

    // Create a delivered & paid reference order for customerA
    const deliveredPaidOrder = await Order.create({
      orderNumber: `ORD-TEST-VERIFY-${Date.now()}`,
      customerId: customerA._id,
      sellerId: seller._id,
      items: [
        {
          dishId: dishA._id,
          dishNameSnapshot: dishA.name,
          priceSnapshot: dishA.price,
          portionSizeSnapshot: dishA.portionSize,
          quantity: 2,
          itemTotal: dishA.price * 2,
        },
      ],
      subtotal: dishA.price * 2,
      deliveryFee: 30,
      totalAmount: dishA.price * 2 + 30,
      paymentMethod: "COD",
      paymentStatus: "paid", // Cash collected
      orderStatus: "delivered", // Delivered
      deliveryDetails: {
        customerName: customerA.name,
        customerPhone: "9876543210",
        deliveryAddress: "Test House",
      },
      paidAt: new Date(),
    });
    testIdsToClean.orderIds.push(deliveredPaidOrder._id);

    // Test 9: Unauthenticated customer rejected
    const unauthCheck = await checkReviewEligibility("", deliveredPaidOrder._id.toString(), dishA._id.toString());
    assert(unauthCheck.eligible === false && unauthCheck.code === "UNAUTHENTICATED", "Unauthenticated caller is rejected (UNAUTHENTICATED)");

    // Test 10: Invalid IDs rejected
    const invalidIdCheck = await checkReviewEligibility(customerA._id.toString(), "not-a-valid-id", dishA._id.toString());
    assert(invalidIdCheck.eligible === false && invalidIdCheck.code === "INVALID_ID", "Invalid orderId format is rejected (INVALID_ID)");

    // Test 11: Non-existent order rejected
    const nonExistentOrderId = new mongoose.Types.ObjectId().toString();
    const notFoundCheck = await checkReviewEligibility(customerA._id.toString(), nonExistentOrderId, dishA._id.toString());
    assert(notFoundCheck.eligible === false && notFoundCheck.code === "ORDER_NOT_FOUND", "Non-existent order is rejected (ORDER_NOT_FOUND)");

    // Test 12: Guest order rejected (no customer identity, anti-guessing)
    const guestOrder = await Order.create({
      orderNumber: `ORD-GUEST-${Date.now()}`,
      customerId: null, // Guest
      sellerId: seller._id,
      items: [
        {
          dishId: dishA._id,
          dishNameSnapshot: dishA.name,
          priceSnapshot: dishA.price,
          portionSizeSnapshot: dishA.portionSize,
          quantity: 1,
          itemTotal: dishA.price,
        },
      ],
      subtotal: dishA.price,
      deliveryFee: 30,
      totalAmount: dishA.price + 30,
      paymentMethod: "COD",
      paymentStatus: "paid",
      orderStatus: "delivered",
      deliveryDetails: {
        customerName: "Guest User",
        customerPhone: "9876543210",
        deliveryAddress: "Guest Address",
      },
    });
    testIdsToClean.orderIds.push(guestOrder._id);

    const guestCheck = await checkReviewEligibility(customerA._id.toString(), guestOrder._id.toString(), dishA._id.toString());
    assert(guestCheck.eligible === false && guestCheck.code === "GUEST_ORDER_NOT_ALLOWED", "Guest orders are rejected from review eligibility (GUEST_ORDER_NOT_ALLOWED)");

    // Test 13: Order ownership enforcement (Customer B cannot review Customer A's order)
    const ownershipCheck = await checkReviewEligibility(customerB._id.toString(), deliveredPaidOrder._id.toString(), dishA._id.toString());
    assert(ownershipCheck.eligible === false && ownershipCheck.code === "ORDER_NOT_OWNED", "Cross-customer review attempt is rejected (ORDER_NOT_OWNED)");

    // Test 14: Order not delivered rejected (e.g., preparing)
    const preparingOrder = await Order.create({
      orderNumber: `ORD-PREP-${Date.now()}`,
      customerId: customerA._id,
      sellerId: seller._id,
      items: [
        {
          dishId: dishA._id,
          dishNameSnapshot: dishA.name,
          priceSnapshot: dishA.price,
          portionSizeSnapshot: dishA.portionSize,
          quantity: 1,
          itemTotal: dishA.price,
        },
      ],
      subtotal: dishA.price,
      deliveryFee: 30,
      totalAmount: dishA.price + 30,
      paymentMethod: "COD",
      paymentStatus: "pending",
      orderStatus: "preparing",
      deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
    });
    testIdsToClean.orderIds.push(preparingOrder._id);

    const preparingCheck = await checkReviewEligibility(customerA._id.toString(), preparingOrder._id.toString(), dishA._id.toString());
    assert(preparingCheck.eligible === false && preparingCheck.code === "ORDER_NOT_DELIVERED", "Undelivered order (preparing) is rejected (ORDER_NOT_DELIVERED)");

    // Test 15: Payment not collected/paid rejected (e.g., COD delivered but cash collection not yet recorded)
    const unpaidDeliveredOrder = await Order.create({
      orderNumber: `ORD-UNPAID-${Date.now()}`,
      customerId: customerA._id,
      sellerId: seller._id,
      items: [
        {
          dishId: dishA._id,
          dishNameSnapshot: dishA.name,
          priceSnapshot: dishA.price,
          portionSizeSnapshot: dishA.portionSize,
          quantity: 1,
          itemTotal: dishA.price,
        },
      ],
      subtotal: dishA.price,
      deliveryFee: 30,
      totalAmount: dishA.price + 30,
      paymentMethod: "COD",
      paymentStatus: "pending", // Cash not collected yet!
      orderStatus: "delivered",
      deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
    });
    testIdsToClean.orderIds.push(unpaidDeliveredOrder._id);

    const unpaidCheck = await checkReviewEligibility(customerA._id.toString(), unpaidDeliveredOrder._id.toString(), dishA._id.toString());
    assert(unpaidCheck.eligible === false && unpaidCheck.code === "ORDER_NOT_PAID", "Delivered order with pending payment is rejected (ORDER_NOT_PAID)");

    // Test 16: Cancelled order rejected
    const cancelledOrder = await Order.create({
      orderNumber: `ORD-CANC-${Date.now()}`,
      customerId: customerA._id,
      sellerId: seller._id,
      items: [
        {
          dishId: dishA._id,
          dishNameSnapshot: dishA.name,
          priceSnapshot: dishA.price,
          portionSizeSnapshot: dishA.portionSize,
          quantity: 1,
          itemTotal: dishA.price,
        },
      ],
      subtotal: dishA.price,
      deliveryFee: 30,
      totalAmount: dishA.price + 30,
      paymentMethod: "COD",
      paymentStatus: "failed",
      orderStatus: "cancelled",
      deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
    });
    testIdsToClean.orderIds.push(cancelledOrder._id);

    const cancelledCheck = await checkReviewEligibility(customerA._id.toString(), cancelledOrder._id.toString(), dishA._id.toString());
    assert(cancelledCheck.eligible === false && cancelledCheck.code === "ORDER_CANCELLED", "Cancelled order is rejected (ORDER_CANCELLED)");

    // Test 17: Dish not in order items rejected
    if (dishB) {
      const dishNotInOrderCheck = await checkReviewEligibility(customerA._id.toString(), deliveredPaidOrder._id.toString(), dishB._id.toString());
      assert(dishNotInOrderCheck.eligible === false && dishNotInOrderCheck.code === "DISH_NOT_IN_ORDER", "Dish not in order items is rejected (DISH_NOT_IN_ORDER)");
    }

    // Test 18: Valid delivered & paid order with matching dish is ELIGIBLE
    const eligibleCheck = await checkReviewEligibility(customerA._id.toString(), deliveredPaidOrder._id.toString(), dishA._id.toString());
    assert(eligibleCheck.eligible === true && eligibleCheck.code === "ELIGIBLE", "Delivered & paid order with matching dish is ELIGIBLE");
    assert(eligibleCheck.sellerId === seller._id.toString(), "Eligible check returns verified sellerId from order");
    assert(eligibleCheck.dishSnapshot.dishNameSnapshot === dishA.name, "Eligible check returns dish snapshot from order");

    // -------------------------------------------------------------------------
    // DOMAIN 5: Authoritative Review Creation (createVerifiedReview)
    // -------------------------------------------------------------------------
    console.log("\n--- DOMAIN 5: Authoritative Review Creation ---");

    // Test 19: Create verified review succeeds
    const createdReview = await createVerifiedReview({
      customerId: customerA._id.toString(),
      orderId: deliveredPaidOrder._id.toString(),
      dishId: dishA._id.toString(),
      rating: 5,
      comment: "Truly exceptional home-cooked taste, will definitely order again!",
    });
    testIdsToClean.reviewIds.push(createdReview._id);

    assert(createdReview._id !== null, "createVerifiedReview creates review in MongoDB");
    assert(createdReview.isVerifiedPurchase === true, "createVerifiedReview authoritatively sets isVerifiedPurchase: true");
    assert(createdReview.sellerId.toString() === seller._id.toString(), "createVerifiedReview binds sellerId from verified order");

    // Test 20: Re-checking eligibility for same order and dish now returns ALREADY_REVIEWED
    const alreadyReviewedCheck = await checkReviewEligibility(customerA._id.toString(), deliveredPaidOrder._id.toString(), dishA._id.toString());
    assert(alreadyReviewedCheck.eligible === false && alreadyReviewedCheck.code === "ALREADY_REVIEWED", "Repeated review attempt rejected as ALREADY_REVIEWED");

    // Test 21: createVerifiedReview rejects duplicate with 409
    let duplicateServiceRejected = false;
    try {
      await createVerifiedReview({
        customerId: customerA._id.toString(),
        orderId: deliveredPaidOrder._id.toString(),
        dishId: dishA._id.toString(),
        rating: 4,
        comment: "Trying to submit a duplicate review again.",
      });
    } catch (err) {
      if (err instanceof ReviewVerificationError && err.code === "ALREADY_REVIEWED") {
        duplicateServiceRejected = true;
      }
    }
    assert(duplicateServiceRejected === true, "createVerifiedReview service blocks duplicate review attempt (409/ALREADY_REVIEWED)");

    // -------------------------------------------------------------------------
    // DOMAIN 6: Customer Eligible Review Items Discovery
    // -------------------------------------------------------------------------
    console.log("\n--- DOMAIN 6: Customer Eligible Review Items Discovery ---");

    // Create another delivered order for customerA with dishB (unreviewed)
    if (dishB) {
      const secondOrder = await Order.create({
        orderNumber: `ORD-UNREV-${Date.now()}`,
        customerId: customerA._id,
        sellerId: seller._id,
        items: [
          {
            dishId: dishB._id,
            dishNameSnapshot: dishB.name,
            priceSnapshot: dishB.price,
            portionSizeSnapshot: dishB.portionSize,
            quantity: 1,
            itemTotal: dishB.price,
          },
        ],
        subtotal: dishB.price,
        deliveryFee: 30,
        totalAmount: dishB.price + 30,
        paymentMethod: "ONLINE",
        paymentStatus: "paid",
        orderStatus: "delivered",
        isDemoPayment: true,
        deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
      });
      testIdsToClean.orderIds.push(secondOrder._id);

      const eligibleList = await getCustomerEligibleReviewItems(customerA._id.toString());
      const hasDishB = eligibleList.some((item) => item.dishId === dishB._id.toString() && item.orderId === secondOrder._id.toString());
      const hasDishA = eligibleList.some((item) => item.dishId === dishA._id.toString() && item.orderId === deliveredPaidOrder._id.toString());

      assert(hasDishB === true, "getCustomerEligibleReviewItems discovers unreviewed delivered item");
      assert(hasDishA === false, "getCustomerEligibleReviewItems excludes already reviewed item");
    }

    // -------------------------------------------------------------------------
    // DOMAIN 7: Admin Moderation Functionality
    // -------------------------------------------------------------------------
    console.log("\n--- DOMAIN 7: Admin Moderation Functionality ---");

    const moderated = await moderateReview({
      reviewId: createdReview._id.toString(),
      adminUserId: adminUser._id.toString(),
      newStatus: "hidden",
      moderationNote: "Temporarily held for review verification audit.",
    });

    assert(moderated.reviewStatus === "hidden", "moderateReview updates reviewStatus to 'hidden'");
    assert(moderated.moderatedBy.toString() === adminUser._id.toString(), "moderateReview records admin user ID");
    assert(moderated.moderatedAt !== null, "moderateReview records moderation timestamp");
    assert(moderated.moderationNote === "Temporarily held for review verification audit.", "moderateReview records moderation note");

    // Invalid status rejected
    let invalidStatusRejected = false;
    try {
      await moderateReview({
        reviewId: createdReview._id.toString(),
        adminUserId: adminUser._id.toString(),
        newStatus: "invalid_status",
      });
    } catch (err) {
      if (err instanceof ReviewVerificationError && err.code === "INVALID_STATUS") {
        invalidStatusRejected = true;
      }
    }
    assert(invalidStatusRejected === true, "moderateReview rejects invalid status value");

  } finally {
    // -------------------------------------------------------------------------
    // CLEANUP: Clean up test orders, reviews, and test user
    // -------------------------------------------------------------------------
    console.log("\n--- Cleaning up temporary test artifacts ---");
    if (testIdsToClean.reviewIds.length > 0) {
      await Review.deleteMany({ _id: { $in: testIdsToClean.reviewIds } });
    }
    if (testIdsToClean.orderIds.length > 0) {
      await Order.deleteMany({ _id: { $in: testIdsToClean.orderIds } });
    }
    if (testIdsToClean.userIds.length > 0) {
      await User.deleteMany({ _id: { $in: testIdsToClean.userIds } });
    }
    console.log("Cleanup completed.");
  }

  console.log("\n=======================================================");
  console.log(`  STAGE 5 TASK 1 TEST SUMMARY:`);
  console.log(`  PASSED: ${passedCount}`);
  console.log(`  FAILED: ${failedCount}`);
  console.log("=======================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed with error:", err);
  process.exit(1);
});

/**
 * SheCook Stage 5, Task 2 — Automated API Test Suite
 * Tests:
 * 1. POST /api/reviews (Authentication, Validation, Business Rules, Ownership, Statuses, Mass Assignment, Duplicate Prevention)
 * 2. GET /api/reviews/dish/[dishId] (Public access, Privacy-safe names, Published+Verified filtering, Pagination)
 * 3. GET /api/reviews/mine (Customer isolation, Review history, Moderation status tracking)
 * 4. GET /api/reviews/eligible (Eligible delivered+paid items discovery, exclusion of reviewed items)
 *
 * Usage:
 *   node --env-file=.env.local scripts/test-stage5-review-apis.mjs
 */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shecook";

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passedTests++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failedTests++;
  }
}

async function loginUser(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  const setCookie = res.headers.get("set-cookie") || "";
  const tokenMatch = setCookie.match(/shecook_session=([^;]+)/);
  const token = tokenMatch ? tokenMatch[1] : null;
  return { status: res.status, data, cookie: token ? `shecook_session=${token}` : "" };
}

async function runApiTests() {
  console.log("\n=======================================================");
  console.log("   SHECOOK STAGE 5 TASK 2: REVIEW BACKEND APIS SUITE   ");
  console.log("=======================================================\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  // 1. Resolve seed customer A
  const customerA = await db.collection("users").findOne({ email: "rahul.demo@shecook.com" }) ||
                    await db.collection("users").findOne({ role: "customer" });
  if (!customerA) {
    throw new Error("Seed customer not found in DB. Run npm run seed first.");
  }

  // 2. Resolve or create customer B for tenant isolation testing
  let customerB = await db.collection("users").findOne({ email: "customer_b_api_test@shecook.internal" });
  if (!customerB) {
    const passwordHash = await bcrypt.hash("Customer123!", 10);
    const result = await db.collection("users").insertOne({
      name: "Rohan Varma",
      email: "customer_b_api_test@shecook.internal",
      passwordHash,
      role: "customer",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customerB = await db.collection("users").findOne({ _id: result.insertedId });
  }

  // 3. Resolve seller and dishes
  const seller = await db.collection("sellers").findOne({});
  const dishA = await db.collection("dishes").findOne({ sellerId: seller._id });
  const dishB = await db.collection("dishes").findOne({ sellerId: seller._id, _id: { $ne: dishA._id } }) ||
                await db.collection("dishes").findOne({ _id: { $ne: dishA._id } });

  // 4. Authenticate Customer A and Customer B
  console.log("Authenticating test customers...");
  const authA = await loginUser(customerA.email, "Customer123!");
  const authB = await loginUser(customerB.email, "Customer123!");

  assert(authA.status === 200 && !!authA.cookie, "Customer A logged in successfully");
  assert(authB.status === 200 && !!authB.cookie, "Customer B logged in successfully");

  const headersA = {
    "Content-Type": "application/json",
    Cookie: authA.cookie,
  };

  const headersB = {
    "Content-Type": "application/json",
    Cookie: authB.cookie,
  };

  const testArtifacts = {
    orderIds: [],
    reviewIds: [],
    userIds: [customerB._id],
  };

  try {
    // =========================================================================
    // DOMAIN 1: Security & Authentication Gates
    // =========================================================================
    console.log("\n--- DOMAIN 1: Authentication & Access Control ---");

    // 1.1 POST /api/reviews without auth
    const unauthPost = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating: 5, comment: "Great food!" }),
    });
    const unauthPostJson = await unauthPost.json();
    assert(unauthPost.status === 401, "POST /api/reviews without auth returns HTTP 401");
    assert(unauthPostJson.error?.code === "UNAUTHORIZED", "Error code is UNAUTHORIZED");

    // 1.2 GET /api/reviews/mine without auth
    const unauthMine = await fetch(`${BASE_URL}/api/reviews/mine`);
    assert(unauthMine.status === 401, "GET /api/reviews/mine without auth returns HTTP 401");

    // 1.3 GET /api/reviews/eligible without auth
    const unauthEligible = await fetch(`${BASE_URL}/api/reviews/eligible`);
    assert(unauthEligible.status === 401, "GET /api/reviews/eligible without auth returns HTTP 401");

    // 1.4 GET /api/reviews/dish/[dishId] public access
    const publicDishReviews = await fetch(`${BASE_URL}/api/reviews/dish/${dishA._id.toString()}`);
    assert(publicDishReviews.status === 200, "GET /api/reviews/dish/[dishId] is accessible publicly (HTTP 200)");

    // =========================================================================
    // DOMAIN 2: POST /api/reviews Input Validation
    // =========================================================================
    console.log("\n--- DOMAIN 2: Input Validation (POST /api/reviews) ---");

    // 2.1 Empty body
    const emptyBodyRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({}),
    });
    assert(emptyBodyRes.status === 400, "Empty payload returns HTTP 400");

    // 2.2 Invalid rating (out of range, float, string)
    const invalidRatingRes1 = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: new mongoose.Types.ObjectId().toString(),
        dishId: dishA._id.toString(),
        rating: 0,
        comment: "Test review comment text.",
      }),
    });
    assert(invalidRatingRes1.status === 400, "Rating = 0 (< 1) returns HTTP 400");

    const invalidRatingRes2 = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: new mongoose.Types.ObjectId().toString(),
        dishId: dishA._id.toString(),
        rating: 6,
        comment: "Test review comment text.",
      }),
    });
    assert(invalidRatingRes2.status === 400, "Rating = 6 (> 5) returns HTTP 400");

    const invalidRatingRes3 = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: new mongoose.Types.ObjectId().toString(),
        dishId: dishA._id.toString(),
        rating: 3.5,
        comment: "Test review comment text.",
      }),
    });
    assert(invalidRatingRes3.status === 400, "Float rating (3.5) returns HTTP 400");

    // 2.3 Invalid comment length (< 5, > 1000, whitespace)
    const shortCommentRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: new mongoose.Types.ObjectId().toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "yum",
      }),
    });
    assert(shortCommentRes.status === 400, "Comment < 5 chars returns HTTP 400");

    const whitespaceCommentRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: new mongoose.Types.ObjectId().toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "          ",
      }),
    });
    assert(whitespaceCommentRes.status === 400, "Whitespace-only comment returns HTTP 400");

    // 2.4 Malformed ObjectId
    const malformedIdRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: "invalid-id-123",
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "Valid review comment text.",
      }),
    });
    assert(malformedIdRes.status === 400, "Malformed orderId returns HTTP 400");

    // =========================================================================
    // DOMAIN 3: Verified Purchase Rules Enforcement (POST /api/reviews)
    // =========================================================================
    console.log("\n--- DOMAIN 3: Verified Purchase Rules (POST /api/reviews) ---");

    // Setup: Create test orders in MongoDB representing various business states
    // State 1: Delivered & Paid Order for Customer A (Eligible)
    const deliveredPaidOrderRes = await db.collection("orders").insertOne({
      orderNumber: `ORD-API-VERIFY-${Date.now()}`,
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
      paymentStatus: "paid", // Paid!
      orderStatus: "delivered", // Delivered!
      deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
      paidAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const deliveredPaidOrderId = deliveredPaidOrderRes.insertedId;
    testArtifacts.orderIds.push(deliveredPaidOrderId);

    // State 2: Undelivered Order (preparing)
    const undeliveredOrderRes = await db.collection("orders").insertOne({
      orderNumber: `ORD-API-PREP-${Date.now()}`,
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
      paymentStatus: "paid",
      orderStatus: "preparing", // Not delivered!
      deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testArtifacts.orderIds.push(undeliveredOrderRes.insertedId);

    // State 3: Delivered but Unpaid Order (COD cash not yet collected)
    const unpaidOrderRes = await db.collection("orders").insertOne({
      orderNumber: `ORD-API-UNPAID-${Date.now()}`,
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
      paymentStatus: "pending", // Unpaid!
      orderStatus: "delivered",
      deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testArtifacts.orderIds.push(unpaidOrderRes.insertedId);

    // State 4: Cancelled Order
    const cancelledOrderRes = await db.collection("orders").insertOne({
      orderNumber: `ORD-API-CANC-${Date.now()}`,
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
      orderStatus: "cancelled", // Cancelled!
      deliveryDetails: { customerName: customerA.name, customerPhone: "9876543210", deliveryAddress: "Test House" },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testArtifacts.orderIds.push(cancelledOrderRes.insertedId);

    // State 5: Guest Order
    const guestOrderRes = await db.collection("orders").insertOne({
      orderNumber: `ORD-API-GUEST-${Date.now()}`,
      customerId: null, // Guest!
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
      deliveryDetails: { customerName: "Guest User", customerPhone: "9876543210", deliveryAddress: "Test House" },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testArtifacts.orderIds.push(guestOrderRes.insertedId);

    // 3.1 Attempt review on Guest Order -> HTTP 403
    const guestReviewRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: guestOrderRes.insertedId.toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "Trying to review guest order.",
      }),
    });
    assert(guestReviewRes.status === 403, "Review on guest order rejected with HTTP 403 (GUEST_ORDER_NOT_ALLOWED)");

    // 3.2 Attempt review on Customer A's order by Customer B -> HTTP 403
    const crossCustomerRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersB,
      body: JSON.stringify({
        orderId: deliveredPaidOrderId.toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "Customer B attempting to review Customer A order.",
      }),
    });
    assert(crossCustomerRes.status === 403, "Cross-customer review attempt rejected with HTTP 403 (ORDER_NOT_OWNED)");

    // 3.3 Attempt review on Undelivered Order -> HTTP 400
    const undeliveredReviewRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: undeliveredOrderRes.insertedId.toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "Trying to review undelivered food.",
      }),
    });
    assert(undeliveredReviewRes.status === 400, "Review on undelivered order rejected with HTTP 400 (ORDER_NOT_DELIVERED)");

    // 3.4 Attempt review on Unpaid Order -> HTTP 400
    const unpaidReviewRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: unpaidOrderRes.insertedId.toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "Trying to review unpaid order.",
      }),
    });
    assert(unpaidReviewRes.status === 400, "Review on unpaid order rejected with HTTP 400 (ORDER_NOT_PAID)");

    // 3.5 Attempt review on Cancelled Order -> HTTP 400
    const cancelledReviewRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: cancelledOrderRes.insertedId.toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "Trying to review cancelled order.",
      }),
    });
    assert(cancelledReviewRes.status === 400, "Review on cancelled order rejected with HTTP 400 (ORDER_CANCELLED)");

    // 3.6 Attempt review on incorrect dish ID (dish not in order items) -> HTTP 400
    if (dishB) {
      const incorrectDishRes = await fetch(`${BASE_URL}/api/reviews`, {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({
          orderId: deliveredPaidOrderId.toString(),
          dishId: dishB._id.toString(),
          rating: 5,
          comment: "Dish was not ordered in this order.",
        }),
      });
      assert(incorrectDishRes.status === 400, "Dish not in order items rejected with HTTP 400 (DISH_NOT_IN_ORDER)");
    }

    // =========================================================================
    // DOMAIN 4: Valid Review Submission & Mass Assignment Prevention
    // =========================================================================
    console.log("\n--- DOMAIN 4: Valid Submission & Anti-Tamper ---");

    // 4.1 Submit valid review with attempted mass assignment tampering
    const validSubmitRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: deliveredPaidOrderId.toString(),
        dishId: dishA._id.toString(),
        rating: 5,
        comment: "Absolutely authentic Punjabi flavor, hot and fresh!",
        // Attempted tampering: client tries to claim published status and fake seller
        reviewStatus: "published",
        isVerifiedPurchase: false,
        sellerId: new mongoose.Types.ObjectId().toString(),
        customerId: new mongoose.Types.ObjectId().toString(),
      }),
    });

    const validSubmitJson = await validSubmitRes.json();
    assert(validSubmitRes.status === 201, "Valid review creation returns HTTP 201 Created");
    assert(validSubmitJson.success === true, "Response reports success: true");

    const newReview = validSubmitJson.data;
    testArtifacts.reviewIds.push(new mongoose.Types.ObjectId(newReview.id));

    // Anti-tamper assertions
    assert(newReview.isVerifiedPurchase === true, "isVerifiedPurchase is authoritatively set to true by server");
    assert(newReview.reviewStatus === "pending", "reviewStatus strictly set to 'pending' (client 'published' ignored)");
    assert(newReview.sellerId === seller._id.toString(), "sellerId derived from authoritative dish record (client sellerId ignored)");

    // 4.2 Duplicate Review Prevention (same customer, same order, same dish)
    const duplicateSubmitRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({
        orderId: deliveredPaidOrderId.toString(),
        dishId: dishA._id.toString(),
        rating: 4,
        comment: "Trying to submit duplicate review for the same dish.",
      }),
    });
    const duplicateJson = await duplicateSubmitRes.json();
    assert(duplicateSubmitRes.status === 409, "Duplicate review rejected with HTTP 409 Conflict");
    assert(duplicateJson.error?.code === "ALREADY_REVIEWED" || duplicateJson.error?.code === "DUPLICATE_REVIEW", "Duplicate error code returned");

    // =========================================================================
    // DOMAIN 5: Public Dish Reviews (GET /api/reviews/dish/[dishId])
    // =========================================================================
    console.log("\n--- DOMAIN 5: Public Dish Reviews ---");

    // 5.1 Invalid dishId returns 400
    const invalidDishParamRes = await fetch(`${BASE_URL}/api/reviews/dish/invalid-dish-id`);
    assert(invalidDishParamRes.status === 400, "GET /api/reviews/dish/invalid-id returns HTTP 400");

    // 5.2 Non-existent dishId returns 404
    const notFoundDishRes = await fetch(`${BASE_URL}/api/reviews/dish/${new mongoose.Types.ObjectId().toString()}`);
    assert(notFoundDishRes.status === 404, "GET /api/reviews/dish/[non-existent] returns HTTP 404");

    // 5.3 Pending review is NOT exposed on public dish page
    const publicReviewsBeforePublish = await fetch(`${BASE_URL}/api/reviews/dish/${dishA._id.toString()}`);
    const publicJson1 = await publicReviewsBeforePublish.json();
    const hasPendingReview = publicJson1.data.some((r) => r.id === newReview.id);
    assert(hasPendingReview === false, "Newly created 'pending' review is NOT exposed publicly");

    // 5.4 Publish the review in DB and verify public appearance & privacy masking
    await db.collection("reviews").updateOne(
      { _id: new mongoose.Types.ObjectId(newReview.id) },
      { $set: { reviewStatus: "published" } }
    );

    const publicReviewsAfterPublish = await fetch(`${BASE_URL}/api/reviews/dish/${dishA._id.toString()}`);
    const publicJson2 = await publicReviewsAfterPublish.json();
    const publishedReview = publicJson2.data.find((r) => r.id === newReview.id);

    assert(publishedReview !== undefined, "Published review now appears in public dish reviews");
    assert(publishedReview.rating === 5, "Rating matches published review");
    assert(publishedReview.isVerifiedPurchase === true, "isVerifiedPurchase is true in public response");
    assert(typeof publishedReview.customerName === "string" && publishedReview.customerName.length > 0, "Customer display name is present");
    // Privacy check: ensure email or phone is not in public response
    assert(publishedReview.email === undefined, "Customer email is NOT exposed in public review");
    assert(publishedReview.phone === undefined, "Customer phone is NOT exposed in public review");

    // 5.5 Pagination structure
    assert(publicJson2.pagination !== undefined, "Public dish reviews include pagination metadata");
    assert(typeof publicJson2.pagination.total === "number", "Pagination total count present");

    // =========================================================================
    // DOMAIN 6: Customer's Review History (GET /api/reviews/mine)
    // =========================================================================
    console.log("\n--- DOMAIN 6: Customer Review History (GET /api/reviews/mine) ---");

    // 6.1 Customer A review history
    const mineResA = await fetch(`${BASE_URL}/api/reviews/mine`, { headers: headersA });
    const mineJsonA = await mineResA.json();
    assert(mineResA.status === 200, "Customer A GET /api/reviews/mine returns HTTP 200");
    assert(mineJsonA.success === true, "Customer A history response success: true");

    const reviewInMineA = mineJsonA.data.find((r) => r.id === newReview.id);
    assert(reviewInMineA !== undefined, "Customer A sees their own review in history");
    assert(reviewInMineA.dishName !== undefined, "History item includes dishName");
    assert(reviewInMineA.sellerName !== undefined, "History item includes sellerName");
    assert(reviewInMineA.moderationStatus === "published", "History item includes moderationStatus");

    // 6.2 Customer B review history (tenant isolation)
    const mineResB = await fetch(`${BASE_URL}/api/reviews/mine`, { headers: headersB });
    const mineJsonB = await mineResB.json();
    assert(mineResB.status === 200, "Customer B GET /api/reviews/mine returns HTTP 200");
    const customerBSeesA = mineJsonB.data.some((r) => r.id === newReview.id);
    assert(customerBSeesA === false, "Customer B CANNOT see Customer A's reviews (strict tenant isolation)");

    // =========================================================================
    // DOMAIN 7: Review Eligibility Discovery (GET /api/reviews/eligible)
    // =========================================================================
    console.log("\n--- DOMAIN 7: Review Eligibility Endpoint (GET /api/reviews/eligible) ---");

    // 7.1 Customer A has already reviewed dishA in deliveredPaidOrderId, so dishA should be excluded!
    const eligibleResA1 = await fetch(`${BASE_URL}/api/reviews/eligible`, { headers: headersA });
    const eligibleJsonA1 = await eligibleResA1.json();
    assert(eligibleResA1.status === 200, "GET /api/reviews/eligible returns HTTP 200");
    assert(eligibleJsonA1.success === true, "Eligibility response success: true");

    const isDishAEligible = eligibleJsonA1.data.eligibleItems.some(
      (item) => item.orderId === deliveredPaidOrderId.toString() && item.dishId === dishA._id.toString()
    );
    assert(isDishAEligible === false, "Already-reviewed dish is strictly excluded from eligible items");

    // 7.2 Create an eligible delivered & paid order for Customer A with dishB
    if (dishB) {
      const eligibleOrderRes = await db.collection("orders").insertOne({
        orderNumber: `ORD-ELIG-${Date.now()}`,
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
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      testArtifacts.orderIds.push(eligibleOrderRes.insertedId);

      const eligibleResA2 = await fetch(`${BASE_URL}/api/reviews/eligible`, { headers: headersA });
      const eligibleJsonA2 = await eligibleResA2.json();

      const foundEligibleDishB = eligibleJsonA2.data.eligibleItems.find(
        (item) => item.dishId === dishB._id.toString() && item.orderId === eligibleOrderRes.insertedId.toString()
      );
      assert(foundEligibleDishB !== undefined, "Unreviewed delivered & paid dish appears in eligible items");
      assert(foundEligibleDishB.sellerName !== undefined, "Eligible item includes sellerName");
      assert(foundEligibleDishB.orderNumber !== undefined, "Eligible item includes orderNumber");

      // 7.3 Customer B does not see Customer A's eligible items
      const eligibleResB = await fetch(`${BASE_URL}/api/reviews/eligible`, { headers: headersB });
      const eligibleJsonB = await eligibleResB.json();
      const customerBSeesDishB = eligibleJsonB.data.eligibleItems.some(
        (item) => item.orderId === eligibleOrderRes.insertedId.toString()
      );
      assert(customerBSeesDishB === false, "Customer B cannot see Customer A's eligible review orders");
    }

  } finally {
    // =========================================================================
    // CLEANUP
    // =========================================================================
    console.log("\n--- Cleaning up temporary test artifacts ---");
    if (testArtifacts.reviewIds.length > 0) {
      await db.collection("reviews").deleteMany({ _id: { $in: testArtifacts.reviewIds } });
    }
    if (testArtifacts.orderIds.length > 0) {
      await db.collection("orders").deleteMany({ _id: { $in: testArtifacts.orderIds } });
    }
    if (testArtifacts.userIds.length > 0) {
      await db.collection("users").deleteMany({ _id: { $in: testArtifacts.userIds } });
    }
    console.log("Cleanup completed.");
    await mongoose.disconnect();
  }

  console.log("\n=======================================================");
  console.log(`  STAGE 5 TASK 2 TEST SUMMARY:`);
  console.log(`  TOTAL:  ${totalTests}`);
  console.log(`  PASSED: ${passedTests}`);
  console.log(`  FAILED: ${failedTests}`);
  console.log("=======================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runApiTests().catch((err) => {
  console.error("Test execution encountered an error:", err);
  process.exit(1);
});

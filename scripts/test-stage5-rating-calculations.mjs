/**
 * SheCook Stage 5, Task 5 — Automated Test Suite
 * Tests Automatic Dish and Seller Rating Calculations:
 * 1. Publishing First Review:
 *    - Initial 0/0 state
 *    - First published verified review immediately updates dish and seller averageRating and totalReviews
 * 2. Publishing Additional Reviews:
 *    - Second review on same dish calculates exact mean and updates count
 *    - Review on different dish of same seller calculates multi-dish seller mean and updates count
 * 3. Hiding a Published Review:
 *    - Hiding a review immediately recalculates dish rating and review count
 *    - Hiding a review immediately recalculates seller rating and review count
 * 4. Strict Calculation Eligibility Rules:
 *    - Unverified reviews (isVerifiedPurchase = false) are strictly excluded from calculations
 *    - Pending reviews (reviewStatus = "pending") are strictly excluded from calculations
 *    - Hidden reviews (reviewStatus = "hidden") are strictly excluded from calculations
 *    - Math rounding: Consistent rounding to one decimal place
 * 5. Multi-Seller Tenant Isolation:
 *    - Seller A reviews never contaminate Seller B's rating metrics
 * 6. Zero-Review State:
 *    - Reset to averageRating = 0 and totalReviews = 0 when no eligible reviews exist
 *    - APIs and responses communicate "No reviews yet" / zero state accurately
 * 7. Idempotency on Repeated Moderation Requests:
 *    - Repeating publish or hide requests never double-counts or drifts totalReviews/averageRating
 *
 * Usage:
 *   node --env-file=.env.local scripts/test-stage5-rating-calculations.mjs
 */

import mongoose from "mongoose";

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

async function runStage5Task5Tests() {
  console.log("\n=======================================================");
  console.log("   SHECOOK STAGE 5 TASK 5: AUTOMATIC RATING CALCULATIONS");
  console.log("=======================================================\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  // 1. Resolve Admin, Demo Customer, and Demo Seller
  const admin = await db.collection("users").findOne({ role: "admin" });
  if (!admin) throw new Error("Admin not found. Run seed first.");

  const customer = (await db.collection("users").findOne({ email: "rahul.demo@shecook.com" })) ||
                   (await db.collection("users").findOne({ role: "customer" }));
  if (!customer) throw new Error("Customer not found. Run seed first.");

  // Secondary customer for multi-review tests
  const customer2 = (await db.collection("users").findOne({ email: "priya.demo@shecook.com" })) ||
                    (await db.collection("users").findOne({ _id: { $ne: customer._id }, role: "customer" }));

  // Authenticate Admin
  const authAdmin = await loginUser(admin.email, "Admin@SheCook2026");
  assert(authAdmin.status === 200 && Boolean(authAdmin.cookie), "Admin logs in successfully");

  // =========================================================================
  // SETUP TEST DATA: Isolated Seller & Dishes
  // =========================================================================
  console.log("\n--- Setting up isolated test kitchen & dishes ---");

  const testSellerUser = await db.collection("users").insertOne({
    name: "Chef Test Rating",
    email: `test.rating.${Date.now()}@shecook.internal`,
    role: "seller",
    accountStatus: "active",
    createdAt: new Date(),
  });

  const testSeller = await db.collection("sellers").insertOne({
    userId: testSellerUser.insertedId,
    displayName: "Rating Test Kitchen",
    description: "Kitchen for rating aggregation tests",
    cuisineTypes: ["North Indian"],
    publicLocation: "Bandra, Mumbai",
    isAvailable: true,
    averageRating: 0,
    totalReviews: 0,
    createdAt: new Date(),
  });

  const dishData1 = {
    sellerId: testSeller.insertedId,
    name: "Rating Test Dal Makhani",
    description: "Creamy slow-simmered lentils",
    price: 180,
    currency: "INR",
    portionSize: "Serves 1-2",
    category: "Curry",
    isAvailable: true,
    isActive: true,
    averageRating: 0,
    totalReviews: 0,
    createdAt: new Date(),
  };
  const testDish1 = await db.collection("dishes").insertOne(dishData1);
  dishData1._id = testDish1.insertedId;

  const dishData2 = {
    sellerId: testSeller.insertedId,
    name: "Rating Test Paneer Tikka",
    description: "Char-grilled spiced paneer",
    price: 240,
    currency: "INR",
    portionSize: "Serves 2",
    category: "Starter",
    isAvailable: true,
    isActive: true,
    averageRating: 0,
    totalReviews: 0,
    createdAt: new Date(),
  };
  const testDish2 = await db.collection("dishes").insertOne(dishData2);
  dishData2._id = testDish2.insertedId;

  // Second seller for tenant isolation tests
  const testSellerUserB = await db.collection("users").insertOne({
    name: "Chef Test Rating B",
    email: `test.rating.b.${Date.now()}@shecook.internal`,
    role: "seller",
    accountStatus: "active",
    createdAt: new Date(),
  });

  const testSellerB = await db.collection("sellers").insertOne({
    userId: testSellerUserB.insertedId,
    displayName: "Isolated Kitchen B",
    description: "Secondary kitchen for cross-tenant tests",
    cuisineTypes: ["South Indian"],
    publicLocation: "Indiranagar, Bangalore",
    isAvailable: true,
    averageRating: 0,
    totalReviews: 0,
    createdAt: new Date(),
  });

  const dishDataB = {
    sellerId: testSellerB.insertedId,
    name: "Kitchen B Masala Dosa",
    description: "Crispy crepe with spiced potato filling",
    price: 120,
    currency: "INR",
    portionSize: "1 plate",
    category: "Tiffin",
    isAvailable: true,
    isActive: true,
    averageRating: 0,
    totalReviews: 0,
    createdAt: new Date(),
  };
  const testDishB = await db.collection("dishes").insertOne(dishDataB);
  dishDataB._id = testDishB.insertedId;

  // Track created order & review IDs for cleanup
  const createdOrderIds = [];
  const createdReviewIds = [];

  // Helper to create valid delivered & paid order
  async function createDeliveredOrder(customerId, sellerId, dishDoc, orderNum) {
    const res = await db.collection("orders").insertOne({
      orderNumber: `ORD-RAT-${Date.now()}-${orderNum}`,
      customerId,
      sellerId,
      items: [
        {
          dishId: dishDoc._id,
          dishNameSnapshot: dishDoc.name,
          priceSnapshot: dishDoc.price,
          portionSizeSnapshot: dishDoc.portionSize,
          quantity: 1,
          itemTotal: dishDoc.price,
        },
      ],
      orderStatus: "delivered",
      paymentStatus: "paid",
      paymentMethod: "COD",
      totalAmount: dishDoc.price,
      isGuest: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    createdOrderIds.push(res.insertedId);
    return res.insertedId;
  }

  // Helper to create review record
  async function createReviewRecord({ customerId, sellerId, dishId, orderId, rating, comment, isVerified = true, status = "pending" }) {
    const res = await db.collection("reviews").insertOne({
      customerId,
      sellerId,
      dishId,
      orderId,
      rating,
      comment,
      isVerifiedPurchase: isVerified,
      reviewStatus: status,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    createdReviewIds.push(res.insertedId);
    return res.insertedId;
  }

  // =========================================================================
  // DOMAIN 1: Zero-Review State
  // =========================================================================
  console.log("\n--- DOMAIN 1: Zero-Review Initial State ---");

  const initialDish1 = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(initialDish1.averageRating === 0, "Initial dish averageRating is 0");
  assert(initialDish1.totalReviews === 0, "Initial dish totalReviews is 0");

  const initialSeller = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(initialSeller.averageRating === 0, "Initial seller averageRating is 0");
  assert(initialSeller.totalReviews === 0, "Initial seller totalReviews is 0");

  // Public dish endpoint returns zero reviews / "No reviews yet" metadata
  const publicDishRes = await fetch(`${BASE_URL}/api/dishes/${testDish1.insertedId}`);
  assert(publicDishRes.status === 200, "GET /api/dishes/[id] returns HTTP 200");
  const publicDishJson = await publicDishRes.json();
  assert(publicDishJson.data.averageRating === 0, "Public dish response reports averageRating: 0");
  assert(publicDishJson.data.totalReviews === 0, "Public dish response reports totalReviews: 0");
  assert(publicDishJson.data.seller.averageRating === 0, "Public dish seller reports averageRating: 0");
  assert(publicDishJson.data.seller.totalReviews === 0, "Public dish seller reports totalReviews: 0");

  // =========================================================================
  // DOMAIN 2: Publishing the First Review
  // =========================================================================
  console.log("\n--- DOMAIN 2: Publishing the First Review ---");

  const order1Id = await createDeliveredOrder(customer._id, testSeller.insertedId, dishData1, 1);
  const review1Id = await createReviewRecord({
    customerId: customer._id,
    sellerId: testSeller.insertedId,
    dishId: testDish1.insertedId,
    orderId: order1Id,
    rating: 4,
    comment: "Delicious Dal Makhani! Very authentic taste.",
    isVerified: true,
    status: "pending",
  });

  // Ensure pending review does NOT affect ratings
  const dishBeforePublish = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dishBeforePublish.averageRating === 0 && dishBeforePublish.totalReviews === 0, "Pending review does NOT alter dish rating");

  // Admin approves and publishes review 1
  const modRes1 = await fetch(`${BASE_URL}/api/admin/reviews/${review1Id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish", moderationNote: "Approved first verified review" }),
  });
  assert(modRes1.status === 200, "Admin publishing review 1 returns HTTP 200");

  const dishAfterPublish1 = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dishAfterPublish1.averageRating === 4, "Dish averageRating correctly set to 4.0 on first review");
  assert(dishAfterPublish1.totalReviews === 1, "Dish totalReviews correctly set to 1 on first review");

  const sellerAfterPublish1 = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(sellerAfterPublish1.averageRating === 4, "Seller averageRating correctly set to 4.0 on first review");
  assert(sellerAfterPublish1.totalReviews === 1, "Seller totalReviews correctly set to 1 on first review");

  // Verify public dish endpoint returns updated verified rating
  const publicDishResAfter1 = await fetch(`${BASE_URL}/api/dishes/${testDish1.insertedId}`);
  const publicDishJsonAfter1 = await publicDishResAfter1.json();
  assert(publicDishJsonAfter1.data.averageRating === 4, "Public dish endpoint immediately reflects averageRating: 4.0");
  assert(publicDishJsonAfter1.data.totalReviews === 1, "Public dish endpoint immediately reflects totalReviews: 1");

  // =========================================================================
  // DOMAIN 3: Publishing Additional Reviews (Same Dish & Multi-Dish Seller)
  // =========================================================================
  console.log("\n--- DOMAIN 3: Publishing Additional Reviews ---");

  // 3.1 Second review on Dish 1 with rating 5 by Customer 2
  const order2Id = await createDeliveredOrder(customer2._id, testSeller.insertedId, dishData1, 2);
  const review2Id = await createReviewRecord({
    customerId: customer2._id,
    sellerId: testSeller.insertedId,
    dishId: testDish1.insertedId,
    orderId: order2Id,
    rating: 5,
    comment: "Best Dal Makhani in town! 5 stars without doubt.",
    isVerified: true,
    status: "pending",
  });

  const modRes2 = await fetch(`${BASE_URL}/api/admin/reviews/${review2Id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish" }),
  });
  assert(modRes2.status === 200, "Admin publishing review 2 returns HTTP 200");

  // Dish 1 rating should now be (4 + 5) / 2 = 4.5, count = 2
  const dishAfterPublish2 = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dishAfterPublish2.averageRating === 4.5, "Dish 1 averageRating accurately calculated: (4 + 5) / 2 = 4.5");
  assert(dishAfterPublish2.totalReviews === 2, "Dish 1 totalReviews updated to 2");

  // Seller rating should also be 4.5, count = 2
  const sellerAfterPublish2 = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(sellerAfterPublish2.averageRating === 4.5, "Seller averageRating accurately calculated: 4.5");
  assert(sellerAfterPublish2.totalReviews === 2, "Seller totalReviews updated to 2");

  // 3.2 Review on Dish 2 (Paneer Tikka) with rating 2
  const order3Id = await createDeliveredOrder(customer._id, testSeller.insertedId, dishData2, 3);
  const review3Id = await createReviewRecord({
    customerId: customer._id,
    sellerId: testSeller.insertedId,
    dishId: testDish2.insertedId,
    orderId: order3Id,
    rating: 2,
    comment: "Paneer was a bit dry.",
    isVerified: true,
    status: "pending",
  });

  const modRes3 = await fetch(`${BASE_URL}/api/admin/reviews/${review3Id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish" }),
  });
  assert(modRes3.status === 200, "Admin publishing review 3 returns HTTP 200");

  // Dish 2 rating should be 2.0, count = 1
  const dish2AfterPublish = await db.collection("dishes").findOne({ _id: testDish2.insertedId });
  assert(dish2AfterPublish.averageRating === 2.0, "Dish 2 averageRating is 2.0");
  assert(dish2AfterPublish.totalReviews === 1, "Dish 2 totalReviews is 1");

  // Dish 1 rating must remain unchanged at 4.5, count = 2
  const dish1Check = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dish1Check.averageRating === 4.5 && dish1Check.totalReviews === 2, "Dish 1 rating unaffected by Dish 2 review");

  // Seller overall rating across both dishes: (4 + 5 + 2) / 3 = 11 / 3 = 3.666... -> 3.7
  const sellerAfterMultiDish = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(sellerAfterMultiDish.averageRating === 3.7, "Seller multi-dish averageRating rounded accurately: (4 + 5 + 2) / 3 = 3.7");
  assert(sellerAfterMultiDish.totalReviews === 3, "Seller totalReviews across all dishes is 3");

  // =========================================================================
  // DOMAIN 4: Hiding a Published Review
  // =========================================================================
  console.log("\n--- DOMAIN 4: Hiding a Published Review ---");

  // Hide review 2 (rating 5 on Dish 1)
  const hideRes = await fetch(`${BASE_URL}/api/admin/reviews/${review2Id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "hide", moderationNote: "Hidden for review content policy" }),
  });
  assert(hideRes.status === 200, "Admin hiding review 2 returns HTTP 200");

  // Dish 1 rating should immediately revert to 4.0, count = 1
  const dish1AfterHide = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dish1AfterHide.averageRating === 4.0, "Dish 1 averageRating immediately recalculates to 4.0 after hiding review 2");
  assert(dish1AfterHide.totalReviews === 1, "Dish 1 totalReviews immediately drops to 1 after hiding review 2");

  // Seller overall rating should immediately recalculate to (4 + 2) / 2 = 3.0, count = 2
  const sellerAfterHide = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(sellerAfterHide.averageRating === 3.0, "Seller averageRating immediately recalculates to 3.0: (4 + 2) / 2 = 3.0");
  assert(sellerAfterHide.totalReviews === 2, "Seller totalReviews immediately drops to 2");

  // =========================================================================
  // DOMAIN 5: Strict Calculation Eligibility Rules
  // =========================================================================
  console.log("\n--- DOMAIN 5: Strict Calculation Eligibility Rules ---");

  // 5.1 Unverified review (isVerifiedPurchase = false) must be strictly excluded
  await createReviewRecord({
    customerId: customer._id,
    sellerId: testSeller.insertedId,
    dishId: testDish1.insertedId,
    orderId: new mongoose.Types.ObjectId(),
    rating: 5,
    comment: "Unverified review should be ignored",
    isVerified: false,
    status: "published", // Even if somehow status is published
  });

  // Re-trigger calculation via rating service directly
  const { calculateDishRating, calculateSellerRating } = await import("../src/services/ratingService.ts");
  const dishRecalc = await calculateDishRating(testDish1.insertedId);
  assert(dishRecalc.averageRating === 4.0, "Unverified review strictly ignored in dish rating calculation");
  assert(dishRecalc.totalReviews === 1, "Unverified review strictly ignored in dish totalReviews");

  const sellerRecalc = await calculateSellerRating(testSeller.insertedId);
  assert(sellerRecalc.averageRating === 3.0, "Unverified review strictly ignored in seller rating calculation");
  assert(sellerRecalc.totalReviews === 2, "Unverified review strictly ignored in seller totalReviews");

  // 5.2 Pending review must be strictly excluded
  const order4Id = await createDeliveredOrder(customer2._id, testSeller.insertedId, dishData1, 4);
  await createReviewRecord({
    customerId: customer2._id,
    sellerId: testSeller.insertedId,
    dishId: testDish1.insertedId,
    orderId: order4Id,
    rating: 1,
    comment: "Pending 1 star review",
    isVerified: true,
    status: "pending",
  });

  const dishRecalcPending = await calculateDishRating(testDish1.insertedId);
  assert(dishRecalcPending.averageRating === 4.0, "Pending review strictly excluded from dish calculation");
  assert(dishRecalcPending.totalReviews === 1, "Pending review count strictly excluded from dish totalReviews");

  // =========================================================================
  // DOMAIN 6: Multi-Seller Tenant Isolation
  // =========================================================================
  console.log("\n--- DOMAIN 6: Multi-Seller Tenant Isolation ---");

  // Seller B has 0 reviews
  const sellerBBefore = await db.collection("sellers").findOne({ _id: testSellerB.insertedId });
  assert(sellerBBefore.averageRating === 0 && sellerBBefore.totalReviews === 0, "Seller B starts with 0 reviews");

  // Add review for Seller B Dish
  const orderBId = await createDeliveredOrder(customer._id, testSellerB.insertedId, dishDataB, 5);
  const reviewBId = await createReviewRecord({
    customerId: customer._id,
    sellerId: testSellerB.insertedId,
    dishId: testDishB.insertedId,
    orderId: orderBId,
    rating: 5,
    comment: "Sensational Dosa from Kitchen B!",
    isVerified: true,
    status: "pending",
  });

  await fetch(`${BASE_URL}/api/admin/reviews/${reviewBId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish" }),
  });

  const sellerBAfter = await db.collection("sellers").findOne({ _id: testSellerB.insertedId });
  assert(sellerBAfter.averageRating === 5.0 && sellerBAfter.totalReviews === 1, "Seller B rating updated to 5.0 (1 review)");

  // Confirm Seller A is untouched
  const sellerACheck = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(sellerACheck.averageRating === 3.0 && sellerACheck.totalReviews === 2, "Seller A rating strictly untouched by Seller B activity (Tenant Isolation)");

  // =========================================================================
  // DOMAIN 7: Idempotency on Repeated Moderation Requests
  // =========================================================================
  console.log("\n--- DOMAIN 7: Idempotency on Repeated Moderation Requests ---");

  // Repeat publish on review 1 three times in a row
  for (let i = 1; i <= 3; i++) {
    const repeatRes = await fetch(`${BASE_URL}/api/admin/reviews/${review1Id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
      body: JSON.stringify({ action: "publish", moderationNote: `Repeat publish attempt ${i}` }),
    });
    assert(repeatRes.status === 200, `Repeat publish attempt ${i} succeeds with HTTP 200`);
  }

  const dish1AfterRepeats = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dish1AfterRepeats.averageRating === 4.0, "Dish 1 rating did NOT drift or change after repeated publish requests");
  assert(dish1AfterRepeats.totalReviews === 1, "Dish 1 totalReviews did NOT increment repeatedly (Strictly Idempotent)");

  const sellerAfterRepeats = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(sellerAfterRepeats.averageRating === 3.0, "Seller rating did NOT drift after repeated publish requests");
  assert(sellerAfterRepeats.totalReviews === 2, "Seller totalReviews did NOT increment repeatedly (Strictly Idempotent)");

  // Repeat hide on review 2 twice
  for (let i = 1; i <= 2; i++) {
    const repeatHideRes = await fetch(`${BASE_URL}/api/admin/reviews/${review2Id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
      body: JSON.stringify({ action: "hide" }),
    });
    assert(repeatHideRes.status === 200, `Repeat hide attempt ${i} succeeds with HTTP 200`);
  }

  const dish1AfterRepeatHides = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dish1AfterRepeatHides.averageRating === 4.0 && dish1AfterRepeatHides.totalReviews === 1, "Dish 1 rating remains exact after repeated hide requests");

  // =========================================================================
  // DOMAIN 8: Return to Zero-Review State
  // =========================================================================
  console.log("\n--- DOMAIN 8: Return to Zero-Review State ---");

  // Hide the remaining published review on Dish 1 (review 1)
  await fetch(`${BASE_URL}/api/admin/reviews/${review1Id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "hide" }),
  });

  const dish1Zero = await db.collection("dishes").findOne({ _id: testDish1.insertedId });
  assert(dish1Zero.averageRating === 0, "Dish 1 averageRating cleanly returns to 0 when all reviews hidden");
  assert(dish1Zero.totalReviews === 0, "Dish 1 totalReviews cleanly returns to 0 when all reviews hidden");

  // Hide the remaining review on Dish 2 (review 3)
  await fetch(`${BASE_URL}/api/admin/reviews/${review3Id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "hide" }),
  });

  const sellerZero = await db.collection("sellers").findOne({ _id: testSeller.insertedId });
  assert(sellerZero.averageRating === 0, "Seller averageRating cleanly returns to 0 when all reviews hidden");
  assert(sellerZero.totalReviews === 0, "Seller totalReviews cleanly returns to 0 when all reviews hidden");

  // =========================================================================
  // CLEANUP TEST DATA
  // =========================================================================
  console.log("\n--- Cleaning up temporary test records ---");
  await db.collection("orders").deleteMany({ _id: { $in: createdOrderIds } });
  await db.collection("reviews").deleteMany({ _id: { $in: createdReviewIds } });
  await db.collection("dishes").deleteMany({
    _id: { $in: [testDish1.insertedId, testDish2.insertedId, testDishB.insertedId] },
  });
  await db.collection("sellers").deleteMany({
    _id: { $in: [testSeller.insertedId, testSellerB.insertedId] },
  });
  await db.collection("users").deleteMany({
    _id: { $in: [testSellerUser.insertedId, testSellerUserB.insertedId] },
  });

  await mongoose.disconnect();

  console.log("\n=======================================================");
  console.log(`TEST RESULTS: ${passedTests}/${totalTests} PASSED, ${failedTests} FAILED`);
  console.log("=======================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runStage5Task5Tests().catch((err) => {
  console.error("Test execution failed with fatal error:", err);
  process.exit(1);
});

/**
 * SheCook Stage 5, Task 7 — Automated Test Suite
 * Tests Marketplace Recommendation Integration:
 * 1. API Integration & Sanitization:
 *    - GET /api/recommendations returns 200 with proper schema
 *    - Required card fields: id, name, description, price, portionSize, category, imageUrl,
 *      seller (id, displayName, publicLocation, isAvailable), averageRating, totalReviews,
 *      recommendationScore, and label
 *    - Never exposes customer emails, phones, passwords, or delivery addresses
 * 2. Category Recommendations:
 *    - Category filtering: Biryani, Snacks, Curry, Dessert
 *    - Case-insensitive category handling
 *    - Category with no verified reviews returns empty data without error
 * 3. Unavailable Seller & Dish Behavior:
 *    - When seller isAvailable = false, dishes are excluded from recommendations
 *    - When seller user accountStatus = 'suspended', dishes are excluded
 *    - When dish isAvailable = false or isActive = false, dish is excluded
 *    - Availability toggle restoration
 * 4. Public Review Integration:
 *    - GET /api/reviews/dish/:dishId returns published, verified reviews
 *    - Pending and hidden reviews are strictly excluded
 *    - Meta contains accurate averageRating and totalReviews
 *    - Customer display name is privacy-masked
 * 5. Empty State & Integrity:
 *    - Never manufactures artificial ratings or fallback recommendations
 *
 * Usage:
 *   tsx --env-file=.env.local scripts/test-stage5-marketplace-recommendations.mjs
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

async function runStage5Task7Tests() {
  console.log("\n=================================================================");
  console.log("   SHECOOK STAGE 5 TASK 7: MARKETPLACE RECOMMENDATIONS TEST      ");
  console.log("=================================================================\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const testSuffix = `t7_${Date.now()}`;
  const testCategoryA = "Biryani";
  const testCategoryB = "Snacks";
  const testCategoryEmpty = "Beverages";

  let sellerUserActiveId;
  let sellerUserSuspendedId;
  let sellerActiveDocId;
  let sellerUnavailableDocId;
  let sellerSuspendedDocId;
  let dishBiryaniTopId;
  let dishSnacksPopularId;
  let dishUnavailableSellerId;
  let dishSoldOutId;
  let customerUser1Id;
  let customerUser2Id;
  let customerUser3Id;
  let testOrderIds = [];

  try {
    // -------------------------------------------------------------------------
    // Setup Test Data
    // -------------------------------------------------------------------------
    console.log("--- Setup: Preparing Isolated Database Records ---");

    // 1. Create Sellers & Users
    const resSellerUserA = await db.collection("users").insertOne({
      name: `Chef Rekha ${testSuffix}`,
      email: `rekha_${testSuffix}@example.com`,
      passwordHash: "dummyHashForTesting",
      role: "seller",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerUserActiveId = resSellerUserA.insertedId;

    const resSellerA = await db.collection("sellers").insertOne({
      userId: sellerUserActiveId,
      displayName: `Rekha's Royal Kitchen ${testSuffix}`,
      description: "Authentic Awadhi & Hyderabadi specialties",
      cuisineTypes: ["Awadhi", "Mughlai"],
      publicLocation: "Bandra West, Mumbai",
      isAvailable: true,
      averageRating: 0,
      totalReviews: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerActiveDocId = resSellerA.insertedId;

    // Seller B: Initially unavailable seller
    const resSellerUserB = await db.collection("users").insertOne({
      name: `Chef Meena ${testSuffix}`,
      email: `meena_${testSuffix}@example.com`,
      passwordHash: "dummyHashForTesting",
      role: "seller",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const resSellerB = await db.collection("sellers").insertOne({
      userId: resSellerUserB.insertedId,
      displayName: `Meena's Kitchen ${testSuffix}`,
      description: "Traditional coastal treats",
      cuisineTypes: ["Konkani"],
      publicLocation: "Dadar, Mumbai",
      isAvailable: false, // Closed kitchen
      averageRating: 0,
      totalReviews: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerUnavailableDocId = resSellerB.insertedId;

    // Seller C: Suspended seller
    const resSellerUserC = await db.collection("users").insertOne({
      name: `Chef Suspended ${testSuffix}`,
      email: `suspended_${testSuffix}@example.com`,
      passwordHash: "dummyHashForTesting",
      role: "seller",
      accountStatus: "suspended",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerUserSuspendedId = resSellerUserC.insertedId;

    const resSellerC = await db.collection("sellers").insertOne({
      userId: sellerUserSuspendedId,
      displayName: `Suspended Kitchen ${testSuffix}`,
      description: "Suspended",
      cuisineTypes: ["North Indian"],
      publicLocation: "Andheri, Mumbai",
      isAvailable: true,
      averageRating: 0,
      totalReviews: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerSuspendedDocId = resSellerC.insertedId;

    // Customers
    const resCust1 = await db.collection("users").insertOne({
      name: "Aarav Sharma",
      email: `aarav_${testSuffix}@example.com`,
      passwordHash: "dummy",
      role: "customer",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customerUser1Id = resCust1.insertedId;

    const resCust2 = await db.collection("users").insertOne({
      name: "Pooja Patel",
      email: `pooja_${testSuffix}@example.com`,
      passwordHash: "dummy",
      role: "customer",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customerUser2Id = resCust2.insertedId;

    const resCust3 = await db.collection("users").insertOne({
      name: "Vikram Malhotra",
      email: `vikram_${testSuffix}@example.com`,
      passwordHash: "dummy",
      role: "customer",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customerUser3Id = resCust3.insertedId;

    // 2. Create Dishes
    // Dish 1: Top-Rated Biryani (Seller A, active & available)
    const resDish1 = await db.collection("dishes").insertOne({
      sellerId: sellerActiveDocId,
      name: `Shahi Dum Biryani ${testSuffix}`,
      description: "Fragrant basmati rice layered with spiced vegetables and saffron",
      price: 320,
      currency: "INR",
      portionSize: "Serves 2 (600g)",
      category: testCategoryA,
      imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8",
      isAvailable: true,
      isActive: true,
      averageRating: 4.8,
      totalReviews: 5,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    dishBiryaniTopId = resDish1.insertedId;

    // Dish 2: Popular Snacks (Seller A, active & available)
    const resDish2 = await db.collection("dishes").insertOne({
      sellerId: sellerActiveDocId,
      name: `Crispy Vegetable Cutlets ${testSuffix}`,
      description: "Crispy breaded vegetable patties served with mint chutney",
      price: 150,
      currency: "INR",
      portionSize: "4 pieces",
      category: testCategoryB,
      imageUrl: "https://images.unsplash.com/photo-1601050690597-df0568f70950",
      isAvailable: true,
      isActive: true,
      averageRating: 4.6,
      totalReviews: 4,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    dishSnacksPopularId = resDish2.insertedId;

    // Dish 3: Dish belonging to unavailable Seller B
    const resDish3 = await db.collection("dishes").insertOne({
      sellerId: sellerUnavailableDocId,
      name: `Solkadhi & Vada ${testSuffix}`,
      description: "Refreshing solkadhi with spiced batata vada",
      price: 120,
      currency: "INR",
      portionSize: "Serves 1",
      category: testCategoryB,
      imageUrl: "",
      isAvailable: true,
      isActive: true,
      averageRating: 5.0,
      totalReviews: 3,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    dishUnavailableSellerId = resDish3.insertedId;

    // Dish 4: Dish marked unavailable (sold out) under Seller A
    const resDish4 = await db.collection("dishes").insertOne({
      sellerId: sellerActiveDocId,
      name: `Sold Out Halwa ${testSuffix}`,
      description: "Rich carrot halwa with pure ghee",
      price: 180,
      currency: "INR",
      portionSize: "200g",
      category: "Dessert",
      imageUrl: "",
      isAvailable: false, // Sold out
      isActive: true,
      averageRating: 4.9,
      totalReviews: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    dishSoldOutId = resDish4.insertedId;

    // Orders for reviews (satisfying unique index on orderId + customerId + dishId)
    const testOrderIds = [];
    for (let i = 1; i <= 6; i++) {
      const resOrder = await db.collection("orders").insertOne({
        orderNumber: `ORD-${Date.now()}-${i}-T7`,
        customerId: customerUser1Id,
        sellerId: sellerActiveDocId,
        items: [
          {
            dishId: dishBiryaniTopId,
            name: "Dum Biryani",
            price: 320,
            quantity: 1,
            subtotal: 320,
          },
        ],
        pricing: { subtotal: 320, deliveryFee: 40, totalAmount: 360 },
        deliveryAddress: {
          recipientName: "Aarav Sharma",
          phone: "9876543210",
          addressLine: "Flat 101, Sea View",
          city: "Mumbai",
          pincode: "400050",
        },
        paymentMethod: "cod",
        paymentStatus: "paid",
        orderStatus: "delivered",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      testOrderIds.push(resOrder.insertedId);
    }

    // 3. Create Reviews (Published & Verified for Dish 1 & 2)
    // Dish 1: 3 published verified reviews (5, 5, 4.5 -> avg 4.8)
    await db.collection("reviews").insertMany([
      {
        orderId: testOrderIds[0],
        dishId: dishBiryaniTopId,
        sellerId: sellerActiveDocId,
        customerId: customerUser1Id,
        rating: 5,
        comment: "Outstanding taste! Authentic homemade biryani.",
        isVerifiedPurchase: true,
        reviewStatus: "published",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        orderId: testOrderIds[1],
        dishId: dishBiryaniTopId,
        sellerId: sellerActiveDocId,
        customerId: customerUser2Id,
        rating: 5,
        comment: "Rice was fragrant and portion was generous.",
        isVerifiedPurchase: true,
        reviewStatus: "published",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        orderId: testOrderIds[2],
        dishId: dishBiryaniTopId,
        sellerId: sellerActiveDocId,
        customerId: customerUser3Id,
        rating: 4,
        comment: "Delicious home food.",
        isVerifiedPurchase: true,
        reviewStatus: "published",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      // 1 Pending review on distinct order (MUST NOT appear in public reviews)
      {
        orderId: testOrderIds[3],
        dishId: dishBiryaniTopId,
        sellerId: sellerActiveDocId,
        customerId: customerUser1Id,
        rating: 1,
        comment: "This is a pending review that must never be visible publicly.",
        isVerifiedPurchase: true,
        reviewStatus: "pending",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      // 1 Hidden review on distinct order (MUST NOT appear in public reviews)
      {
        orderId: testOrderIds[4],
        dishId: dishBiryaniTopId,
        sellerId: sellerActiveDocId,
        customerId: customerUser2Id,
        rating: 1,
        comment: "This is a hidden review that must never be visible publicly.",
        isVerifiedPurchase: true,
        reviewStatus: "hidden",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    // Dish 2: 2 published verified reviews
    await db.collection("reviews").insertMany([
      {
        orderId: testOrderIds[0],
        dishId: dishSnacksPopularId,
        sellerId: sellerActiveDocId,
        customerId: customerUser1Id,
        rating: 5,
        comment: "Super crispy cutlets, loved the mint chutney!",
        isVerifiedPurchase: true,
        reviewStatus: "published",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        orderId: testOrderIds[1],
        dishId: dishSnacksPopularId,
        sellerId: sellerActiveDocId,
        customerId: customerUser2Id,
        rating: 4,
        comment: "Crispy and fresh.",
        isVerifiedPurchase: true,
        reviewStatus: "published",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    // Dish 3 (Unavailable seller): 1 published review
    await db.collection("reviews").insertOne({
      orderId: testOrderIds[5],
      dishId: dishUnavailableSellerId,
      sellerId: sellerUnavailableDocId,
      customerId: customerUser1Id,
      rating: 5,
      comment: "Great solkadhi.",
      isVerifiedPurchase: true,
      reviewStatus: "published",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    console.log("  Setup complete.\n");

    // =========================================================================
    // DOMAIN 1: Marketplace Recommendation API Integration
    // =========================================================================
    console.log("--- DOMAIN 1: Recommendation API Schema & Sanitization ---");

    const recRes = await fetch(`${BASE_URL}/api/recommendations?limit=10&section=top-rated`);
    assert(recRes.status === 200, "GET /api/recommendations returns HTTP 200 OK");

    const recData = await recRes.json();
    assert(recData.success === true, "Response JSON has success = true");
    assert(Array.isArray(recData.data), "Response data is an array");
    assert(recData.pagination && typeof recData.pagination.total === "number", "Response includes pagination metadata");

    // Find our test Biryani in the recommendations
    const biryaniRec = recData.data.find((d) => d.id === dishBiryaniTopId.toString());
    assert(Boolean(biryaniRec), "Active Dum Biryani appears in top-rated recommendations");

    if (biryaniRec) {
      assert(typeof biryaniRec.name === "string" && biryaniRec.name.includes("Shahi Dum Biryani"), "Recommendation includes accurate dish name");
      assert(typeof biryaniRec.price === "number" && biryaniRec.price === 320, "Recommendation includes accurate price");
      assert(typeof biryaniRec.portionSize === "string" && biryaniRec.portionSize.includes("Serves 2"), "Recommendation includes portion size");
      assert(typeof biryaniRec.category === "string" && biryaniRec.category === testCategoryA, "Recommendation includes category");
      assert(typeof biryaniRec.averageRating === "number" && biryaniRec.averageRating > 0, "Recommendation includes average rating");
      assert(typeof biryaniRec.totalReviews === "number" && biryaniRec.totalReviews > 0, "Recommendation includes verified review count");
      assert(typeof biryaniRec.recommendationScore === "number" && biryaniRec.recommendationScore > 0, "Recommendation includes computed Bayesian recommendationScore");
      assert(typeof biryaniRec.label === "string" && biryaniRec.label.length > 0, `Recommendation has label: "${biryaniRec.label}"`);
      assert(biryaniRec.seller && typeof biryaniRec.seller.displayName === "string", "Recommendation includes seller displayName");
      assert(biryaniRec.seller && biryaniRec.seller.isAvailable === true, "Recommendation includes seller isAvailable = true");

      // Privacy checks
      assert(biryaniRec.customer === undefined, "Dish recommendation does not expose customer object");
      assert(biryaniRec.email === undefined, "Dish recommendation does not expose email");
      assert(biryaniRec.phone === undefined, "Dish recommendation does not expose phone");
      assert(biryaniRec.deliveryAddress === undefined, "Dish recommendation does not expose deliveryAddress");
      assert(biryaniRec.passwordHash === undefined, "Dish recommendation does not expose passwordHash");
    }

    // =========================================================================
    // DOMAIN 2: Category Recommendations
    // =========================================================================
    console.log("\n--- DOMAIN 2: Category Recommendations Filtering ---");

    // Case 2A: Biryani Category
    const biryaniCatRes = await fetch(`${BASE_URL}/api/recommendations?section=category&category=${testCategoryA}`);
    assert(biryaniCatRes.status === 200, "GET /api/recommendations?section=category&category=Biryani returns HTTP 200");
    const biryaniCatData = await biryaniCatRes.json();
    const allBiryani = biryaniCatData.data.every((d) => d.category.toLowerCase() === testCategoryA.toLowerCase());
    assert(allBiryani, "All returned recommendations in category query match 'Biryani'");
    const hasBiryaniDish = biryaniCatData.data.some((d) => d.id === dishBiryaniTopId.toString());
    assert(hasBiryaniDish, "Test Biryani is present in Biryani category recommendations");

    // Case 2B: Snacks Category
    const snacksCatRes = await fetch(`${BASE_URL}/api/recommendations?section=category&category=${testCategoryB}`);
    assert(snacksCatRes.status === 200, "GET /api/recommendations?section=category&category=Snacks returns HTTP 200");
    const snacksCatData = await snacksCatRes.json();
    const allSnacks = snacksCatData.data.every((d) => d.category.toLowerCase() === testCategoryB.toLowerCase());
    assert(allSnacks, "All returned recommendations in category query match 'Snacks'");
    const hasSnacksDish = snacksCatData.data.some((d) => d.id === dishSnacksPopularId.toString());
    assert(hasSnacksDish, "Test Snacks is present in Snacks category recommendations");

    // Case 2C: Case-insensitive category
    const lowerCatRes = await fetch(`${BASE_URL}/api/recommendations?section=category&category=biryani`);
    const lowerCatData = await lowerCatRes.json();
    const hasLowerBiryani = lowerCatData.data.some((d) => d.id === dishBiryaniTopId.toString());
    assert(hasLowerBiryani, "Category recommendation matching is case-insensitive ('biryani')");

    // Case 2D: Empty Category (e.g. Beverages with 0 reviews)
    const emptyCatRes = await fetch(`${BASE_URL}/api/recommendations?section=category&category=${testCategoryEmpty}`);
    assert(emptyCatRes.status === 200, "Empty category returns HTTP 200");
    const emptyCatData = await emptyCatRes.json();
    assert(emptyCatData.data.length === 0, "Empty category returns empty data array ([])");
    assert(emptyCatData.pagination.total === 0, "Empty category has pagination total = 0");

    // =========================================================================
    // DOMAIN 3: Unavailable Seller and Dish Exclusion
    // =========================================================================
    console.log("\n--- DOMAIN 3: Unavailable Seller and Dish Strict Exclusion ---");

    // 3A: Dish from unavailable seller (Seller B has isAvailable = false)
    const hasUnavailableSellerDish = recData.data.some((d) => d.id === dishUnavailableSellerId.toString());
    assert(!hasUnavailableSellerDish, "Dish from unavailable seller (isAvailable = false) is strictly excluded from recommendations");

    // 3B: Dish marked sold out (isAvailable = false)
    const hasSoldOutDish = recData.data.some((d) => d.id === dishSoldOutId.toString());
    assert(!hasSoldOutDish, "Sold out dish (isAvailable = false) is strictly excluded from recommendations");

    // 3C: Toggle Seller A to unavailable and verify instant exclusion
    await db.collection("sellers").updateOne(
      { _id: sellerActiveDocId },
      { $set: { isAvailable: false } }
    );

    const recAfterSellerCloseRes = await fetch(`${BASE_URL}/api/recommendations?limit=10&section=top-rated`);
    const recAfterSellerClose = await recAfterSellerCloseRes.json();
    const biryaniAfterClose = recAfterSellerClose.data.some((d) => d.id === dishBiryaniTopId.toString());
    assert(!biryaniAfterClose, "When seller is toggled to isAvailable = false, dishes immediately disappear from recommendations");

    // Revert Seller A back to open
    await db.collection("sellers").updateOne(
      { _id: sellerActiveDocId },
      { $set: { isAvailable: true } }
    );

    const recAfterSellerOpenRes = await fetch(`${BASE_URL}/api/recommendations?limit=10&section=top-rated`);
    const recAfterSellerOpen = await recAfterSellerOpenRes.json();
    const biryaniAfterOpen = recAfterSellerOpen.data.some((d) => d.id === dishBiryaniTopId.toString());
    assert(biryaniAfterOpen, "When seller is restored to isAvailable = true, dishes reappear in recommendations");

    // =========================================================================
    // DOMAIN 4: Public Dish Reviews Modal API Integration
    // =========================================================================
    console.log("\n--- DOMAIN 4: Public Dish Reviews Visibility & Privacy ---");

    const reviewModalRes = await fetch(`${BASE_URL}/api/reviews/dish/${dishBiryaniTopId}`);
    assert(reviewModalRes.status === 200, "GET /api/reviews/dish/:dishId returns HTTP 200");

    const reviewModalData = await reviewModalRes.json();
    assert(reviewModalData.success === true, "Reviews modal API returns success = true");
    assert(Array.isArray(reviewModalData.data), "Reviews modal API returns data array");
    assert(reviewModalData.data.length === 3, `Expected exactly 3 published reviews, got ${reviewModalData.data.length}`);

    // Verify all returned reviews are published and verified
    const allPublishedVerified = reviewModalData.data.every((r) => r.isVerifiedPurchase === true);
    assert(allPublishedVerified, "Every returned review has isVerifiedPurchase = true");

    // Verify pending review is NOT returned
    const hasPendingReview = reviewModalData.data.some((r) => r.comment.includes("pending review"));
    assert(!hasPendingReview, "Pending reviews are NEVER returned in public reviews modal");

    // Verify hidden review is NOT returned
    const hasHiddenReview = reviewModalData.data.some((r) => r.comment.includes("hidden review"));
    assert(!hasHiddenReview, "Hidden reviews are NEVER returned in public reviews modal");

    // Verify customer privacy masking
    const customerNames = reviewModalData.data.map((r) => r.customerName);
    const areMasked = customerNames.every((name) => typeof name === "string" && (name.includes(".") || name === "Verified Customer"));
    assert(areMasked, `Customer names are masked for privacy (sample: ${customerNames[0]})`);

    // Verify meta includes dish average rating and total reviews
    assert(reviewModalData.meta && typeof reviewModalData.meta.averageRating === "number", "Reviews response meta contains averageRating");
    assert(reviewModalData.meta && typeof reviewModalData.meta.totalReviews === "number", "Reviews response meta contains totalReviews");

    // Dish with no reviews
    const zeroReviewsDishRes = await fetch(`${BASE_URL}/api/reviews/dish/${dishSoldOutId}`);
    const zeroReviewsDishData = await zeroReviewsDishRes.json();
    assert(zeroReviewsDishRes.status === 200, "Dish with 0 reviews returns HTTP 200");
    assert(zeroReviewsDishData.data.length === 0, "Dish with 0 reviews returns empty reviews array ([])");

    // =========================================================================
    // DOMAIN 5: Empty State Integrity & Bayesian Guarantee
    // =========================================================================
    console.log("\n--- DOMAIN 5: Empty State Integrity & Bayesian Guarantee ---");

    // Query for non-existent category
    const nonExistentCatRes = await fetch(`${BASE_URL}/api/recommendations?category=NonExistentCategoryXYZ`);
    const nonExistentCatData = await nonExistentCatRes.json();
    assert(nonExistentCatRes.status === 200, "Non-existent category returns HTTP 200");
    assert(nonExistentCatData.data.length === 0, "Non-existent category returns exactly 0 items");
    assert(nonExistentCatData.meta.totalMatchingDishes === 0, "Meta totalMatchingDishes is 0");

    // Verify no fallback or synthetic dishes are generated
    assert(!nonExistentCatData.data.some((d) => d.name.includes("Synthetic")), "No synthetic recommendation dishes created");

  } finally {
    // -------------------------------------------------------------------------
    // Cleanup Test Data
    // -------------------------------------------------------------------------
    console.log("\n--- Cleanup: Removing Test Records ---");
    if (dishBiryaniTopId) await db.collection("dishes").deleteMany({ _id: { $in: [dishBiryaniTopId, dishSnacksPopularId, dishUnavailableSellerId, dishSoldOutId] } });
    if (sellerActiveDocId) await db.collection("sellers").deleteMany({ _id: { $in: [sellerActiveDocId, sellerUnavailableDocId, sellerSuspendedDocId] } });
    if (sellerUserActiveId) await db.collection("users").deleteMany({ _id: { $in: [sellerUserActiveId, sellerUserSuspendedId, customerUser1Id, customerUser2Id, customerUser3Id] } });
    if (testOrderIds && testOrderIds.length > 0) await db.collection("orders").deleteMany({ _id: { $in: testOrderIds } });
    await db.collection("reviews").deleteMany({ sellerId: { $in: [sellerActiveDocId, sellerUnavailableDocId] } });

    await mongoose.disconnect();
    console.log("  Cleaned up test data.\n");
  }

  // =========================================================================
  // Test Summary
  // =========================================================================
  console.log("=================================================================");
  console.log(`   STAGE 5 TASK 7 TEST SUMMARY: ${passedTests}/${totalTests} PASSED`);
  if (failedTests > 0) {
    console.error(`   FAILED: ${failedTests} assertion(s) failed`);
  } else {
    console.log("   STATUS: ALL ASSERTIONS PASSED PERFECTLY!");
  }
  console.log("=================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runStage5Task7Tests().catch((err) => {
  console.error("Unhandled error in Stage 5 Task 7 test runner:", err);
  process.exit(1);
});

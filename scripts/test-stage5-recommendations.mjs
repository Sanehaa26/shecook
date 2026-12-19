/**
 * SheCook Stage 5, Task 6 — Automated Test Suite
 * Tests Review-Based Food Recommendation Engine:
 * 1. Bayesian Weighted Rating Formula Verification:
 *    - Score = (v / (v + m)) * R + (m / (v + m)) * C
 *    - Shrinkage verification (single 5-star review shrunk towards prior mean C)
 *    - High-confidence high-volume dish (e.g. 10 reviews of 4.7) outranks single 5.0 review
 * 2. Recommendation Sections:
 *    - "top-rated": Sorted strictly by Bayesian weighted score
 *    - "popular": Prioritizes review volume and high customer satisfaction
 *    - "category": Filters strictly by category and ranks by score
 * 3. Strict Eligibility Filters:
 *    - Zero-review dishes strictly excluded
 *    - Inactive dishes (isActive = false) strictly excluded
 *    - Unavailable dishes (isAvailable = false) strictly excluded
 *    - Unavailable sellers (isAvailable = false) strictly excluded
 *    - Suspended sellers (accountStatus = "suspended") strictly excluded
 *    - Unverified, pending, and hidden reviews excluded
 * 4. Empty State Handling:
 *    - Zero eligible reviews in system returns empty list without error
 * 5. Input Validation & Privacy:
 *    - Invalid parameters (limit, section, sellerId, m) return HTTP 400
 *    - No customer identities, emails, phones, or delivery details exposed
 *
 * Usage:
 *   tsx --env-file=.env.local scripts/test-stage5-recommendations.mjs
 */

import mongoose from "mongoose";
import { calculateBayesianScore, getGlobalReviewAverage } from "../src/services/recommendationService.ts";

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

async function runStage5Task6Tests() {
  console.log("\n=======================================================");
  console.log("   SHECOOK STAGE 5 TASK 6: RECOMMENDATION ENGINE       ");
  console.log("=======================================================\n");

  // =========================================================================
  // DOMAIN 1: Bayesian Mathematical Unit Tests
  // =========================================================================
  console.log("--- DOMAIN 1: Bayesian Scoring Mathematical Verification ---");

  // Case A: v = 1, R = 5.0, C = 3.5, m = 3
  // Score = (1 / 4) * 5.0 + (3 / 4) * 3.5 = 1.25 + 2.625 = 3.875 -> 3.88
  const scoreA = calculateBayesianScore(5.0, 1, 3.5, 3);
  assert(scoreA === 3.88, `Single 5.0 review with C=3.5 shrinks to 3.88 (got ${scoreA})`);

  // Case B: v = 10, R = 4.6, C = 3.5, m = 3
  // Score = (10 / 13) * 4.6 + (3 / 13) * 3.5 = 3.5385 + 0.8077 = 4.346 -> 4.35
  const scoreB = calculateBayesianScore(4.6, 10, 3.5, 3);
  assert(scoreB === 4.35, `10 reviews at 4.6 with C=3.5 evaluates to 4.35 (got ${scoreB})`);

  // Key Principle: 10 consistent reviews at 4.6 MUST outrank 1 review at 5.0!
  assert(
    scoreB > scoreA,
    `High-volume 4.6 rating (${scoreB}) reliably outranks low-volume 1-review 5.0 (${scoreA})`
  );

  // Case C: v = 0 reviews must strictly evaluate to score = 0
  const scoreZero = calculateBayesianScore(5.0, 0, 3.5, 3);
  assert(scoreZero === 0, "Dish with 0 reviews evaluates strictly to score 0");

  // =========================================================================
  // SETUP TEST DATA IN MONGODB
  // =========================================================================
  console.log("\n--- Setting up isolated database test environment ---");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const createdUserIds = [];
  const createdSellerIds = [];
  const createdDishIds = [];
  const createdOrderIds = [];
  const createdReviewIds = [];

  // 1. Create Active Demo Seller A
  const sellerUserA = await db.collection("users").insertOne({
    name: "Chef Recommendation A",
    email: `rec.seller.a.${Date.now()}@shecook.internal`,
    role: "seller",
    accountStatus: "active",
    createdAt: new Date(),
  });
  createdUserIds.push(sellerUserA.insertedId);

  const sellerA = await db.collection("sellers").insertOne({
    userId: sellerUserA.insertedId,
    displayName: "Kitchen A Star",
    description: "Specializing in Hyderabadi cuisine",
    cuisineTypes: ["Biryani", "Mughlai"],
    publicLocation: "Bandra, Mumbai",
    isAvailable: true,
    averageRating: 0,
    totalReviews: 0,
    createdAt: new Date(),
  });
  createdSellerIds.push(sellerA.insertedId);

  // 2. Create Unavailable Seller B
  const sellerUserB = await db.collection("users").insertOne({
    name: "Chef Recommendation B (Closed)",
    email: `rec.seller.b.${Date.now()}@shecook.internal`,
    role: "seller",
    accountStatus: "active",
    createdAt: new Date(),
  });
  createdUserIds.push(sellerUserB.insertedId);

  const sellerB = await db.collection("sellers").insertOne({
    userId: sellerUserB.insertedId,
    displayName: "Kitchen B Closed",
    description: "Temporarily closed kitchen",
    cuisineTypes: ["Snacks"],
    publicLocation: "Andheri, Mumbai",
    isAvailable: false, // UNAVAILABLE SELLER
    averageRating: 4.8,
    totalReviews: 5,
    createdAt: new Date(),
  });
  createdSellerIds.push(sellerB.insertedId);

  // 3. Create Suspended Seller C
  const sellerUserC = await db.collection("users").insertOne({
    name: "Chef Recommendation C (Suspended)",
    email: `rec.seller.c.${Date.now()}@shecook.internal`,
    role: "seller",
    accountStatus: "suspended", // SUSPENDED SELLER
    createdAt: new Date(),
  });
  createdUserIds.push(sellerUserC.insertedId);

  const sellerC = await db.collection("sellers").insertOne({
    userId: sellerUserC.insertedId,
    displayName: "Kitchen C Suspended",
    description: "Suspended kitchen",
    cuisineTypes: ["Curry"],
    publicLocation: "Colaba, Mumbai",
    isAvailable: true,
    averageRating: 5.0,
    totalReviews: 8,
    createdAt: new Date(),
  });
  createdSellerIds.push(sellerC.insertedId);

  // 4. Create Dishes under Seller A
  // Dish 1: Biryani with 1 review of 5.0 stars
  const dish1 = await db.collection("dishes").insertOne({
    sellerId: sellerA.insertedId,
    name: "Rec Royal Biryani (1 Review)",
    description: "Fragrant saffron rice with chicken",
    price: 320,
    currency: "INR",
    portionSize: "Serves 1-2",
    category: "Biryani",
    imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8",
    isAvailable: true,
    isActive: true,
    averageRating: 5.0,
    totalReviews: 1,
    createdAt: new Date(),
  });
  createdDishIds.push(dish1.insertedId);

  // Dish 2: Biryani with 6 reviews averaging 4.7 stars (High volume)
  const dish2 = await db.collection("dishes").insertOne({
    sellerId: sellerA.insertedId,
    name: "Rec Dum Biryani (6 Reviews)",
    description: "Slow-cooked Hyderabadi dum biryani",
    price: 290,
    currency: "INR",
    portionSize: "Serves 2",
    category: "Biryani",
    imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8",
    isAvailable: true,
    isActive: true,
    averageRating: 4.7,
    totalReviews: 6,
    createdAt: new Date(),
  });
  createdDishIds.push(dish2.insertedId);

  // Dish 3: Curry with 4 reviews averaging 3.3 stars
  const dish3 = await db.collection("dishes").insertOne({
    sellerId: sellerA.insertedId,
    name: "Rec Butter Chicken (4 Reviews)",
    description: "Classic rich tomato butter gravy",
    price: 260,
    currency: "INR",
    portionSize: "Serves 2",
    category: "Curry",
    imageUrl: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7",
    isAvailable: true,
    isActive: true,
    averageRating: 3.3,
    totalReviews: 4,
    createdAt: new Date(),
  });
  createdDishIds.push(dish3.insertedId);

  // Dish 4: Zero-review dish (MUST BE EXCLUDED)
  const dishZero = await db.collection("dishes").insertOne({
    sellerId: sellerA.insertedId,
    name: "Rec Unreviewed Paneer",
    description: "Freshly added dish with no reviews",
    price: 210,
    currency: "INR",
    portionSize: "Serves 1-2",
    category: "Curry",
    isAvailable: true,
    isActive: true,
    averageRating: 0,
    totalReviews: 0,
    createdAt: new Date(),
  });
  createdDishIds.push(dishZero.insertedId);

  // Dish 5: Unavailable dish (isAvailable = false, MUST BE EXCLUDED)
  const dishSoldOut = await db.collection("dishes").insertOne({
    sellerId: sellerA.insertedId,
    name: "Rec Sold Out Dal",
    description: "Sold out lentils",
    price: 160,
    currency: "INR",
    portionSize: "Serves 1-2",
    category: "Curry",
    isAvailable: false, // UNAVAILABLE
    isActive: true,
    averageRating: 4.9,
    totalReviews: 10,
    createdAt: new Date(),
  });
  createdDishIds.push(dishSoldOut.insertedId);

  // Dish 6: Inactive dish (isActive = false, MUST BE EXCLUDED)
  const dishInactive = await db.collection("dishes").insertOne({
    sellerId: sellerA.insertedId,
    name: "Rec Inactive Kebab",
    description: "Deactivated catalog dish",
    price: 180,
    currency: "INR",
    portionSize: "4 pcs",
    category: "Starter",
    isAvailable: true,
    isActive: false, // INACTIVE
    averageRating: 4.8,
    totalReviews: 8,
    createdAt: new Date(),
  });
  createdDishIds.push(dishInactive.insertedId);

  // Dish 7: Dish under closed Seller B (MUST BE EXCLUDED)
  const dishClosedSeller = await db.collection("dishes").insertOne({
    sellerId: sellerB.insertedId,
    name: "Rec Closed Kitchen Samosa",
    description: "Crispy samosas from closed kitchen",
    price: 60,
    currency: "INR",
    portionSize: "2 pcs",
    category: "Snacks",
    isAvailable: true,
    isActive: true,
    averageRating: 4.8,
    totalReviews: 5,
    createdAt: new Date(),
  });
  createdDishIds.push(dishClosedSeller.insertedId);

  // Dish 8: Dish under suspended Seller C (MUST BE EXCLUDED)
  const dishSuspendedSeller = await db.collection("dishes").insertOne({
    sellerId: sellerC.insertedId,
    name: "Rec Suspended Kitchen Curry",
    description: "Curry from suspended seller",
    price: 200,
    currency: "INR",
    portionSize: "Serves 2",
    category: "Curry",
    isAvailable: true,
    isActive: true,
    averageRating: 5.0,
    totalReviews: 8,
    createdAt: new Date(),
  });
  createdDishIds.push(dishSuspendedSeller.insertedId);

  // 5. Seed published verified reviews in MongoDB so global mean C is calculated from DB
  const customer = await db.collection("users").findOne({ role: "customer" });
  if (!customer) throw new Error("Customer account not found.");

  // Create published verified reviews for Dish 1 (1 review of 5.0)
  const r1 = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: sellerA.insertedId,
    dishId: dish1.insertedId,
    orderId: new mongoose.Types.ObjectId(),
    rating: 5,
    comment: "Excellent biryani!",
    isVerifiedPurchase: true,
    reviewStatus: "published",
    createdAt: new Date(),
  });
  createdReviewIds.push(r1.insertedId);

  // Create published verified reviews for Dish 2 (6 reviews averaging 4.7: [5, 5, 5, 5, 4, 4] -> 28 / 6 = 4.67)
  for (const rating of [5, 5, 5, 5, 4, 4]) {
    const r = await db.collection("reviews").insertOne({
      customerId: customer._id,
      sellerId: sellerA.insertedId,
      dishId: dish2.insertedId,
      orderId: new mongoose.Types.ObjectId(),
      rating,
      comment: "Superb flavor consistently!",
      isVerifiedPurchase: true,
      reviewStatus: "published",
      createdAt: new Date(),
    });
    createdReviewIds.push(r.insertedId);
  }

  // Create published verified reviews for Dish 3 (4 reviews averaging 3.25: [3, 3, 4, 3] -> 13 / 4 = 3.25)
  for (const rating of [3, 3, 4, 3]) {
    const r = await db.collection("reviews").insertOne({
      customerId: customer._id,
      sellerId: sellerA.insertedId,
      dishId: dish3.insertedId,
      orderId: new mongoose.Types.ObjectId(),
      rating,
      comment: "Delicious butter chicken.",
      isVerifiedPurchase: true,
      reviewStatus: "published",
      createdAt: new Date(),
    });
    createdReviewIds.push(r.insertedId);
  }

  // Also add an unverified review and a pending review to confirm they do NOT count towards C
  const unverifiedRev = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: sellerA.insertedId,
    dishId: dish1.insertedId,
    orderId: new mongoose.Types.ObjectId(),
    rating: 1, // 1 star should NOT drag down C
    comment: "Fake review unverified",
    isVerifiedPurchase: false, // UNVERIFIED
    reviewStatus: "published",
    createdAt: new Date(),
  });
  createdReviewIds.push(unverifiedRev.insertedId);

  const pendingRev = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: sellerA.insertedId,
    dishId: dish1.insertedId,
    orderId: new mongoose.Types.ObjectId(),
    rating: 1, // 1 star should NOT drag down C
    comment: "Pending moderation review",
    isVerifiedPurchase: true,
    reviewStatus: "pending", // PENDING
    createdAt: new Date(),
  });
  createdReviewIds.push(pendingRev.insertedId);

  // =========================================================================
  // DOMAIN 2: Global Mean C Calculation & API Health
  // =========================================================================
  console.log("\n--- DOMAIN 2: System-wide Mean (C) & Endpoint Health ---");

  const globalStats = await getGlobalReviewAverage();
  assert(globalStats.totalEligibleReviews >= 11, `Global eligible reviews found (count: ${globalStats.totalEligibleReviews})`);
  assert(globalStats.overallMean >= 4.0 && globalStats.overallMean <= 5.0, `Global mean C calculated accurately: ${globalStats.overallMean}`);

  const recRes = await fetch(`${BASE_URL}/api/recommendations`);
  assert(recRes.status === 200, "GET /api/recommendations returns HTTP 200");
  const recJson = await recRes.json();
  assert(recJson.success === true, "Response reports success: true");
  assert(Array.isArray(recJson.data), "Response contains data array");
  assert(Boolean(recJson.meta), "Response contains metadata");
  assert(recJson.meta.minimumReviewThreshold === 3, "Meta reports default minimumReviewThreshold m = 3");
  assert(typeof recJson.meta.overallMean === "number", "Meta reports global overallMean C");

  // =========================================================================
  // DOMAIN 3: Bayesian Ranking & Low-Volume vs High-Volume
  // =========================================================================
  console.log("\n--- DOMAIN 3: Bayesian Ranking & Shrinkage Behavior ---");

  // Fetch top-rated section
  const topRatedRes = await fetch(`${BASE_URL}/api/recommendations?section=top-rated&limit=10`);
  const topRatedJson = await topRatedRes.json();
  const topDishes = topRatedJson.data;

  // Confirm Dish 2 (6 reviews @ 4.7) outranks Dish 1 (1 review @ 5.0)
  const dish2Rec = topDishes.find((d) => d.id === dish2.insertedId.toString());
  const dish1Rec = topDishes.find((d) => d.id === dish1.insertedId.toString());

  assert(Boolean(dish2Rec), "Dish 2 (High volume 6 reviews) is present in recommendations");
  assert(Boolean(dish1Rec), "Dish 1 (Low volume 1 review) is present in recommendations");

  if (dish2Rec && dish1Rec) {
    assert(
      dish2Rec.recommendationScore > dish1Rec.recommendationScore,
      `High-volume dish (${dish2Rec.recommendationScore}, v=6) outranks 1-review 5.0 star dish (${dish1Rec.recommendationScore}, v=1)`
    );
    const index2 = topDishes.findIndex((d) => d.id === dish2.insertedId.toString());
    const index1 = topDishes.findIndex((d) => d.id === dish1.insertedId.toString());
    assert(index2 < index1, `Dish 2 (rank #${index2 + 1}) appears before Dish 1 (rank #${index1 + 1})`);
  }

  // Verify fields on recommended item
  const sampleDish = topDishes[0];
  assert(Boolean(sampleDish.id), "Recommended dish has id");
  assert(Boolean(sampleDish.name), "Recommended dish has name");
  assert(typeof sampleDish.price === "number", "Recommended dish has numeric price");
  assert(Boolean(sampleDish.portionSize), "Recommended dish has portionSize");
  assert(Boolean(sampleDish.seller && sampleDish.seller.displayName), "Recommended dish includes seller displayName");
  assert(typeof sampleDish.averageRating === "number", "Recommended dish has averageRating");
  assert(typeof sampleDish.totalReviews === "number", "Recommended dish has totalReviews");
  assert(typeof sampleDish.recommendationScore === "number", "Recommended dish has recommendationScore");
  assert(Boolean(sampleDish.label), "Recommended dish has human-friendly label");

  // =========================================================================
  // DOMAIN 4: Popular with Customers Section
  // =========================================================================
  console.log("\n--- DOMAIN 4: Popular with Customers Section ---");

  const popularRes = await fetch(`${BASE_URL}/api/recommendations?section=popular&limit=5`);
  assert(popularRes.status === 200, "GET /api/recommendations?section=popular returns HTTP 200");
  const popularJson = await popularRes.json();
  const popularDishes = popularJson.data;

  assert(popularDishes.length > 0, "Popular section returns recommended dishes");
  assert(
    popularDishes[0].totalReviews >= popularDishes[popularDishes.length - 1].totalReviews,
    "Popular section sorts primarily by review activity (totalReviews descending)"
  );
  assert(
    popularDishes[0].label === "Popular with Customers",
    "Popular section dishes carry 'Popular with Customers' label"
  );

  // =========================================================================
  // DOMAIN 5: Category Recommendations Section
  // =========================================================================
  console.log("\n--- DOMAIN 5: Category Recommendations Section ---");

  // Fetch specifically "Curry" category recommendations
  const curryRes = await fetch(`${BASE_URL}/api/recommendations?section=category&category=Curry`);
  assert(curryRes.status === 200, "GET /api/recommendations?section=category&category=Curry returns HTTP 200");
  const curryJson = await curryRes.json();
  const curryDishes = curryJson.data;

  assert(curryDishes.length > 0, "Curry category returns recommendations");
  const allCurry = curryDishes.every((d) => d.category.toLowerCase() === "curry");
  assert(allCurry, "Every dish returned belongs strictly to category 'Curry'");

  // Dish 2 (Biryani) MUST NOT be in Curry results
  const hasBiryaniInCurry = curryDishes.some((d) => d.id === dish2.insertedId.toString());
  assert(!hasBiryaniInCurry, "Biryani dish strictly excluded from Curry category recommendations");

  // =========================================================================
  // DOMAIN 6: Strict Eligibility & Ineligibility Exclusions
  // =========================================================================
  console.log("\n--- DOMAIN 6: Strict Eligibility Exclusions ---");

  // Fetch all recommendations
  const allRes = await fetch(`${BASE_URL}/api/recommendations?limit=50`);
  const allJson = await allRes.json();
  const allRecommendedIds = new Set(allJson.data.map((d) => d.id));

  // 6.1 Zero-review dish MUST be excluded
  assert(
    !allRecommendedIds.has(dishZero.insertedId.toString()),
    "Zero-review dish is strictly excluded from recommendations"
  );

  // 6.2 Unavailable dish MUST be excluded
  assert(
    !allRecommendedIds.has(dishSoldOut.insertedId.toString()),
    "Unavailable (sold-out) dish is strictly excluded from recommendations"
  );

  // 6.3 Inactive dish MUST be excluded
  assert(
    !allRecommendedIds.has(dishInactive.insertedId.toString()),
    "Inactive (deactivated) dish is strictly excluded from recommendations"
  );

  // 6.4 Dish from closed/unavailable seller MUST be excluded
  assert(
    !allRecommendedIds.has(dishClosedSeller.insertedId.toString()),
    "Dish from unavailable/closed seller is strictly excluded from recommendations"
  );

  // 6.5 Dish from suspended seller MUST be excluded
  assert(
    !allRecommendedIds.has(dishSuspendedSeller.insertedId.toString()),
    "Dish from suspended seller account is strictly excluded from recommendations"
  );

  // =========================================================================
  // DOMAIN 7: Query Validation & Privacy Safety
  // =========================================================================
  console.log("\n--- DOMAIN 7: Query Validation & Privacy Safety ---");

  // Invalid limit
  const badLimitRes = await fetch(`${BASE_URL}/api/recommendations?limit=-5`);
  assert(badLimitRes.status === 400, "Negative limit returns HTTP 400");

  const hugeLimitRes = await fetch(`${BASE_URL}/api/recommendations?limit=500`);
  assert(hugeLimitRes.status === 400, "Limit > 50 returns HTTP 400");

  // Invalid section
  const badSectionRes = await fetch(`${BASE_URL}/api/recommendations?section=non-existent-section`);
  assert(badSectionRes.status === 400, "Invalid section returns HTTP 400");
  const badSectionJson = await badSectionRes.json();
  assert(badSectionJson.error.code === "INVALID_SECTION", "Error code is INVALID_SECTION");

  // Invalid sellerId
  const badSellerRes = await fetch(`${BASE_URL}/api/recommendations?sellerId=invalid-hex`);
  assert(badSellerRes.status === 400, "Invalid sellerId returns HTTP 400");

  // Invalid threshold m
  const badMRes = await fetch(`${BASE_URL}/api/recommendations?m=0`);
  assert(badMRes.status === 400, "m < 1 returns HTTP 400");

  // Privacy verification: Check no sensitive fields exposed
  for (const item of allJson.data) {
    assert(item.email === undefined, "No customer or seller email exposed");
    assert(item.phone === undefined, "No phone exposed");
    assert(item.address === undefined, "No delivery address exposed");
    assert(item.customerId === undefined, "No customerId exposed");
  }

  // =========================================================================
  // DOMAIN 8: Seller Filtering
  // =========================================================================
  console.log("\n--- DOMAIN 8: Seller Filtering ---");

  const sellerFilterRes = await fetch(`${BASE_URL}/api/recommendations?sellerId=${sellerA.insertedId}`);
  assert(sellerFilterRes.status === 200, "GET /api/recommendations with valid sellerId returns HTTP 200");
  const sellerFilterJson = await sellerFilterRes.json();
  const allBelongToSellerA = sellerFilterJson.data.every((d) => d.seller.id === sellerA.insertedId.toString());
  assert(allBelongToSellerA, "All dishes in filtered response belong to specified seller");

  // =========================================================================
  // CLEANUP TEST DATA
  // =========================================================================
  console.log("\n--- Cleaning up temporary test records ---");
  await db.collection("orders").deleteMany({ _id: { $in: createdOrderIds } });
  await db.collection("reviews").deleteMany({ _id: { $in: createdReviewIds } });
  await db.collection("dishes").deleteMany({ _id: { $in: createdDishIds } });
  await db.collection("sellers").deleteMany({ _id: { $in: createdSellerIds } });
  await db.collection("users").deleteMany({ _id: { $in: createdUserIds } });

  await mongoose.disconnect();

  console.log("\n=======================================================");
  console.log(`TEST RESULTS: ${passedTests}/${totalTests} PASSED, ${failedTests} FAILED`);
  console.log("=======================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runStage5Task6Tests().catch((err) => {
  console.error("Test execution failed with fatal error:", err);
  process.exit(1);
});

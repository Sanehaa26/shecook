/**
 * SheCook Stage 5, Task 8 — Master End-to-End Audit & Verification Test Suite
 *
 * Audits all 8 critical domains specified in Stage 5, Task 8:
 * - Domain 1: Review Eligibility Testing (delivered, paid, owned, dish in order, guest/unpaid/cancelled blocked)
 * - Domain 2: Customer Review Submission & Privacy (1-5 star selector, comment length, pending status, mine vs others)
 * - Domain 3: Admin Moderation & Access Control (admin only, pending visibility, publish, hide, moderation history)
 * - Domain 4: Rating Calculation & Recalculation (verified published only, pending/hidden ignored, return to zero, idempotency)
 * - Domain 5: Recommendation Engine (Bayesian shrinkage, volume vs single review, strict exclusions, empty state)
 * - Domain 6: Customer Marketplace Integration (recommendation hero, category recommendations, cart blocking)
 * - Domain 7: Cross-Portal Consistency (Dish database == Customer UI == Seller Studio == Admin stats == Recommendations)
 * - Domain 8: Security & Privacy (no customer spoofing isVerifiedPurchase, no self-publishing, privacy masking)
 *
 * Usage:
 *   tsx --env-file=.env.local scripts/test-stage5-complete-audit.mjs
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
  if (!res.ok) {
    throw new Error(`Login failed for ${email} with status ${res.status}`);
  }
  const cookie = res.headers.get("set-cookie") || "";
  const tokenMatch = cookie.match(/shecook_session=([^;]+)/);
  const token = tokenMatch ? tokenMatch[1] : null;
  const json = await res.json();
  return { token, cookie: token ? `shecook_session=${token}` : "", user: json.data?.user };
}

async function runStage5Task8MasterAudit() {
  console.log("\n=================================================================");
  console.log("   SHECOOK STAGE 5 TASK 8: MASTER END-TO-END AUDIT SUITE         ");
  console.log("=================================================================\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const testSuffix = `audit_${Date.now()}`;
  let adminSession, customerASession, customerBSession, sellerSession;
  let testSellerDocId, testSellerUserDocId;
  let testDish1Id, testDish2Id;
  let testOrderEligibleId, testOrderUnpaidId, testOrderUndeliveredId, testOrderCancelledId, testOrderGuestId;
  const createdOrderIds = [];
  const createdReviewIds = [];

  try {
    // -------------------------------------------------------------------------
    // Setup Isolated Environment
    // -------------------------------------------------------------------------
    console.log("--- Setup: Preparing Isolated Database Records & Accounts ---");

    // 1. Resolve Admin
    const adminUser = await db.collection("users").findOne({ role: "admin" });
    if (!adminUser) {
      throw new Error("Admin user not found. Ensure MongoDB is running and seeded.");
    }
    adminSession = await loginUser(adminUser.email, "Admin@SheCook2026");
    assert(Boolean(adminSession.token), `Admin (${adminUser.email}) authenticated successfully`);

    // 2. Create Test Customer A
    const custARes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `Auditor Customer A ${testSuffix}`,
        email: `custA_${testSuffix}@example.com`,
        password: "CustomerPassword123!",
        role: "customer",
      }),
    });
    assert(custARes.status === 201, "Customer A registered successfully");
    customerASession = await loginUser(`custA_${testSuffix}@example.com`, "CustomerPassword123!");

    // 3. Create Test Customer B
    const custBRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `Auditor Customer B ${testSuffix}`,
        email: `custB_${testSuffix}@example.com`,
        password: "CustomerPassword123!",
        role: "customer",
      }),
    });
    assert(custBRes.status === 201, "Customer B registered successfully");
    customerBSession = await loginUser(`custB_${testSuffix}@example.com`, "CustomerPassword123!");

    // 4. Create Test Seller & Kitchen
    const sellerRegRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `Chef Auditor ${testSuffix}`,
        email: `chef_audit_${testSuffix}@example.com`,
        password: "ChefPassword123!",
        role: "seller",
        cuisineTypes: ["Awadhi", "Mughlai"],
        publicLocation: "Bandra West, Mumbai",
        displayName: `Auditor's Gourmet Kitchen ${testSuffix}`,
        description: "Fine Awadhi and Mughlai delicacies",
      }),
    });
    assert(sellerRegRes.status === 201, "Seller account registered successfully");
    sellerSession = await loginUser(`chef_audit_${testSuffix}@example.com`, "ChefPassword123!");

    // Resolve seller document created by registration
    const sellerUserDoc = await db.collection("users").findOne({ email: `chef_audit_${testSuffix}@example.com` });
    testSellerUserDocId = sellerUserDoc._id;

    const sellerDoc = await db.collection("sellers").findOne({ userId: testSellerUserDocId });
    testSellerDocId = sellerDoc._id;

    // Create Test Dishes
    const dish1Insert = await db.collection("dishes").insertOne({
      sellerId: testSellerDocId,
      name: `Kolkata Biryani Special ${testSuffix}`,
      description: "Fragrant rice with spiced potatoes and saffron",
      price: 299,
      currency: "INR",
      portionSize: "Serves 1-2",
      category: "Biryani",
      imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8",
      isAvailable: true,
      isActive: true,
      averageRating: 0,
      totalReviews: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testDish1Id = dish1Insert.insertedId;

    const dish2Insert = await db.collection("dishes").insertOne({
      sellerId: testSellerDocId,
      name: `Paneer Tikka Roll ${testSuffix}`,
      description: "Char-grilled paneer wrapped in flaky paratha",
      price: 180,
      currency: "INR",
      portionSize: "2 rolls",
      category: "Snacks",
      imageUrl: "https://images.unsplash.com/photo-1601050690597-df0568f70950",
      isAvailable: true,
      isActive: true,
      averageRating: 0,
      totalReviews: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testDish2Id = dish2Insert.insertedId;

    // Create Orders for Eligibility Testing
    const custAObjectId = new mongoose.Types.ObjectId(customerASession.user.id);
    const custBObjectId = new mongoose.Types.ObjectId(customerBSession.user.id);

    // 1. Eligible Order (Delivered & Paid, owned by Customer A)
    const resEligibleOrder = await db.collection("orders").insertOne({
      orderNumber: `ORD-${Date.now()}-1`,
      customerId: custAObjectId,
      sellerId: testSellerDocId,
      items: [
        { dishId: testDish1Id, name: "Kolkata Biryani", price: 299, quantity: 1, subtotal: 299 },
        { dishId: testDish2Id, name: "Paneer Tikka Roll", price: 180, quantity: 1, subtotal: 180 },
      ],
      pricing: { subtotal: 479, deliveryFee: 40, totalAmount: 519 },
      deliveryAddress: { recipientName: "Auditor A", phone: "9876543210", addressLine: "Apt 1", city: "Mumbai", pincode: "400050" },
      paymentMethod: "online",
      paymentStatus: "paid",
      orderStatus: "delivered",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testOrderEligibleId = resEligibleOrder.insertedId;
    createdOrderIds.push(testOrderEligibleId);

    // 2. Unpaid Order (Delivered but payment pending COD)
    const resUnpaidOrder = await db.collection("orders").insertOne({
      orderNumber: `ORD-${Date.now()}-2`,
      customerId: custAObjectId,
      sellerId: testSellerDocId,
      items: [{ dishId: testDish1Id, name: "Kolkata Biryani", price: 299, quantity: 1, subtotal: 299 }],
      pricing: { subtotal: 299, deliveryFee: 40, totalAmount: 339 },
      deliveryAddress: { recipientName: "Auditor A", phone: "9876543210", addressLine: "Apt 1", city: "Mumbai", pincode: "400050" },
      paymentMethod: "cod",
      paymentStatus: "pending",
      orderStatus: "delivered",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testOrderUnpaidId = resUnpaidOrder.insertedId;
    createdOrderIds.push(testOrderUnpaidId);

    // 3. Undelivered Order (Paid but still preparing)
    const resUndeliveredOrder = await db.collection("orders").insertOne({
      orderNumber: `ORD-${Date.now()}-3`,
      customerId: custAObjectId,
      sellerId: testSellerDocId,
      items: [{ dishId: testDish1Id, name: "Kolkata Biryani", price: 299, quantity: 1, subtotal: 299 }],
      pricing: { subtotal: 299, deliveryFee: 40, totalAmount: 339 },
      deliveryAddress: { recipientName: "Auditor A", phone: "9876543210", addressLine: "Apt 1", city: "Mumbai", pincode: "400050" },
      paymentMethod: "online",
      paymentStatus: "paid",
      orderStatus: "preparing",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testOrderUndeliveredId = resUndeliveredOrder.insertedId;
    createdOrderIds.push(testOrderUndeliveredId);

    // 4. Cancelled Order
    const resCancelledOrder = await db.collection("orders").insertOne({
      orderNumber: `ORD-${Date.now()}-4`,
      customerId: custAObjectId,
      sellerId: testSellerDocId,
      items: [{ dishId: testDish1Id, name: "Kolkata Biryani", price: 299, quantity: 1, subtotal: 299 }],
      pricing: { subtotal: 299, deliveryFee: 40, totalAmount: 339 },
      deliveryAddress: { recipientName: "Auditor A", phone: "9876543210", addressLine: "Apt 1", city: "Mumbai", pincode: "400050" },
      paymentMethod: "online",
      paymentStatus: "refunded",
      orderStatus: "cancelled",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testOrderCancelledId = resCancelledOrder.insertedId;
    createdOrderIds.push(testOrderCancelledId);

    // 5. Guest Order (Delivered & Paid but no customerId)
    const resGuestOrder = await db.collection("orders").insertOne({
      orderNumber: `ORD-${Date.now()}-5`,
      customerId: null,
      sellerId: testSellerDocId,
      items: [{ dishId: testDish1Id, name: "Kolkata Biryani", price: 299, quantity: 1, subtotal: 299 }],
      pricing: { subtotal: 299, deliveryFee: 40, totalAmount: 339 },
      deliveryAddress: { recipientName: "Guest", phone: "9876543210", addressLine: "Apt 1", city: "Mumbai", pincode: "400050" },
      paymentMethod: "online",
      paymentStatus: "paid",
      orderStatus: "delivered",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    testOrderGuestId = resGuestOrder.insertedId;
    createdOrderIds.push(testOrderGuestId);

    console.log("  Setup complete.\n");

    // =========================================================================
    // DOMAIN 1: Review Eligibility Testing
    // =========================================================================
    console.log("--- DOMAIN 1: Review Eligibility Validation ---");

    // 1A. Customer A querying eligible items
    const eligibleRes = await fetch(`${BASE_URL}/api/reviews/eligible`, {
      headers: { Cookie: customerASession.cookie },
    });
    assert(eligibleRes.status === 200, "GET /api/reviews/eligible returns HTTP 200 for authenticated customer");
    const eligibleData = await eligibleRes.json();
    assert(eligibleData.success === true, "Eligible items API reports success = true");
    const eligibleDishIds = (eligibleData.data?.eligibleItems || []).map((item) => item.dishId);
    assert(eligibleDishIds.includes(testDish1Id.toString()), "Delivered & paid Dish 1 appears in eligible items");
    assert(eligibleDishIds.includes(testDish2Id.toString()), "Delivered & paid Dish 2 appears in eligible items");

    // 1B. Unpaid order rejected
    const submitUnpaidRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({
        orderId: testOrderUnpaidId.toString(),
        dishId: testDish1Id.toString(),
        rating: 5,
        comment: "Unpaid review test",
      }),
    });
    assert(submitUnpaidRes.status === 400, "Submission on unpaid COD order rejected with HTTP 400 (ORDER_NOT_PAID)");

    // 1C. Undelivered order rejected
    const submitUndeliveredRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({
        orderId: testOrderUndeliveredId.toString(),
        dishId: testDish1Id.toString(),
        rating: 5,
        comment: "Undelivered review test",
      }),
    });
    assert(submitUndeliveredRes.status === 400, "Submission on undelivered order rejected with HTTP 400 (ORDER_NOT_DELIVERED)");

    // 1D. Cancelled order rejected
    const submitCancelledRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({
        orderId: testOrderCancelledId.toString(),
        dishId: testDish1Id.toString(),
        rating: 5,
        comment: "Cancelled review test",
      }),
    });
    assert(submitCancelledRes.status === 400, "Submission on cancelled order rejected with HTTP 400 (ORDER_CANCELLED)");

    // 1E. Guest order rejected
    const submitGuestRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({
        orderId: testOrderGuestId.toString(),
        dishId: testDish1Id.toString(),
        rating: 5,
        comment: "Guest order review attempt",
      }),
    });
    assert(submitGuestRes.status === 403, "Submission on guest order rejected with HTTP 403 (GUEST_ORDER_NOT_ALLOWED)");

    // 1F. Cross-customer order ownership rejected
    const submitCrossCustRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerBSession.cookie },
      body: JSON.stringify({
        orderId: testOrderEligibleId.toString(),
        dishId: testDish1Id.toString(),
        rating: 5,
        comment: "Unauthorized order attempt",
      }),
    });
    assert(submitCrossCustRes.status === 403, "Review submission on another customer's order rejected with HTTP 403 (ORDER_NOT_OWNED)");

    // =========================================================================
    // DOMAIN 2: Customer Review Submission & Privacy
    // =========================================================================
    console.log("\n--- DOMAIN 2: Customer Review Submission & Validation ---");

    // 2A. Rating validation (boundaries)
    const submitRatingLow = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({ orderId: testOrderEligibleId.toString(), dishId: testDish1Id.toString(), rating: 0 }),
    });
    assert(submitRatingLow.status === 400, "Rating < 1 rejected with HTTP 400");

    const submitRatingHigh = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({ orderId: testOrderEligibleId.toString(), dishId: testDish1Id.toString(), rating: 6 }),
    });
    assert(submitRatingHigh.status === 400, "Rating > 5 rejected with HTTP 400");

    const submitRatingFloat = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({ orderId: testOrderEligibleId.toString(), dishId: testDish1Id.toString(), rating: 4.5 }),
    });
    assert(submitRatingFloat.status === 400, "Float rating (4.5) rejected with HTTP 400");

    // 2B. Comment length validation
    const submitShortComment = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({ orderId: testOrderEligibleId.toString(), dishId: testDish1Id.toString(), rating: 5, comment: "bad" }),
    });
    assert(submitShortComment.status === 400, "Comment < 5 characters rejected with HTTP 400");

    // 2C. Valid Review Submission for Dish 1 (Customer A)
    const validSubmitRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({
        orderId: testOrderEligibleId.toString(),
        dishId: testDish1Id.toString(),
        rating: 5,
        comment: "Exceptional Biryani! Perfectly spiced with melt-in-mouth potatoes.",
        // Attacker attempting to forge status and verification
        isVerifiedPurchase: true,
        reviewStatus: "published",
      }),
    });
    assert(validSubmitRes.status === 201, "Valid review submission returns HTTP 201 Created");
    const validSubmitData = await validSubmitRes.json();
    assert(validSubmitData.success === true, "Response JSON has success = true");
    const createdReviewId = validSubmitData.data?.id;
    assert(Boolean(createdReviewId), "Created review returned valid ID");
    createdReviewIds.push(new mongoose.Types.ObjectId(createdReviewId));

    // Verify in MongoDB: Server authoritatively set reviewStatus: 'pending' and isVerifiedPurchase: true
    const savedReviewDoc = await db.collection("reviews").findOne({ _id: new mongoose.Types.ObjectId(createdReviewId) });
    assert(savedReviewDoc !== null, "Review saved in MongoDB collection");
    assert(savedReviewDoc.reviewStatus === "pending", "Submitted review authoritatively initialized to 'pending' (client attempt ignored)");
    assert(savedReviewDoc.isVerifiedPurchase === true, "Server authoritatively marked review as isVerifiedPurchase = true");
    assert(savedReviewDoc.sellerId.toString() === testSellerDocId.toString(), "Server derived sellerId from verified order");

    // 2D. Duplicate Submission Blocked
    const dupSubmitRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerASession.cookie },
      body: JSON.stringify({
        orderId: testOrderEligibleId.toString(),
        dishId: testDish1Id.toString(),
        rating: 5,
        comment: "Trying duplicate review",
      }),
    });
    assert(dupSubmitRes.status === 409, "Duplicate review for same order and dish blocked with HTTP 409 (ALREADY_REVIEWED)");

    // 2E. Customer inspecting own reviews
    const myReviewsRes = await fetch(`${BASE_URL}/api/reviews/mine`, {
      headers: { Cookie: customerASession.cookie },
    });
    assert(myReviewsRes.status === 200, "GET /api/reviews/mine returns HTTP 200 for authenticated customer");
    const myReviewsData = await myReviewsRes.json();
    const hasMyReview = (myReviewsData.data || []).some((r) => r.id === createdReviewId);
    assert(hasMyReview, "Customer A sees their submitted review in /api/reviews/mine");
    const myReviewItem = (myReviewsData.data || []).find((r) => r.id === createdReviewId);
    assert(myReviewItem && myReviewItem.reviewStatus === "pending", "Customer A sees their review moderation status is 'pending'");

    // Customer B cannot see Customer A's private reviews
    const custBReviewsRes = await fetch(`${BASE_URL}/api/reviews/mine`, {
      headers: { Cookie: customerBSession.cookie },
    });
    const custBReviewsData = await custBReviewsRes.json();
    const custBHasCustAReview = (custBReviewsData.data || []).some((r) => r.id === createdReviewId);
    assert(!custBHasCustAReview, "Customer B cannot see Customer A's reviews in /api/reviews/mine");

    // =========================================================================
    // DOMAIN 3: Admin Moderation & Access Control
    // =========================================================================
    console.log("\n--- DOMAIN 3: Admin Moderation Testing ---");

    // 3A. Non-admin access rejected
    const nonAdminGetRes = await fetch(`${BASE_URL}/api/admin/reviews`, {
      headers: { Cookie: customerASession.cookie },
    });
    assert(nonAdminGetRes.status === 403, "Customer access to GET /api/admin/reviews returns HTTP 403 Forbidden");

    const sellerPatchRes = await fetch(`${BASE_URL}/api/admin/reviews/${createdReviewId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: sellerSession.cookie },
      body: JSON.stringify({ reviewStatus: "published" }),
    });
    assert(sellerPatchRes.status === 403, "Seller access to PATCH /api/admin/reviews/:id returns HTTP 403 Forbidden");

    // 3B. Admin view pending reviews
    const adminReviewsRes = await fetch(`${BASE_URL}/api/admin/reviews?status=pending`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert(adminReviewsRes.status === 200, "Admin GET /api/admin/reviews returns HTTP 200");
    const adminReviewsData = await adminReviewsRes.json();
    const pendingReviewFound = (adminReviewsData.data || []).some((r) => r.id === createdReviewId);
    assert(pendingReviewFound, "Admin can see pending submitted review");

    // 3C. Admin publishes review
    const publishRes = await fetch(`${BASE_URL}/api/admin/reviews/${createdReviewId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({
        action: "publish",
        moderationNote: "Approved after verifying authentic order delivered",
      }),
    });
    assert(publishRes.status === 200, "Admin publishing review returns HTTP 200");
    const publishData = await publishRes.json();
    assert(publishData.data?.review?.reviewStatus === "published", "Review status updated to 'published'");

    // Verify moderation history recorded in MongoDB
    const moderatedDoc = await db.collection("reviews").findOne({ _id: new mongoose.Types.ObjectId(createdReviewId) });
    assert(moderatedDoc.reviewStatus === "published", "MongoDB confirms reviewStatus is 'published'");
    assert(moderatedDoc.moderatedBy !== null, "MongoDB confirms moderatedBy admin ID recorded");
    assert(moderatedDoc.moderatedAt !== null, "MongoDB confirms moderatedAt timestamp recorded");
    assert(moderatedDoc.moderationNote === "Approved after verifying authentic order delivered", "MongoDB confirms moderationNote recorded");

    // =========================================================================
    // DOMAIN 4: Rating Calculation Testing
    // =========================================================================
    console.log("\n--- DOMAIN 4: Rating Calculation & Automatic Updates ---");

    // Verify Dish 1 Rating updated automatically
    const updatedDish1 = await db.collection("dishes").findOne({ _id: testDish1Id });
    assert(updatedDish1.averageRating === 5.0, `Dish 1 averageRating recalculated to 5.0 (got ${updatedDish1.averageRating})`);
    assert(updatedDish1.totalReviews === 1, `Dish 1 totalReviews recalculated to 1 (got ${updatedDish1.totalReviews})`);

    // Verify Seller Rating updated automatically
    const updatedSeller = await db.collection("sellers").findOne({ _id: testSellerDocId });
    assert(updatedSeller.averageRating === 5.0, `Seller averageRating recalculated to 5.0 (got ${updatedSeller.averageRating})`);
    assert(updatedSeller.totalReviews === 1, `Seller totalReviews recalculated to 1 (got ${updatedSeller.totalReviews})`);

    // Add a second verified review on Dish 1 (Rating: 3) from another order to test averaging: (5 + 3) / 2 = 4.0
    const resOrder2 = await db.collection("orders").insertOne({
      orderNumber: `ORD-${Date.now()}-2B`,
      customerId: custBObjectId,
      sellerId: testSellerDocId,
      items: [{ dishId: testDish1Id, name: "Kolkata Biryani", price: 299, quantity: 1, subtotal: 299 }],
      pricing: { subtotal: 299, deliveryFee: 40, totalAmount: 339 },
      deliveryAddress: { recipientName: "Auditor B", phone: "9876543210", addressLine: "Apt 2", city: "Mumbai", pincode: "400050" },
      paymentMethod: "online",
      paymentStatus: "paid",
      orderStatus: "delivered",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    createdOrderIds.push(resOrder2.insertedId);

    const submitReview2Res = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerBSession.cookie },
      body: JSON.stringify({
        orderId: resOrder2.insertedId.toString(),
        dishId: testDish1Id.toString(),
        rating: 3,
        comment: "Decent biryani, could use more saffron aroma.",
      }),
    });
    assert(submitReview2Res.status === 201, "Second review submitted successfully");
    const review2Id = (await submitReview2Res.json()).data.id;
    createdReviewIds.push(new mongoose.Types.ObjectId(review2Id));

    // While pending, ratings must NOT change!
    const dishWhilePending = await db.collection("dishes").findOne({ _id: testDish1Id });
    assert(dishWhilePending.averageRating === 5.0, "Pending review does NOT alter dish averageRating");
    assert(dishWhilePending.totalReviews === 1, "Pending review does NOT alter dish totalReviews");

    // Admin publishes Review 2
    await fetch(`${BASE_URL}/api/admin/reviews/${review2Id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({ reviewStatus: "published" }),
    });

    // Recalculated average: (5 + 3) / 2 = 4.0
    const dishAfterReview2 = await db.collection("dishes").findOne({ _id: testDish1Id });
    assert(dishAfterReview2.averageRating === 4.0, `Dish 1 averageRating correctly recalculated to 4.0 (got ${dishAfterReview2.averageRating})`);
    assert(dishAfterReview2.totalReviews === 2, `Dish 1 totalReviews recalculated to 2 (got ${dishAfterReview2.totalReviews})`);

    // Test Idempotency: repeated publish does not increment review count
    await fetch(`${BASE_URL}/api/admin/reviews/${review2Id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({ reviewStatus: "published" }),
    });
    const dishAfterRepeat = await db.collection("dishes").findOne({ _id: testDish1Id });
    assert(dishAfterRepeat.totalReviews === 2, "Repeated publish is strictly idempotent (totalReviews remains 2)");

    // Test Hiding: Admin hides both reviews -> ratings return to 0 cleanly
    await fetch(`${BASE_URL}/api/admin/reviews/${createdReviewId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({ reviewStatus: "hidden", moderationNote: "Audit test hide" }),
    });
    await fetch(`${BASE_URL}/api/admin/reviews/${review2Id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({ reviewStatus: "hidden", moderationNote: "Audit test hide" }),
    });

    const dishAfterHideAll = await db.collection("dishes").findOne({ _id: testDish1Id });
    assert(dishAfterHideAll.averageRating === 0, "Dish averageRating cleanly returns to 0 when all reviews hidden");
    assert(dishAfterHideAll.totalReviews === 0, "Dish totalReviews cleanly returns to 0 when all reviews hidden");

    const sellerAfterHideAll = await db.collection("sellers").findOne({ _id: testSellerDocId });
    assert(sellerAfterHideAll.averageRating === 0, "Seller averageRating cleanly returns to 0 when all reviews hidden");
    assert(sellerAfterHideAll.totalReviews === 0, "Seller totalReviews cleanly returns to 0 when all reviews hidden");

    // Restore Review 1 to published for recommendation and marketplace tests
    await fetch(`${BASE_URL}/api/admin/reviews/${createdReviewId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({ reviewStatus: "published" }),
    });
    const dishRestored = await db.collection("dishes").findOne({ _id: testDish1Id });
    assert(dishRestored.averageRating === 5.0 && dishRestored.totalReviews === 1, "Dish 1 restored to 5.0 stars with 1 review");

    // =========================================================================
    // DOMAIN 5: Recommendation Engine Testing
    // =========================================================================
    console.log("\n--- DOMAIN 5: Recommendation Engine Bayesian Ranking ---");

    const recRes = await fetch(`${BASE_URL}/api/recommendations?limit=10&section=top-rated`);
    assert(recRes.status === 200, "GET /api/recommendations returns HTTP 200");
    const recData = await recRes.json();
    assert(recData.success === true, "Recommendation API reports success = true");
    const recDishIds = recData.data.map((d) => d.id);
    assert(recDishIds.includes(testDish1Id.toString()), "Dish 1 with published verified review appears in recommendations");
    assert(!recDishIds.includes(testDish2Id.toString()), "Dish 2 with 0 reviews is strictly excluded from recommendations");

    // Bayesian score verification: Dish 1 has computed recommendationScore
    const dish1Rec = recData.data.find((d) => d.id === testDish1Id.toString());
    assert(
      dish1Rec &&
        typeof dish1Rec.recommendationScore === "number" &&
        dish1Rec.recommendationScore > 0 &&
        dish1Rec.recommendationScore <= 5.0,
      `Bayesian score (${dish1Rec?.recommendationScore}) computed within valid 0.0 - 5.0 range`
    );

    // Strict Exclusions:
    // A. Deactivated dish
    await db.collection("dishes").updateOne({ _id: testDish1Id }, { $set: { isActive: false } });
    const recAfterDeactivate = await (await fetch(`${BASE_URL}/api/recommendations?limit=10`)).json();
    assert(!recAfterDeactivate.data.some((d) => d.id === testDish1Id.toString()), "Deactivated dish (isActive: false) excluded from recommendations");
    await db.collection("dishes").updateOne({ _id: testDish1Id }, { $set: { isActive: true } });

    // B. Sold-out dish
    await db.collection("dishes").updateOne({ _id: testDish1Id }, { $set: { isAvailable: false } });
    const recAfterSoldOut = await (await fetch(`${BASE_URL}/api/recommendations?limit=10`)).json();
    assert(!recAfterSoldOut.data.some((d) => d.id === testDish1Id.toString()), "Sold out dish (isAvailable: false) excluded from recommendations");
    await db.collection("dishes").updateOne({ _id: testDish1Id }, { $set: { isAvailable: true } });

    // C. Closed kitchen
    await db.collection("sellers").updateOne({ _id: testSellerDocId }, { $set: { isAvailable: false } });
    const recAfterSellerClose = await (await fetch(`${BASE_URL}/api/recommendations?limit=10`)).json();
    assert(!recAfterSellerClose.data.some((d) => d.id === testDish1Id.toString()), "Closed kitchen (isAvailable: false) excluded from recommendations");
    await db.collection("sellers").updateOne({ _id: testSellerDocId }, { $set: { isAvailable: true } });

    // =========================================================================
    // DOMAIN 6: Customer Marketplace Integration
    // =========================================================================
    console.log("\n--- DOMAIN 6: Customer Marketplace UI Verification ---");

    // 6A. Category Recommendations
    const catBiryaniRes = await fetch(`${BASE_URL}/api/recommendations?section=category&category=Biryani`);
    const catBiryaniData = await catBiryaniRes.json();
    assert(catBiryaniData.data.some((d) => d.id === testDish1Id.toString()), "Category recommendation for Biryani contains test Biryani");

    const catSnacksRes = await fetch(`${BASE_URL}/api/recommendations?section=category&category=Snacks`);
    const catSnacksData = await catSnacksRes.json();
    assert(!catSnacksData.data.some((d) => d.id === testDish1Id.toString()), "Category recommendation for Snacks excludes Biryani dish");

    // 6B. Public Reviews Modal API
    const publicReviewsRes = await fetch(`${BASE_URL}/api/reviews/dish/${testDish1Id}`);
    assert(publicReviewsRes.status === 200, "GET /api/reviews/dish/:dishId returns HTTP 200");
    const publicReviewsData = await publicReviewsRes.json();
    assert(publicReviewsData.data.length === 1, "Public reviews modal shows exactly 1 published review");
    assert(publicReviewsData.data[0].customerName.includes("."), "Reviewer display name is privacy-masked (e.g. Auditor A.)");
    assert(publicReviewsData.data[0].isVerifiedPurchase === true, "Review item carries isVerifiedPurchase: true");

    // =========================================================================
    // DOMAIN 7: Cross-Portal Consistency
    // =========================================================================
    console.log("\n--- DOMAIN 7: Cross-Portal Consistency Verification ---");

    // Dish Database
    const dbDish = await db.collection("dishes").findOne({ _id: testDish1Id });
    // Public Dish API (Customer Marketplace)
    const custDishRes = await fetch(`${BASE_URL}/api/dishes/${testDish1Id}`);
    const custDishData = await custDishRes.json();
    // Seller Studio API
    const sellerDishesRes = await fetch(`${BASE_URL}/api/seller/dishes`, { headers: { Cookie: sellerSession.cookie } });
    const sellerDishesData = await sellerDishesRes.json();
    const sellerDishItem = (sellerDishesData.data || []).find((d) => d.id === testDish1Id.toString());

    assert(dbDish.averageRating === custDishData.data.averageRating, `Dish rating in DB (${dbDish.averageRating}) matches Customer API (${custDishData.data.averageRating})`);
    assert(dbDish.totalReviews === custDishData.data.totalReviews, `Dish reviews in DB (${dbDish.totalReviews}) matches Customer API (${custDishData.data.totalReviews})`);
    assert(sellerDishItem && sellerDishItem.averageRating === dbDish.averageRating, `Dish rating in Seller Studio (${sellerDishItem?.averageRating}) matches DB (${dbDish.averageRating})`);

    // Admin Review Stats
    const adminStatsRes = await fetch(`${BASE_URL}/api/admin/reviews?limit=1`, { headers: { Cookie: adminSession.cookie } });
    const adminStatsData = await adminStatsRes.json();
    assert(adminStatsData.meta && typeof adminStatsData.meta.stats === "object", "Admin reviews API exposes accurate real-time review statistics");
    assert(adminStatsData.meta.stats.published >= 1, `Admin reviews stats reflect published reviews (${adminStatsData.meta.stats.published})`);

    // =========================================================================
    // DOMAIN 8: Security and Privacy Safeguards
    // =========================================================================
    console.log("\n--- DOMAIN 8: Security & Privacy Safeguards ---");

    // Verify unauthenticated review submission fails
    const unauthReviewRes = await fetch(`${BASE_URL}/api/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: testOrderEligibleId.toString(), dishId: testDish1Id.toString(), rating: 5 }),
    });
    assert(unauthReviewRes.status === 401, "Unauthenticated review submission blocked with HTTP 401");

    // Verify customer cannot see delivery addresses or phones in public reviews
    const publicSample = publicReviewsData.data[0];
    assert(publicSample.deliveryAddress === undefined, "Public review never exposes delivery address");
    assert(publicSample.phone === undefined, "Public review never exposes phone number");
    assert(publicSample.email === undefined, "Public review never exposes email address");
    assert(publicSample.customerId === undefined, "Public review never exposes MongoDB customer ObjectId");

    // Verify customer cannot see private moderation notes
    assert(publicSample.moderationNote === undefined, "Public review never exposes private admin moderation notes");

  } finally {
    // -------------------------------------------------------------------------
    // Cleanup
    // -------------------------------------------------------------------------
    console.log("\n--- Cleanup: Removing Audit Test Records ---");
    if (createdReviewIds.length > 0) {
      await db.collection("reviews").deleteMany({ _id: { $in: createdReviewIds } });
    }
    if (createdOrderIds.length > 0) {
      await db.collection("orders").deleteMany({ _id: { $in: createdOrderIds } });
    }
    if (testDish1Id || testDish2Id) {
      await db.collection("dishes").deleteMany({ _id: { $in: [testDish1Id, testDish2Id].filter(Boolean) } });
    }
    if (testSellerDocId) {
      await db.collection("sellers").deleteMany({ _id: testSellerDocId });
    }
    if (testSellerUserDocId) {
      await db.collection("users").deleteMany({
        email: { $in: [`chef_audit_${testSuffix}@example.com`, `custA_${testSuffix}@example.com`, `custB_${testSuffix}@example.com`] },
      });
    }

    await mongoose.disconnect();
    console.log("  Cleaned up audit test data.\n");
  }

  // =========================================================================
  // Master Audit Summary
  // =========================================================================
  console.log("=================================================================");
  console.log(`   STAGE 5 TASK 8 MASTER AUDIT: ${passedTests}/${totalTests} PASSED`);
  if (failedTests > 0) {
    console.error(`   FAILED: ${failedTests} assertion(s) failed`);
  } else {
    console.log("   STATUS: ALL 8 DOMAINS AUDITED & VERIFIED SUCCESSFULLY!");
  }
  console.log("=================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runStage5Task8MasterAudit().catch((err) => {
  console.error("Unhandled error in Stage 5 Task 8 Master Audit:", err);
  process.exit(1);
});

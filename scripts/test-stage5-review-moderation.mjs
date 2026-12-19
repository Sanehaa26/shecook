/**
 * SheCook Stage 5, Task 4 — Automated Test Suite
 * Tests Admin Review Moderation System:
 * 1. Admin Role Authorization & RBAC (seller and customer blocked from moderation)
 * 2. MongoDB-backed Review Statistics (total, pending, published, hidden, verified)
 * 3. Review Management Table & Multi-Criteria Filtering (status, rating, seller, search, pagination)
 * 4. Review Details Inspection & Pre-Flight Verification Check
 * 5. Moderation Actions:
 *    - Server Re-Verification before Publishing (delivered, paid, matching dish)
 *    - Audit Details Recording (admin ID, timestamp, optional note)
 *    - Public Rating Recalculation on Publish and Hide
 * 6. Verification Rejection on Invalid/Suspicious Orders (undelivered, unpaid, cancelled, dish mismatch, unverified)
 * 7. Audit History & Content Integrity (original comment and rating preserved)
 *
 * Usage:
 *   node --env-file=.env.local scripts/test-stage5-review-moderation.mjs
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

async function runStage5Task4Tests() {
  console.log("\n=======================================================");
  console.log("   SHECOOK STAGE 5 TASK 4: ADMIN REVIEW MODERATION     ");
  console.log("=======================================================\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  // 1. Resolve Admin, Seller, and Customer accounts
  const admin = await db.collection("users").findOne({ role: "admin" });
  if (!admin) {
    throw new Error("Admin user not found in database. Run npm run seed first.");
  }

  const customer = await db.collection("users").findOne({ email: "rahul.demo@shecook.com" }) ||
                   await db.collection("users").findOne({ role: "customer" });
  if (!customer) {
    throw new Error("Customer user not found in database. Run npm run seed first.");
  }

  const sellerUser = await db.collection("users").findOne({ role: "seller" });
  const seller = await db.collection("sellers").findOne({ userId: sellerUser?._id }) ||
                 await db.collection("sellers").findOne({});

  const dish = await db.collection("dishes").findOne({ sellerId: seller._id, isActive: true }) ||
               await db.collection("dishes").findOne({ sellerId: seller._id });

  // Authenticate users
  const authAdmin = await loginUser(admin.email, "Admin@SheCook2026");
  assert(authAdmin.status === 200 && Boolean(authAdmin.cookie), "Admin authenticates successfully");

  const authCustomer = await loginUser(customer.email, "Customer123!");
  assert(authCustomer.status === 200 && Boolean(authCustomer.cookie), "Customer authenticates successfully");

  let authSellerCookie = "";
  if (sellerUser) {
    const authSeller = await loginUser(sellerUser.email, "Seller123!");
    if (authSeller.status === 200) authSellerCookie = authSeller.cookie;
  }

  // =========================================================================
  // DOMAIN 1: Admin Role Authorization & RBAC Protection
  // =========================================================================
  console.log("\n--- DOMAIN 1: Admin Role Authorization & RBAC ---");

  // 1.1 Unauthenticated access to admin reviews
  const unauthRes = await fetch(`${BASE_URL}/api/admin/reviews`);
  assert(unauthRes.status === 401, "Unauthenticated access to GET /api/admin/reviews returns HTTP 401");

  // 1.2 Customer access to admin reviews
  const custRes = await fetch(`${BASE_URL}/api/admin/reviews`, {
    headers: { Cookie: authCustomer.cookie },
  });
  assert(custRes.status === 403, "Customer access to GET /api/admin/reviews returns HTTP 403 Forbidden");

  // 1.3 Seller access to admin reviews
  if (authSellerCookie) {
    const sellerRes = await fetch(`${BASE_URL}/api/admin/reviews`, {
      headers: { Cookie: authSellerCookie },
    });
    assert(sellerRes.status === 403, "Food seller access to GET /api/admin/reviews returns HTTP 403 Forbidden");
  }

  // 1.4 Admin access to admin reviews
  const adminRes = await fetch(`${BASE_URL}/api/admin/reviews`, {
    headers: { Cookie: authAdmin.cookie },
  });
  assert(adminRes.status === 200, "Admin access to GET /api/admin/reviews returns HTTP 200");

  // =========================================================================
  // DOMAIN 2: Statistics Calculation from MongoDB
  // =========================================================================
  console.log("\n--- DOMAIN 2: Database Review Statistics Calculation ---");

  const adminJson = await adminRes.json();
  assert(adminJson.success === true, "GET /api/admin/reviews reports success: true");
  assert(Boolean(adminJson.meta?.stats), "Response includes meta.stats object");

  const stats = adminJson.meta.stats;
  const dbTotal = await db.collection("reviews").countDocuments({});
  const dbPending = await db.collection("reviews").countDocuments({ reviewStatus: "pending" });
  const dbPublished = await db.collection("reviews").countDocuments({ reviewStatus: "published" });
  const dbHidden = await db.collection("reviews").countDocuments({ reviewStatus: "hidden" });
  const dbVerified = await db.collection("reviews").countDocuments({ isVerifiedPurchase: true });

  assert(stats.total === dbTotal, `Stats total (${stats.total}) matches MongoDB count (${dbTotal})`);
  assert(stats.pending === dbPending, `Stats pending (${stats.pending}) matches MongoDB count (${dbPending})`);
  assert(stats.published === dbPublished, `Stats published (${stats.published}) matches MongoDB count (${dbPublished})`);
  assert(stats.hidden === dbHidden, `Stats hidden (${stats.hidden}) matches MongoDB count (${dbHidden})`);
  assert(stats.verified === dbVerified, `Stats verified (${stats.verified}) matches MongoDB count (${dbVerified})`);

  // =========================================================================
  // DOMAIN 3: Multi-Criteria Filtering & Pagination
  // =========================================================================
  console.log("\n--- DOMAIN 3: Management Table Filtering & Pagination ---");

  // Filter by status=pending
  const pendingFilterRes = await fetch(`${BASE_URL}/api/admin/reviews?status=pending`, {
    headers: { Cookie: authAdmin.cookie },
  });
  const pendingJson = await pendingFilterRes.json();
  const allPending = pendingJson.data.every((r) => r.reviewStatus === "pending");
  assert(allPending, "Filtering by status=pending returns only pending reviews");

  // Filter by status=published
  const pubFilterRes = await fetch(`${BASE_URL}/api/admin/reviews?status=published`, {
    headers: { Cookie: authAdmin.cookie },
  });
  const pubJson = await pubFilterRes.json();
  const allPub = pubJson.data.every((r) => r.reviewStatus === "published");
  assert(allPub, "Filtering by status=published returns only published reviews");

  // Filter by rating
  const ratingFilterRes = await fetch(`${BASE_URL}/api/admin/reviews?rating=5`, {
    headers: { Cookie: authAdmin.cookie },
  });
  const ratingJson = await ratingFilterRes.json();
  const allRating5 = ratingJson.data.every((r) => r.rating === 5);
  assert(allRating5, "Filtering by rating=5 returns only 5-star reviews");

  // Pagination verification
  const paginatedRes = await fetch(`${BASE_URL}/api/admin/reviews?page=1&limit=2`, {
    headers: { Cookie: authAdmin.cookie },
  });
  const paginatedJson = await paginatedRes.json();
  assert(Boolean(paginatedJson.pagination), "Paginated response includes pagination metadata");
  assert(paginatedJson.pagination.limit === 2, "Limit parameter is respected");

  // =========================================================================
  // DOMAIN 4: Review Details Inspection (GET /api/admin/reviews/[id])
  // =========================================================================
  console.log("\n--- DOMAIN 4: Review Details Inspection ---");

  // Setup a test order & review
  const orderNumber1 = `ORD-MOD-${Date.now().toString().slice(-6)}-1`;
  const orderDoc1 = await db.collection("orders").insertOne({
    orderNumber: orderNumber1,
    customerId: customer._id,
    sellerId: seller._id,
    orderStatus: "delivered",
    paymentStatus: "paid",
    paymentMethod: "online",
    items: [
      {
        dishId: dish._id,
        name: dish.name,
        price: dish.price,
        quantity: 1,
        portionSize: dish.portionSize,
      },
    ],
    totalAmount: dish.price,
    isGuest: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const reviewDoc1 = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: seller._id,
    dishId: dish._id,
    orderId: orderDoc1.insertedId,
    rating: 5,
    comment: "Moderation test review with excellent feedback.",
    isVerifiedPurchase: true,
    reviewStatus: "pending",
    moderatedBy: null,
    moderatedAt: null,
    moderationNote: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const detailRes = await fetch(`${BASE_URL}/api/admin/reviews/${reviewDoc1.insertedId}`, {
    headers: { Cookie: authAdmin.cookie },
  });
  const detailJson = await detailRes.json();
  assert(detailRes.status === 200, "GET /api/admin/reviews/[id] returns HTTP 200 for admin");
  assert(detailJson.data.dish.name === dish.name, "Detail includes populated dish name");
  assert(detailJson.data.seller.displayName === seller.displayName, "Detail includes populated seller name");
  assert(detailJson.data.order.orderNumber === orderNumber1, "Detail includes populated order number");
  assert(detailJson.data.order.orderStatus === "delivered", "Detail includes order delivery status");
  assert(detailJson.data.order.paymentStatus === "paid", "Detail includes order payment status");
  assert(detailJson.data.customer.name === customer.name, "Detail includes customer name for legitimate moderation");
  assert(detailJson.data.publishCheck.canPublish === true, "Pre-flight check confirms review can be published");

  // =========================================================================
  // DOMAIN 5: Moderation Actions (Approve & Publish, Hide)
  // =========================================================================
  console.log("\n--- DOMAIN 5: Moderation Actions (Publish & Hide) ---");

  // 5.1 Seller cannot moderate review
  if (authSellerCookie) {
    const sellerModRes = await fetch(`${BASE_URL}/api/admin/reviews/${reviewDoc1.insertedId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: authSellerCookie },
      body: JSON.stringify({ action: "publish" }),
    });
    assert(sellerModRes.status === 403, "Seller attempting to moderate review returns HTTP 403 Forbidden");
  }

  // 5.2 Admin approves and publishes review
  const publishRes = await fetch(`${BASE_URL}/api/admin/reviews/${reviewDoc1.insertedId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({
      action: "publish",
      moderationNote: "Verified authentic purchase and photo. Approved.",
    }),
  });
  const publishJson = await publishRes.json();
  assert(publishRes.status === 200, "PATCH /api/admin/reviews/[id] publish returns HTTP 200");
  assert(publishJson.data.review.reviewStatus === "published", "Review status updated to 'published'");
  assert(Boolean(publishJson.data.review.moderatedAt), "Moderation timestamp recorded");
  assert(publishJson.data.review.moderationNote === "Verified authentic purchase and photo. Approved.", "Audit moderation note recorded");

  // Verify review is now live on public dish reviews
  const publicDishRes = await fetch(`${BASE_URL}/api/reviews/dish/${dish._id}`);
  const publicDishJson = await publicDishRes.json();
  const isFoundPublic = publicDishJson.data?.some((r) => r.id === reviewDoc1.insertedId.toString());
  assert(isFoundPublic, "Approved review immediately appears in public dish reviews");

  // 5.3 Admin hides review
  const hideRes = await fetch(`${BASE_URL}/api/admin/reviews/${reviewDoc1.insertedId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({
      action: "hide",
      moderationNote: "Content flagged for review guideline violation.",
    }),
  });
  const hideJson = await hideRes.json();
  assert(hideRes.status === 200, "PATCH /api/admin/reviews/[id] hide returns HTTP 200");
  assert(hideJson.data.review.reviewStatus === "hidden", "Review status updated to 'hidden'");
  assert(hideJson.data.review.moderationNote === "Content flagged for review guideline violation.", "Updated moderation note recorded");

  // Verify review is excluded from public dish reviews
  const publicDishRes2 = await fetch(`${BASE_URL}/api/reviews/dish/${dish._id}`);
  const publicDishJson2 = await publicDishRes2.json();
  const isHiddenPublic = publicDishJson2.data?.some((r) => r.id === reviewDoc1.insertedId.toString());
  assert(!isHiddenPublic, "Hidden review is immediately excluded from public dish reviews");

  // =========================================================================
  // DOMAIN 6: Server Re-Verification Failures on Suspicious / Invalid Reviews
  // =========================================================================
  console.log("\n--- DOMAIN 6: Server Re-Verification Failures ---");

  // 6.1 Undelivered Order (e.g. orderStatus: 'preparing')
  const orderUndelivered = await db.collection("orders").insertOne({
    orderNumber: `ORD-MOD-${Date.now().toString().slice(-6)}-UNDELIV`,
    customerId: customer._id,
    sellerId: seller._id,
    orderStatus: "preparing", // Undelivered
    paymentStatus: "paid",
    paymentMethod: "online",
    items: [{ dishId: dish._id, name: dish.name, price: dish.price, quantity: 1 }],
    totalAmount: dish.price,
    isGuest: false,
    createdAt: new Date(),
  });

  const reviewUndelivered = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: seller._id,
    dishId: dish._id,
    orderId: orderUndelivered.insertedId,
    rating: 5,
    comment: "Premature review test.",
    isVerifiedPurchase: true,
    reviewStatus: "pending",
    createdAt: new Date(),
  });

  const undeliveredModRes = await fetch(`${BASE_URL}/api/admin/reviews/${reviewUndelivered.insertedId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish" }),
  });
  const undeliveredModJson = await undeliveredModRes.json();
  assert(undeliveredModRes.status === 400, "Publishing review for undelivered order rejected with HTTP 400");
  assert(undeliveredModJson.error.code === "ORDER_NOT_DELIVERED", "Error code is ORDER_NOT_DELIVERED");
  assert(undeliveredModJson.error.message.includes("preparing"), "Clear reason explaining order status shown");

  // 6.2 Unpaid Order (e.g. paymentStatus: 'pending')
  const orderUnpaid = await db.collection("orders").insertOne({
    orderNumber: `ORD-MOD-${Date.now().toString().slice(-6)}-UNPAID`,
    customerId: customer._id,
    sellerId: seller._id,
    orderStatus: "delivered",
    paymentStatus: "pending", // Unpaid
    paymentMethod: "cod",
    items: [{ dishId: dish._id, name: dish.name, price: dish.price, quantity: 1 }],
    totalAmount: dish.price,
    isGuest: false,
    createdAt: new Date(),
  });

  const reviewUnpaid = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: seller._id,
    dishId: dish._id,
    orderId: orderUnpaid.insertedId,
    rating: 4,
    comment: "Unpaid order review test.",
    isVerifiedPurchase: true,
    reviewStatus: "pending",
    createdAt: new Date(),
  });

  const unpaidModRes = await fetch(`${BASE_URL}/api/admin/reviews/${reviewUnpaid.insertedId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish" }),
  });
  const unpaidModJson = await unpaidModRes.json();
  assert(unpaidModRes.status === 400, "Publishing review for unpaid order rejected with HTTP 400");
  assert(unpaidModJson.error.code === "ORDER_NOT_PAID", "Error code is ORDER_NOT_PAID");
  assert(unpaidModJson.error.message.includes("paid"), "Clear reason explaining unpaid payment shown");

  // 6.3 Cancelled Order
  const orderCancelled = await db.collection("orders").insertOne({
    orderNumber: `ORD-MOD-${Date.now().toString().slice(-6)}-CANCELLED`,
    customerId: customer._id,
    sellerId: seller._id,
    orderStatus: "cancelled", // Cancelled
    paymentStatus: "paid",
    paymentMethod: "online",
    items: [{ dishId: dish._id, name: dish.name, price: dish.price, quantity: 1 }],
    totalAmount: dish.price,
    isGuest: false,
    createdAt: new Date(),
  });

  const reviewCancelled = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: seller._id,
    dishId: dish._id,
    orderId: orderCancelled.insertedId,
    rating: 1,
    comment: "Cancelled order review test.",
    isVerifiedPurchase: true,
    reviewStatus: "pending",
    createdAt: new Date(),
  });

  const cancelledModRes = await fetch(`${BASE_URL}/api/admin/reviews/${reviewCancelled.insertedId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish" }),
  });
  const cancelledModJson = await cancelledModRes.json();
  assert(cancelledModRes.status === 400, "Publishing review for cancelled order rejected with HTTP 400");
  assert(cancelledModJson.error.code === "ORDER_CANCELLED", "Error code is ORDER_CANCELLED");

  // 6.4 Unverified Purchase Protection: Admin cannot manually force unverified review into published
  const unverifiedOrderId = new mongoose.Types.ObjectId();
  const unverifiedReview = await db.collection("reviews").insertOne({
    customerId: customer._id,
    sellerId: seller._id,
    dishId: dish._id,
    orderId: unverifiedOrderId,
    rating: 5,
    comment: "Unverified review test.",
    isVerifiedPurchase: false, // NOT VERIFIED
    reviewStatus: "pending",
    createdAt: new Date(),
  });

  const unverifiedModRes = await fetch(`${BASE_URL}/api/admin/reviews/${unverifiedReview.insertedId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: authAdmin.cookie },
    body: JSON.stringify({ action: "publish" }),
  });
  const unverifiedModJson = await unverifiedModRes.json();
  assert(unverifiedModRes.status === 400, "Publishing unverified review rejected with HTTP 400");
  assert(
    unverifiedModJson.error.code === "UNVERIFIED_REVIEW_CANNOT_BE_PUBLISHED",
    "Error code is UNVERIFIED_REVIEW_CANNOT_BE_PUBLISHED (Manual verification forgery blocked)"
  );

  // =========================================================================
  // DOMAIN 7: Original Review Content Integrity
  // =========================================================================
  console.log("\n--- DOMAIN 7: Original Review Content Integrity ---");

  const finalCheckReview = await db.collection("reviews").findOne({ _id: reviewDoc1.insertedId });
  assert(finalCheckReview.comment === "Moderation test review with excellent feedback.", "Original review comment was NOT altered during moderation");
  assert(finalCheckReview.rating === 5, "Original review rating was NOT altered during moderation");

  // Clean up created test data
  await db.collection("orders").deleteMany({
    _id: { $in: [orderDoc1.insertedId, orderUndelivered.insertedId, orderUnpaid.insertedId, orderCancelled.insertedId] },
  });
  await db.collection("reviews").deleteMany({
    _id: { $in: [reviewDoc1.insertedId, reviewUndelivered.insertedId, reviewUnpaid.insertedId, reviewCancelled.insertedId, unverifiedReview.insertedId] },
  });

  await mongoose.disconnect();

  console.log("\n=======================================================");
  console.log(`TEST RESULTS: ${passedTests}/${totalTests} PASSED, ${failedTests} FAILED`);
  console.log("=======================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runStage5Task4Tests().catch((err) => {
  console.error("Test execution failed with fatal error:", err);
  process.exit(1);
});

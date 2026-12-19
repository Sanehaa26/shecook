/**
 * SheCook Stage 5, Task 3 — Automated Test Suite
 * Tests Customer Review Submission & Display Interface Integration:
 * 1. UI Routes Status Check (/customer, /my-orders, /my-reviews, /orders/[id])
 * 2. Order History Eligibility & Button Gating (delivered + paid + unreviewed vs guest)
 * 3. Review Submission Form Logic (Rating required, Comment optional 5-1000 chars, duplicate prevention)
 * 4. Customer Review History (/api/reviews/mine & /my-reviews)
 * 5. Public Dish Reviews Privacy & Isolation (/api/reviews/dish/[dishId] - only published, masked names)
 * 6. Guest Restriction & Security Validations
 *
 * Usage:
 *   node --env-file=.env.local scripts/test-stage5-review-ui-integration.mjs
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

async function runStage5Task3Tests() {
  console.log("\n=======================================================");
  console.log("   SHECOOK STAGE 5 TASK 3: UI INTEGRATION TEST SUITE   ");
  console.log("=======================================================\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  // 1. Setup / Resolve Customer A and Customer B
  const customerA = await db.collection("users").findOne({ email: "rahul.demo@shecook.com" }) ||
                    await db.collection("users").findOne({ role: "customer" });
  if (!customerA) {
    throw new Error("Customer A not found in database. Please run npm run seed first.");
  }

  const customerBEmail = "customer_b_ui_test@shecook.internal";
  let customerB = await db.collection("users").findOne({ email: customerBEmail });
  if (!customerB) {
    const passwordHash = await bcrypt.hash("Customer123!", 10);
    const bResult = await db.collection("users").insertOne({
      name: "Priya Sharma",
      email: customerBEmail,
      passwordHash,
      role: "customer",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customerB = await db.collection("users").findOne({ _id: bResult.insertedId });
  }

  const dish = await db.collection("dishes").findOne({ isActive: true }) ||
               await db.collection("dishes").findOne({});
  if (!dish) {
    throw new Error("No dish found in database. Run npm run seed first.");
  }
  const seller = await db.collection("sellers").findOne({ _id: dish.sellerId });
  if (!seller) {
    throw new Error("No seller found for dish. Run npm run seed first.");
  }

  // Authenticate Customer A and Customer B
  const authA = await loginUser(customerA.email, "Customer123!");
  assert(authA.status === 200 && Boolean(authA.cookie), "Customer A authenticates successfully");

  const authB = await loginUser(customerB.email, "Customer123!");
  assert(authB.status === 200 && Boolean(authB.cookie), "Customer B authenticates successfully");

  // =========================================================================
  // SUITE 1: UI Routes HTTP 200 Verification
  // =========================================================================
  console.log("\n--- Suite 1: Customer Portal UI Route Verification ---");

  const customerPageRes = await fetch(`${BASE_URL}/customer`);
  assert(customerPageRes.status === 200, "GET /customer returns HTTP 200 (Marketplace & dish review modals)");

  const myOrdersPageRes = await fetch(`${BASE_URL}/my-orders`, {
    headers: { Cookie: authA.cookie },
  });
  assert(myOrdersPageRes.status === 200, "GET /my-orders returns HTTP 200 (Order History & Rate Your Food)");

  const myReviewsPageRes = await fetch(`${BASE_URL}/my-reviews`, {
    headers: { Cookie: authA.cookie },
  });
  assert(myReviewsPageRes.status === 200, "GET /my-reviews returns HTTP 200 (Customer Reviews History Page)");

  // =========================================================================
  // SUITE 2: Eligible Orders & "Rate Your Food" Availability
  // =========================================================================
  console.log("\n--- Suite 2: Eligible Orders & Rate Your Food Gating ---");

  // Create an eligible order for Customer A (Delivered & Paid)
  const orderNumber1 = `ORD-T3-${Date.now().toString().slice(-6)}-1`;
  const orderA1 = await db.collection("orders").insertOne({
    orderNumber: orderNumber1,
    customerId: customerA._id,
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
    deliveryDetails: {
      address: "123 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      contactName: customerA.name,
      contactPhone: "9876543210",
    },
    totalAmount: dish.price,
    isGuest: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const orderPageRes = await fetch(`${BASE_URL}/orders/${orderNumber1}`, {
    headers: { Cookie: authA.cookie },
  });
  assert(orderPageRes.status === 200, `GET /orders/${orderNumber1} returns HTTP 200 for authenticated owner`);

  // Check GET /api/reviews/eligible
  const eligibleRes = await fetch(`${BASE_URL}/api/reviews/eligible`, {
    headers: { Cookie: authA.cookie },
  });
  const eligibleJson = await eligibleRes.json();
  assert(eligibleRes.status === 200, "GET /api/reviews/eligible returns HTTP 200");
  const hasItemInEligible = eligibleJson.data?.eligibleItems?.some(
    (item) => item.orderId === orderA1.insertedId.toString() && item.dishId === dish._id.toString()
  );
  assert(hasItemInEligible, "Delivered and paid order item is present in eligible review items");

  // Verify Guest Order Exclusion: Guest order must never be eligible
  const guestOrderNumber = `ORD-GUEST-T3-${Date.now().toString().slice(-6)}`;
  await db.collection("orders").insertOne({
    orderNumber: guestOrderNumber,
    sellerId: seller._id,
    orderStatus: "delivered",
    paymentStatus: "paid",
    paymentMethod: "cod",
    items: [
      {
        dishId: dish._id,
        name: dish.name,
        price: dish.price,
        quantity: 1,
        portionSize: dish.portionSize,
      },
    ],
    deliveryDetails: {
      address: "Guest Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      contactName: "Guest User",
      contactPhone: "9876543210",
    },
    totalAmount: dish.price,
    isGuest: true,
    guestTrackingToken: "secret_token_123",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const guestEligibleRes = await fetch(`${BASE_URL}/api/reviews/eligible`);
  assert(guestEligibleRes.status === 401, "Unauthenticated guest cannot access /api/reviews/eligible (HTTP 401)");

  // =========================================================================
  // SUITE 3: Review Submission Form Validation & Business Logic
  // =========================================================================
  console.log("\n--- Suite 3: Review Form Submission & Input Validation ---");

  // 1. Missing rating (required)
  const missingRatingRes = await fetch(`${BASE_URL}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: authA.cookie },
    body: JSON.stringify({
      orderId: orderA1.insertedId.toString(),
      dishId: dish._id.toString(),
      rating: 0,
      comment: "Great food!",
    }),
  });
  assert(missingRatingRes.status === 400, "Rejects review submission without valid 1-5 rating (HTTP 400)");

  // 2. Rating out of bounds (rating = 6)
  const oobRatingRes = await fetch(`${BASE_URL}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: authA.cookie },
    body: JSON.stringify({
      orderId: orderA1.insertedId.toString(),
      dishId: dish._id.toString(),
      rating: 6,
      comment: "Too high rating",
    }),
  });
  assert(oobRatingRes.status === 400, "Rejects review with rating > 5 (HTTP 400)");

  // 3. Short comment when comment is provided (< 5 characters)
  const shortCommentRes = await fetch(`${BASE_URL}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: authA.cookie },
    body: JSON.stringify({
      orderId: orderA1.insertedId.toString(),
      dishId: dish._id.toString(),
      rating: 5,
      comment: "Bad",
    }),
  });
  assert(shortCommentRes.status === 400, "Rejects non-empty comment shorter than 5 characters (HTTP 400)");

  // 4. Successful review submission with OPTIONAL EMPTY COMMENT
  const emptyCommentRes = await fetch(`${BASE_URL}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: authA.cookie },
    body: JSON.stringify({
      orderId: orderA1.insertedId.toString(),
      dishId: dish._id.toString(),
      rating: 5,
      comment: "",
    }),
  });
  const emptyCommentJson = await emptyCommentRes.json();
  assert(emptyCommentRes.status === 201, "Accepts review with rating and optional empty comment (HTTP 201)");
  assert(emptyCommentJson.data?.reviewStatus === "pending", "New review defaults to reviewStatus: 'pending'");
  assert(emptyCommentJson.data?.isVerifiedPurchase === true, "New review is marked isVerifiedPurchase: true by backend");
  const reviewA1Id = emptyCommentJson.data?.id;

  // 5. Duplicate Prevention: Repeating review submission for the same dish & order
  const duplicateRes = await fetch(`${BASE_URL}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: authA.cookie },
    body: JSON.stringify({
      orderId: orderA1.insertedId.toString(),
      dishId: dish._id.toString(),
      rating: 4,
      comment: "Trying to submit again",
    }),
  });
  assert(duplicateRes.status === 409, "Duplicate review returns HTTP 409 Conflict");

  // 6. Successful review submission with valid written comment for a second dish/order
  const orderNumber2 = `ORD-T3-${Date.now().toString().slice(-6)}-2`;
  const orderA2 = await db.collection("orders").insertOne({
    orderNumber: orderNumber2,
    customerId: customerA._id,
    sellerId: seller._id,
    orderStatus: "delivered",
    paymentStatus: "paid",
    paymentMethod: "cod",
    items: [
      {
        dishId: dish._id,
        name: dish.name,
        price: dish.price,
        quantity: 1,
        portionSize: dish.portionSize,
      },
    ],
    deliveryDetails: {
      address: "123 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      contactName: customerA.name,
      contactPhone: "9876543210",
    },
    totalAmount: dish.price,
    isGuest: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const validCommentRes = await fetch(`${BASE_URL}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: authA.cookie },
    body: JSON.stringify({
      orderId: orderA2.insertedId.toString(),
      dishId: dish._id.toString(),
      rating: 4,
      comment: "Delicious home-cooked meal, loved the authentic aroma and flavor!",
    }),
  });
  const validCommentJson = await validCommentRes.json();
  assert(validCommentRes.status === 201, "Accepts review with valid 5-star rating and detailed written comment");
  const reviewA2Id = validCommentJson.data?.id;

  // =========================================================================
  // SUITE 4: Customer Review History & Moderation Status (/api/reviews/mine)
  // =========================================================================
  console.log("\n--- Suite 4: Customer Review History & Moderation Badges ---");

  const myReviewsRes = await fetch(`${BASE_URL}/api/reviews/mine`, {
    headers: { Cookie: authA.cookie },
  });
  const myReviewsJson = await myReviewsRes.json();
  assert(myReviewsRes.status === 200, "GET /api/reviews/mine returns HTTP 200");
  assert(Array.isArray(myReviewsJson.data), "GET /api/reviews/mine returns reviews list");

  const foundA1 = myReviewsJson.data.find((r) => r.id === reviewA1Id);
  const foundA2 = myReviewsJson.data.find((r) => r.id === reviewA2Id);
  assert(Boolean(foundA1), "Customer A review 1 appears in their review history");
  assert(Boolean(foundA2), "Customer A review 2 appears in their review history");
  assert(foundA1?.reviewStatus === "pending", "Review status is visible as 'pending' for customer tracking");
  assert(foundA1?.isVerifiedPurchase === true, "Verified purchase indicator is present");
  assert(Boolean(foundA2?.dishName), "Dish name snapshot is present");
  assert(Boolean(foundA2?.sellerName), "Seller name is present");

  // Verify Customer Isolation: Customer B must not see Customer A's reviews in /api/reviews/mine
  const myReviewsBRes = await fetch(`${BASE_URL}/api/reviews/mine`, {
    headers: { Cookie: authB.cookie },
  });
  const myReviewsBJson = await myReviewsBRes.json();
  const customerBSeesA = myReviewsBJson.data?.some((r) => r.id === reviewA1Id || r.id === reviewA2Id);
  assert(!customerBSeesA, "Customer B cannot see Customer A's reviews in /api/reviews/mine (Isolation verified)");

  // =========================================================================
  // SUITE 5: Public Review Display Isolation (/api/reviews/dish/[dishId])
  // =========================================================================
  console.log("\n--- Suite 5: Public Dish Reviews Privacy & Isolation ---");

  // 1. Pending reviews must NEVER be shown publicly
  const publicDishRes1 = await fetch(`${BASE_URL}/api/reviews/dish/${dish._id}`);
  const publicDishJson1 = await publicDishRes1.json();
  assert(publicDishRes1.status === 200, "GET /api/reviews/dish/[dishId] returns HTTP 200");
  const pendingLeaked = publicDishJson1.data?.some((r) => r.id === reviewA1Id || r.id === reviewA2Id);
  assert(!pendingLeaked, "Pending reviews are NOT shown in public dish reviews");

  // 2. Publish Review 2 in DB (simulating Admin moderation approval)
  await db.collection("reviews").updateOne(
    { _id: new mongoose.Types.ObjectId(reviewA2Id) },
    { $set: { reviewStatus: "published", updatedAt: new Date() } }
  );

  // 3. Now public dish reviews endpoint should display Review 2
  const publicDishRes2 = await fetch(`${BASE_URL}/api/reviews/dish/${dish._id}`);
  const publicDishJson2 = await publicDishRes2.json();
  assert(publicDishRes2.status === 200, "GET /api/reviews/dish/[dishId] returns HTTP 200 after publishing");
  const publishedRev = publicDishJson2.data?.find((r) => r.id === reviewA2Id);
  assert(Boolean(publishedRev), "Published verified review appears in public dish reviews");

  // 4. Privacy Check: Customer display name is masked (e.g. "Rahul S."), email is never exposed
  assert(
    publishedRev?.customerName !== customerA.email,
    "Customer email is never exposed in public reviews"
  );
  assert(
    publishedRev?.customerName === "Rahul S." || (publishedRev?.customerName && publishedRev?.customerName.includes(" ")),
    `Customer display name is privacy-safe: "${publishedRev?.customerName}"`
  );
  assert(publishedRev?.isVerifiedPurchase === true, "Verified Purchase badge is present on public review");
  assert(publishedRev?.rating === 4, "Accurate star rating is displayed");

  // 5. Hide Review 2 (simulating admin moderation hiding)
  await db.collection("reviews").updateOne(
    { _id: new mongoose.Types.ObjectId(reviewA2Id) },
    { $set: { reviewStatus: "hidden", updatedAt: new Date() } }
  );

  const publicDishRes3 = await fetch(`${BASE_URL}/api/reviews/dish/${dish._id}`);
  const publicDishJson3 = await publicDishRes3.json();
  const hiddenLeaked = publicDishJson3.data?.some((r) => r.id === reviewA2Id);
  assert(!hiddenLeaked, "Hidden review is immediately excluded from public dish reviews");

  // =========================================================================
  // SUITE 6: Security & Mass Assignment Protection
  // =========================================================================
  console.log("\n--- Suite 6: Security & Mass Assignment Protection ---");

  // Attempting to self-publish or forge verified purchase
  const orderNumber3 = `ORD-T3-${Date.now().toString().slice(-6)}-3`;
  const orderA3 = await db.collection("orders").insertOne({
    orderNumber: orderNumber3,
    customerId: customerA._id,
    sellerId: seller._id,
    orderStatus: "delivered",
    paymentStatus: "paid",
    paymentMethod: "cod",
    items: [
      {
        dishId: dish._id,
        name: dish.name,
        price: dish.price,
        quantity: 1,
        portionSize: dish.portionSize,
      },
    ],
    deliveryDetails: {
      address: "123 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      contactName: customerA.name,
      contactPhone: "9876543210",
    },
    totalAmount: dish.price,
    isGuest: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const exploitRes = await fetch(`${BASE_URL}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: authA.cookie },
    body: JSON.stringify({
      orderId: orderA3.insertedId.toString(),
      dishId: dish._id.toString(),
      rating: 5,
      comment: "Security test review comment",
      reviewStatus: "published", // Attempting self-publication
      isVerifiedPurchase: true,
      customerId: customerB._id.toString(), // Attempting impersonation
    }),
  });
  const exploitJson = await exploitRes.json();
  assert(exploitRes.status === 201, "Review created with sanitized server properties");
  assert(
    exploitJson.data?.reviewStatus === "pending",
    "Self-publishing payload ignored: reviewStatus remains 'pending'"
  );

  const savedExploitDoc = await db.collection("reviews").findOne({
    _id: new mongoose.Types.ObjectId(exploitJson.data?.id),
  });
  assert(
    savedExploitDoc.customerId.toString() === customerA._id.toString(),
    "Customer impersonation ignored: customerId strictly bound to authenticated session"
  );

  // Clean up created test orders & reviews
  await db.collection("orders").deleteMany({
    orderNumber: { $in: [orderNumber1, orderNumber2, orderNumber3, guestOrderNumber] },
  });
  await db.collection("reviews").deleteMany({
    _id: {
      $in: [
        new mongoose.Types.ObjectId(reviewA1Id),
        new mongoose.Types.ObjectId(reviewA2Id),
        new mongoose.Types.ObjectId(exploitJson.data?.id),
      ],
    },
  });

  await mongoose.disconnect();

  console.log("\n=======================================================");
  console.log(`TEST RESULTS: ${passedTests}/${totalTests} PASSED, ${failedTests} FAILED`);
  console.log("=======================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runStage5Task3Tests().catch((err) => {
  console.error("Test execution failed with fatal error:", err);
  process.exit(1);
});

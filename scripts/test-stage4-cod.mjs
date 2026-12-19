/**
 * SHECOOK — STAGE 4, TASK 4 INTEGRATION TEST SUITE
 * Tests Cash on Delivery (COD) Flow & Security Rules:
 * 1. Complete COD Order Placement (Guest & Registered)
 *    - paymentMethod saved as "COD"
 *    - paymentStatus initialized to "pending"
 *    - orderStatus initialized to "pending"
 *    - Order numbers generated and persisted in MongoDB
 * 2. Order Confirmation & Tracking
 *    - GET /api/orders/[id] returns order details for authenticated customer
 *    - GET /api/orders/[id]?token=... returns order details for guest customer
 *    - Invalid or missing guest token rejected (HTTP 403)
 *    - GET /orders/[id] tracking page returns HTTP 200
 * 3. Strict COD Payment Rules & Tamper Prevention
 *    - COD orders are NOT marked paid on placement
 *    - Customers CANNOT mark their own orders as paid (HTTP 403 Forbidden)
 *    - Unauthenticated users CANNOT mark orders as paid (HTTP 401 Unauthorized)
 *    - Seller B CANNOT modify payment for Seller A's order (HTTP 403 Forbidden)
 *    - Authorized Seller CAN record cash collection (paymentStatus -> "paid")
 */

import fs from "fs";

// Load .env.local if present
try {
  const envContent = fs.readFileSync(".env.local", "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const [key, ...values] = trimmed.split("=");
      if (key && values.length > 0 && !process.env[key.trim()]) {
        process.env[key.trim()] = values.join("=").trim().replace(/^["']|["']$/g, "");
      }
    }
  }
} catch {}

if (!process.env.MONGODB_URI) {
  process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/shecook";
}

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    testsFailed++;
  }
}

async function login(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  const cookie = res.headers.get("set-cookie");
  return { status: res.status, data, cookie };
}

async function runTests() {
  console.log("==========================================================");
  console.log("SHECOOK STAGE 4, TASK 4 — CASH ON DELIVERY (COD) SUITE");
  console.log("Testing COD Checkout, Tracking & Strict Payment Rules");
  console.log("==========================================================\n");

  // -------------------------------------------------------------------------
  // 1. Fetch available dishes from MongoDB
  // -------------------------------------------------------------------------
  console.log("--- 1. FETCHING DISHES FOR COD TESTING ---");
  const dishesRes = await fetch(`${BASE_URL}/api/dishes?limit=10`);
  assert(dishesRes.status === 200, "GET /api/dishes returns HTTP 200");
  const dishesData = await dishesRes.json();
  const dishes = dishesData.data;

  const dish1 = dishes[0];
  const dish1Id = dish1.id || dish1._id;
  console.log(`  Selected Dish: "${dish1.name}" (₹${dish1.price}) by ${dish1.seller.displayName}`);

  const customerPayload = {
    fullName: "Aarav Gupta",
    phone: "9812345678",
    deliveryAddress: "Flat 204, Lotus Enclave, Golf Course Road",
    locality: "Sector 42",
    city: "Gurugram",
    pincode: "122002",
    landmark: "Opposite Club House",
    customerNote: "Keep cash change for ₹500 ready please",
  };

  // -------------------------------------------------------------------------
  // 2. Guest COD Order Placement
  // -------------------------------------------------------------------------
  console.log("\n--- 2. GUEST CASH ON DELIVERY (COD) ORDER ---");
  const guestCodRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ dishId: dish1Id, quantity: 2 }],
      customer: customerPayload,
      paymentMethod: "COD",
    }),
  });
  assert(guestCodRes.status === 201, "POST /api/orders (Guest COD) returns HTTP 201 Created");
  const guestCodData = await guestCodRes.json();
  assert(guestCodData.success === true, "Guest COD order creation succeeded");
  assert(guestCodData.data.isGuest === true, "Order recorded as guest order");
  assert(typeof guestCodData.data.guestToken === "string", "Secure guest tracking token returned");

  const guestOrder = guestCodData.data.orders[0];
  assert(guestOrder.paymentMethod === "COD", "paymentMethod is 'COD'");
  assert(guestOrder.paymentStatus === "pending", "paymentStatus is 'pending' (NOT marked paid)");
  assert(guestOrder.orderStatus === "pending", "orderStatus is 'pending'");
  assert(guestOrder.totalAmount === dish1.price * 2, `Total amount: ₹${guestOrder.totalAmount}`);

  // -------------------------------------------------------------------------
  // 3. Registered Customer COD Order Placement
  // -------------------------------------------------------------------------
  console.log("\n--- 3. REGISTERED CUSTOMER COD ORDER ---");
  const customerLogin = await login("rahul.demo@shecook.com", "Customer123!");
  assert(customerLogin.status === 200, "Customer logged in successfully");

  const authCodRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerLogin.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: dish1Id, quantity: 1 }],
      customer: customerPayload,
      paymentMethod: "COD",
    }),
  });
  assert(authCodRes.status === 201, "POST /api/orders (Customer COD) returns HTTP 201 Created");
  const authCodData = await authCodRes.json();
  const authOrder = authCodData.data.orders[0];
  assert(authOrder.paymentMethod === "COD", "Registered order paymentMethod is 'COD'");
  assert(authOrder.paymentStatus === "pending", "Registered order paymentStatus is 'pending'");
  assert(authOrder.orderStatus === "pending", "Registered order orderStatus is 'pending'");

  // -------------------------------------------------------------------------
  // 4. Order Tracking API & Guest Security
  // -------------------------------------------------------------------------
  console.log("\n--- 4. ORDER TRACKING API & TOKEN SECURITY ---");

  // A. Guest order tracking WITH valid token
  const trackWithTokenRes = await fetch(
    `${BASE_URL}/api/orders/${guestOrder.orderNumber}?token=${guestCodData.data.guestToken}`
  );
  assert(trackWithTokenRes.status === 200, "GET /api/orders/[id]?token=... succeeds with valid token");
  const trackWithTokenData = await trackWithTokenRes.json();
  assert(trackWithTokenData.success === true, "Tracking returns success: true");
  assert(trackWithTokenData.data.orderNumber === guestOrder.orderNumber, "Tracking returns correct order");
  assert(trackWithTokenData.data.paymentMethod === "COD", "Tracking reflects paymentMethod: 'COD'");
  assert(trackWithTokenData.data.paymentStatus === "pending", "Tracking reflects paymentStatus: 'pending'");
  assert(trackWithTokenData.data.seller.displayName === dish1.seller.displayName, "Tracking displays kitchen name");

  // B. Guest order tracking WITHOUT token (Unauthorized / Forbidden)
  const trackWithoutTokenRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.orderNumber}`);
  assert(
    trackWithoutTokenRes.status === 403 || trackWithoutTokenRes.status === 401,
    "GET /api/orders/[id] without guest token is rejected (cannot enumerate orders)"
  );

  // C. Guest order tracking with WRONG token
  const trackWithWrongTokenRes = await fetch(
    `${BASE_URL}/api/orders/${guestOrder.orderNumber}?token=wrong_secret_token_123`
  );
  assert(trackWithWrongTokenRes.status === 403, "GET /api/orders/[id] with invalid token rejected with HTTP 403");

  // D. Authenticated customer tracking their own order
  const trackAuthRes = await fetch(`${BASE_URL}/api/orders/${authOrder.orderNumber}`, {
    headers: { Cookie: customerLogin.cookie },
  });
  assert(trackAuthRes.status === 200, "Authenticated customer can view their own order without a token");
  const trackAuthData = await trackAuthRes.json();
  assert(trackAuthData.data.orderNumber === authOrder.orderNumber, "Customer order returned correctly");

  // E. Tracking page frontend route
  const trackingPageRes = await fetch(
    `${BASE_URL}/orders/${guestOrder.orderNumber}?token=${guestCodData.data.guestToken}`
  );
  assert(trackingPageRes.status === 200, "GET /orders/[id] tracking page returns HTTP 200 OK");
  const trackingPageHtml = await trackingPageRes.text();
  assert(
    trackingPageHtml.includes("Cash on Delivery") || trackingPageHtml.includes("COD"),
    "Tracking page displays Cash on Delivery details"
  );

  // -------------------------------------------------------------------------
  // 5. Strict COD Payment Rules & Tamper Prevention
  // -------------------------------------------------------------------------
  console.log("\n--- 5. STRICT COD PAYMENT SECURITY & TAMPER PREVENTION ---");

  // Rule A: Customer CANNOT manually mark their order as paid
  const customerTamperRes = await fetch(`${BASE_URL}/api/orders/${authOrder.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerLogin.cookie,
    },
    body: JSON.stringify({ paymentStatus: "paid" }),
  });
  assert(customerTamperRes.status === 403, "Customer attempt to mark COD as paid is rejected with HTTP 403 Forbidden");

  // Rule B: Unauthenticated user CANNOT modify payment status
  const unauthTamperRes = await fetch(`${BASE_URL}/api/orders/${authOrder.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paymentStatus: "paid" }),
  });
  assert(unauthTamperRes.status === 401, "Unauthenticated payment update rejected with HTTP 401 Unauthorized");

  // Rule C: Seller A can record cash collection for their own kitchen order
  // Let's log in as the seller who owns dish1
  let sellerLoginEmail = "chef.sunita@shecook.com";
  let sellerLoginPass = "ChefSunita2026!";
  if (dish1.seller.displayName.includes("Anita")) {
    sellerLoginEmail = "chef.anita@shecook.com";
    sellerLoginPass = "ChefAnita2026!";
  } else if (dish1.seller.displayName.includes("Priya")) {
    sellerLoginEmail = "chef.priya@shecook.com";
    sellerLoginPass = "ChefPriya2026!";
  }

  const sellerLogin = await login(sellerLoginEmail, sellerLoginPass);
  assert(sellerLogin.status === 200, `Logged in as kitchen owner (${sellerLoginEmail})`);

  // Seller updates COD payment status to 'paid' upon collecting cash
  const sellerCollectRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerLogin.cookie,
    },
    body: JSON.stringify({ paymentStatus: "paid", orderStatus: "delivered" }),
  });
  assert(sellerCollectRes.status === 200, "Authorized seller can record COD cash collection (HTTP 200)");
  const sellerCollectData = await sellerCollectRes.json();
  assert(sellerCollectData.data.paymentStatus === "paid", "Order paymentStatus updated to 'paid' after collection");
  assert(sellerCollectData.data.orderStatus === "delivered", "Order status updated to 'delivered'");

  // Rule D: Seller B cannot modify Seller A's order
  const otherSellerEmail = sellerLoginEmail === "chef.sunita@shecook.com" ? "chef.priya@shecook.com" : "chef.sunita@shecook.com";
  const otherSellerPass = otherSellerEmail === "chef.priya@shecook.com" ? "ChefPriya2026!" : "ChefSunita2026!";
  const otherSellerLogin = await login(otherSellerEmail, otherSellerPass);
  assert(otherSellerLogin.status === 200, `Logged in as distinct kitchen (${otherSellerEmail})`);

  const crossSellerRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: otherSellerLogin.cookie,
    },
    body: JSON.stringify({ paymentStatus: "pending" }),
  });
  assert(crossSellerRes.status === 403, "Seller B cannot modify Seller A's order (HTTP 403 Forbidden)");

  // -------------------------------------------------------------------------
  // 6. Direct MongoDB Verification
  // -------------------------------------------------------------------------
  console.log("\n--- 6. DIRECT MONGODB PERSISTENCE VERIFICATION ---");
  const { connectDB } = await import("../src/lib/mongodb.ts");
  const { Order } = await import("../src/models/Order.ts");
  await connectDB();

  const verifyGuestOrder = await Order.findById(guestOrder.id).lean();
  assert(!!verifyGuestOrder, "Guest COD order persisted in MongoDB");
  assert(verifyGuestOrder.paymentMethod === "COD", "MongoDB paymentMethod is strictly 'COD'");
  assert(verifyGuestOrder.paymentStatus === "paid", "MongoDB paymentStatus reflects seller cash collection");
  assert(verifyGuestOrder.orderStatus === "delivered", "MongoDB orderStatus reflects seller update");

  const verifyAuthOrder = await Order.findById(authOrder.id).lean();
  assert(!!verifyAuthOrder, "Registered COD order persisted in MongoDB");
  assert(verifyAuthOrder.paymentMethod === "COD", "MongoDB paymentMethod is 'COD'");
  assert(verifyAuthOrder.paymentStatus === "pending", "MongoDB paymentStatus remains 'pending'");
  assert(verifyAuthOrder.orderStatus === "pending", "MongoDB orderStatus remains 'pending'");

  // -------------------------------------------------------------------------
  // Final Summary
  // -------------------------------------------------------------------------
  console.log("\n==========================================================");
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed`);
  console.log("==========================================================");

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed with error:", err);
  process.exit(1);
});

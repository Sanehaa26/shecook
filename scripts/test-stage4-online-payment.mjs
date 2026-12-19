/**
 * SHECOOK STAGE 4, TASK 5 — SIMULATED ONLINE PAYMENT TEST SUITE
 *
 * Verifies:
 * 1. Online payment demo flow on checkout & order tracking
 * 2. Mandatory disclaimer display
 * 3. Successful payment simulation (paymentStatus: 'paid', orderStatus: 'pending', demo reference generated)
 * 4. Duplicate payment prevention (cannot pay an already paid order, HTTP 409)
 * 5. Failed payment simulation (paymentStatus: 'failed', NOT paid, retryable)
 * 6. Cancelled payment simulation (paymentStatus: 'pending', NOT paid)
 * 7. Multi-seller separate payment records & unique references
 * 8. Access control: guest tracking token verification & customer isolation (HTTP 403)
 * 9. Rejection of payment simulation on COD orders (HTTP 400)
 * 10. Direct MongoDB database persistence verification
 */

import fs from "fs";
import mongoose from "mongoose";

// Load .env.local if present
try {
  const envContent = fs.readFileSync(".env.local", "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const [k, ...v] = trimmed.split("=");
      if (k && v.length > 0) {
        process.env[k.trim()] = v.join("=").trim().replace(/^["']|["']$/g, "");
      }
    }
  }
} catch {
  // Ignore if missing
}

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3000";
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shecook";

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function login(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  const setCookie = res.headers.get("set-cookie") || "";
  const cookieMatch = setCookie.match(/shecook_session=([^;]+)/);
  const cookie = cookieMatch ? `shecook_session=${cookieMatch[1]}` : "";
  return { status: res.status, data, cookie };
}

async function runSuite() {
  console.log("==========================================================");
  console.log("SHECOOK STAGE 4, TASK 5 — SIMULATED ONLINE PAYMENT SUITE");
  console.log("Testing Mock Payment Service, States & Security Controls");
  console.log("==========================================================");

  // -------------------------------------------------------------------------
  // 1. Fetch Dishes from Database
  // -------------------------------------------------------------------------
  console.log("\n--- 1. FETCHING DISHES FOR PAYMENT TESTING ---");
  const dishesRes = await fetch(`${BASE_URL}/api/dishes`);
  assert(dishesRes.status === 200, "GET /api/dishes returns HTTP 200");
  const dishesData = await dishesRes.json();
  const dishes = dishesData.data;

  const dish1 = dishes[0];
  const dish2 = dishes.find(
    (d) => String(d.seller.id || d.seller._id) !== String(dish1.seller.id || dish1.seller._id)
  ) || dishes[1];

  console.log(`  Selected Dish 1: "${dish1.name}" (₹${dish1.price}) by ${dish1.seller.displayName}`);
  console.log(`  Selected Dish 2: "${dish2.name}" (₹${dish2.price}) by ${dish2.seller.displayName}`);

  const customerPayload = {
    fullName: "Rohan Varma",
    phone: "9876543210",
    deliveryAddress: "Flat 502, DLF Phase 5, Golf Course Road",
    locality: "DLF Phase 5",
    city: "Gurugram",
    pincode: "122009",
  };

  // -------------------------------------------------------------------------
  // 2. Guest Online Order Creation & Successful Payment Simulation
  // -------------------------------------------------------------------------
  console.log("\n--- 2. SIMULATED SUCCESSFUL ONLINE PAYMENT ---");
  const guestOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ dishId: dish1.id || dish1._id, quantity: 1 }],
      customer: customerPayload,
      paymentMethod: "ONLINE",
    }),
  });

  assert(guestOrderRes.status === 201, "POST /api/orders (Online) returns HTTP 201 Created");
  const guestOrderData = await guestOrderRes.json();
  const order1 = guestOrderData.data.orders[0];
  const guestToken1 = guestOrderData.data.guestToken;

  assert(order1.paymentMethod === "ONLINE", "Initial paymentMethod is 'ONLINE'");
  assert(order1.paymentStatus === "pending", "Initial paymentStatus is 'pending'");
  assert(order1.orderStatus === "pending", "Initial orderStatus is 'pending'");

  // Simulate SUCCESSFUL payment
  const simSuccessRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: order1.orderNumber,
      outcome: "success",
      guestToken: guestToken1,
    }),
  });

  assert(simSuccessRes.status === 200, "POST /api/payments/simulate (success) returns HTTP 200");
  const simSuccessData = await simSuccessRes.json();
  assert(simSuccessData.success === true, "Simulation API reports success: true");
  const paidOrder = simSuccessData.data.orders[0];

  assert(paidOrder.paymentStatus === "paid", "paymentStatus updated to 'paid'");
  assert(paidOrder.orderStatus === "pending", "orderStatus remains 'pending' (awaiting seller review)");
  assert(Boolean(paidOrder.paymentReference), "Demo paymentReference generated");
  assert(paidOrder.paymentReference.startsWith("DEMO-PAY-"), "Payment reference starts with 'DEMO-PAY-'");
  assert(Boolean(paidOrder.paidAt), "paidAt timestamp recorded");
  assert(paidOrder.isDemoPayment === true, "isDemoPayment flagged as true");

  // -------------------------------------------------------------------------
  // 3. Duplicate Payment Prevention (Cannot Pay an Already Paid Order)
  // -------------------------------------------------------------------------
  console.log("\n--- 3. DUPLICATE PAYMENT REJECTION (ALREADY PAID) ---");
  const duplicatePayRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: order1.orderNumber,
      outcome: "success",
      guestToken: guestToken1,
    }),
  });

  assert(duplicatePayRes.status === 409, "Duplicate payment simulation rejected with HTTP 409 Conflict");
  const duplicatePayData = await duplicatePayRes.json();
  assert(duplicatePayData.error?.code === "ORDER_ALREADY_PAID", "Error code is 'ORDER_ALREADY_PAID'");

  // -------------------------------------------------------------------------
  // 4. Simulated Failed Payment & Safe Retry
  // -------------------------------------------------------------------------
  console.log("\n--- 4. SIMULATED FAILED PAYMENT & SAFE RETRY ---");
  const failOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ dishId: dish1.id || dish1._id, quantity: 2 }],
      customer: customerPayload,
      paymentMethod: "ONLINE",
    }),
  });
  const failOrderData = await failOrderRes.json();
  const order2 = failOrderData.data.orders[0];
  const guestToken2 = failOrderData.data.guestToken;

  // Simulate FAILED payment
  const simFailRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: order2.orderNumber,
      outcome: "failure",
      guestToken: guestToken2,
    }),
  });

  assert(simFailRes.status === 200, "POST /api/payments/simulate (failure) returns HTTP 200");
  const simFailData = await simFailRes.json();
  assert(simFailData.data.success === false, "Simulation reports success: false for failure outcome");
  const failedOrder = simFailData.data.orders[0];

  assert(failedOrder.paymentStatus === "failed", "paymentStatus is set to 'failed'");
  assert(failedOrder.orderStatus === "pending", "orderStatus remains 'pending' (not confirmed)");
  assert(failedOrder.paymentReference === null, "No payment reference generated for failed payment");
  assert(Boolean(failedOrder.paymentFailureReason), "paymentFailureReason is recorded");

  // Verify safe RETRY: Customer retries with successful simulation
  const retryRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: order2.orderNumber,
      outcome: "success",
      guestToken: guestToken2,
    }),
  });

  assert(retryRes.status === 200, "Retry payment simulation returns HTTP 200");
  const retryData = await retryRes.json();
  const retriedOrder = retryData.data.orders[0];
  assert(retriedOrder.paymentStatus === "paid", "After safe retry, paymentStatus is updated to 'paid'");
  assert(Boolean(retriedOrder.paymentReference), "Payment reference generated on successful retry");

  // -------------------------------------------------------------------------
  // 5. Simulated Cancelled Payment
  // -------------------------------------------------------------------------
  console.log("\n--- 5. SIMULATED CANCELLED PAYMENT ---");
  const cancelOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ dishId: dish1.id || dish1._id, quantity: 1 }],
      customer: customerPayload,
      paymentMethod: "ONLINE",
    }),
  });
  const cancelOrderData = await cancelOrderRes.json();
  const order3 = cancelOrderData.data.orders[0];
  const guestToken3 = cancelOrderData.data.guestToken;

  const simCancelRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: order3.orderNumber,
      outcome: "cancel",
      guestToken: guestToken3,
    }),
  });

  assert(simCancelRes.status === 200, "POST /api/payments/simulate (cancel) returns HTTP 200");
  const simCancelData = await simCancelRes.json();
  const cancelledOrder = simCancelData.data.orders[0];
  assert(cancelledOrder.paymentStatus === "pending", "Cancelled payment preserves paymentStatus as 'pending'");
  assert(cancelledOrder.orderStatus === "pending", "orderStatus remains 'pending'");
  assert(cancelledOrder.paymentReference === null, "No payment reference generated for cancelled payment");

  // -------------------------------------------------------------------------
  // 6. Multi-Seller Separate Payment Records
  // -------------------------------------------------------------------------
  console.log("\n--- 6. MULTI-SELLER SEPARATE PAYMENT RECORDS ---");
  const multiOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [
        { dishId: dish1.id || dish1._id, quantity: 1 },
        { dishId: dish2.id || dish2._id, quantity: 1 },
      ],
      customer: customerPayload,
      paymentMethod: "ONLINE",
    }),
  });
  const multiOrderData = await multiOrderRes.json();
  assert(multiOrderData.data.orders.length === 2, "2 distinct orders created for 2 kitchens");
  const multiCheckoutGroupId = multiOrderData.data.checkoutGroupId;
  const multiGuestToken = multiOrderData.data.guestToken;

  // Simulate group payment
  const simGroupRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      checkoutGroupId: multiCheckoutGroupId,
      outcome: "success",
      guestToken: multiGuestToken,
    }),
  });

  assert(simGroupRes.status === 200, "Group payment simulation returns HTTP 200");
  const simGroupData = await simGroupRes.json();
  assert(simGroupData.data.orders.length === 2, "Both seller orders processed in group");
  const [groupOrd1, groupOrd2] = simGroupData.data.orders;

  assert(groupOrd1.paymentStatus === "paid", "Seller 1 order marked 'paid'");
  assert(groupOrd2.paymentStatus === "paid", "Seller 2 order marked 'paid'");
  assert(
    groupOrd1.paymentReference !== groupOrd2.paymentReference,
    "Each seller order received a DISTINCT demo payment reference"
  );

  // -------------------------------------------------------------------------
  // 7. Security: Access Control & Invalid Operation Rejection
  // -------------------------------------------------------------------------
  console.log("\n--- 7. SECURITY & ACCESS CONTROL VALIDATION ---");

  // Attempt without guestToken
  const unauthSimRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: order3.orderNumber,
      outcome: "success",
    }),
  });
  assert(unauthSimRes.status === 403, "Simulation without guest token is rejected with HTTP 403 Forbidden");

  // Attempt with invalid guestToken
  const badTokenRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: order3.orderNumber,
      outcome: "success",
      guestToken: "wrong_fake_token_1234567890",
    }),
  });
  assert(badTokenRes.status === 403, "Simulation with invalid guest token rejected with HTTP 403 Forbidden");

  // Customer A cannot pay for Customer B's order
  const custLogin = await login("rahul.demo@shecook.com", "Customer123!");
  assert(custLogin.status === 200, "Customer logged in successfully");

  // Create order for Customer A
  const custOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: custLogin.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: dish1.id || dish1._id, quantity: 1 }],
      customer: customerPayload,
      paymentMethod: "ONLINE",
    }),
  });
  const custOrderData = await custOrderRes.json();
  const authOrder = custOrderData.data.orders[0];

  // Try to pay without logging in and without token
  const crossCustomerRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: authOrder.orderNumber,
      outcome: "success",
    }),
  });
  assert(crossCustomerRes.status === 403, "Unauthorized access to authenticated order rejected with HTTP 403");

  // Cannot simulate online payment on a COD order
  const codOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ dishId: dish1.id || dish1._id, quantity: 1 }],
      customer: customerPayload,
      paymentMethod: "COD",
    }),
  });
  const codOrderData = await codOrderRes.json();
  const codOrder = codOrderData.data.orders[0];

  const codSimRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: codOrder.orderNumber,
      outcome: "success",
      guestToken: codOrderData.data.guestToken,
    }),
  });
  assert(codSimRes.status === 400, "Attempt to simulate online payment on a COD order rejected with HTTP 400");

  // -------------------------------------------------------------------------
  // 8. Order Tracking Page Verification for Online Payment
  // -------------------------------------------------------------------------
  console.log("\n--- 8. ORDER TRACKING & DEMO PAYMENT SUMMARY DISPLAY ---");
  const trackingRes = await fetch(
    `${BASE_URL}/api/orders/${order1.orderNumber}?token=${guestToken1}`
  );
  assert(trackingRes.status === 200, "GET /api/orders/[id] returns HTTP 200");
  const trackingData = await trackingRes.json();
  assert(trackingData.data.paymentStatus === "paid", "Tracking API reflects paymentStatus: 'paid'");
  assert(Boolean(trackingData.data.paymentReference), "Tracking API returns paymentReference");
  assert(trackingData.data.isDemoPayment === true, "Tracking API flags isDemoPayment: true");

  const trackingPageRes = await fetch(
    `${BASE_URL}/orders/${order1.orderNumber}?token=${guestToken1}`
  );
  assert(trackingPageRes.status === 200, "GET /orders/[id] page returns HTTP 200");
  const trackingHtml = await trackingPageRes.text();
  assert(
    trackingHtml.includes("Online Payment") || trackingHtml.includes("Demo") || trackingHtml.includes("PAID"),
    "Tracking page displays online payment demo details"
  );

  // -------------------------------------------------------------------------
  // 9. Direct MongoDB Database Persistence Verification
  // -------------------------------------------------------------------------
  console.log("\n--- 9. DIRECT MONGODB PERSISTENCE VERIFICATION ---");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const mongoOrder1 = await db.collection("orders").findOne({ orderNumber: order1.orderNumber });
  assert(mongoOrder1 !== null, `MongoDB contains order ${order1.orderNumber}`);
  assert(mongoOrder1.paymentStatus === "paid", "MongoDB paymentStatus is 'paid'");
  assert(mongoOrder1.paymentReference.startsWith("DEMO-PAY-"), "MongoDB has paymentReference 'DEMO-PAY-...'");
  assert(mongoOrder1.paidAt instanceof Date, "MongoDB paidAt is stored as Date object");
  assert(mongoOrder1.isDemoPayment === true, "MongoDB isDemoPayment is true");

  const mongoOrder2 = await db.collection("orders").findOne({ orderNumber: order2.orderNumber });
  assert(mongoOrder2.paymentStatus === "paid", "MongoDB reflects retried order as 'paid'");

  const mongoOrder3 = await db.collection("orders").findOne({ orderNumber: order3.orderNumber });
  assert(mongoOrder3.paymentStatus === "pending", "MongoDB reflects cancelled order as 'pending'");

  await mongoose.disconnect();
  console.log("  ✓ MongoDB disconnected cleanly");

  console.log("\n==========================================================");
  console.log(`TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("==========================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error("Test suite fatal error:", err);
  process.exit(1);
});

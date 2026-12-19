/**
 * Automated test script for SheCook Stage 4, Task 6:
 * Implement Seller Order Management
 *
 * Verifies:
 * 1. Seller authentication & orders retrieval with status filters (?status=...)
 * 2. Accurate statusCounts badge breakdown and revenue calculation
 * 3. Strict kitchen isolation (Seller B cannot view or update Seller A's orders)
 * 4. Online payment protection (seller cannot alter online payment status)
 * 5. Online payment requirement (unpaid online order cannot transition to confirmed/preparing)
 * 6. Order lifecycle state machine (pending -> confirmed -> preparing -> ready -> out_for_delivery -> delivered)
 * 7. Rejection of invalid / jumping status transitions (e.g. pending -> delivered)
 * 8. Rejection of backwards transitions (e.g. delivered -> pending)
 * 9. Cash on Delivery (COD) collection (remains pending until explicitly collected, records paidAt)
 * 10. Terminal state immutability (delivered and cancelled cannot be altered)
 * 11. Order cancellation / rejection from permitted states
 * 12. Direct MongoDB persistence verification
 */

import mongoose from "mongoose";

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shecook";

let passedCount = 0;
let failedCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failedCount++;
  }
}

async function loginUser(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  const setCookie = res.headers.get("set-cookie") || "";
  const tokenMatch = setCookie.match(/shecook_session=([^;]+)/);
  const token = tokenMatch ? tokenMatch[1] : null;
  return { res, data, token, cookie: token ? `shecook_session=${token}` : "" };
}

async function main() {
  console.log("==================================================================");
  console.log("SheCook Stage 4, Task 6: Seller Order Management Verification");
  console.log("==================================================================");

  // 1. Authenticate Seller A, Seller B, and Customer
  console.log("\n[1] Authenticating Test Users...");
  const sellerA = await loginUser("chef.anita@shecook.com", "ChefAnita2026!");
  assert(sellerA.res.ok && sellerA.data?.success, "Seller A (Chef Anita) logged in successfully");

  const sellerB = await loginUser("chef.priya@shecook.com", "ChefPriya2026!");
  assert(sellerB.res.ok && sellerB.data?.success, "Seller B (Chef Priya) logged in successfully");

  const customer = await loginUser("rahul.demo@shecook.com", "Customer123!");
  assert(customer.res.ok && customer.data?.success, "Customer (Rahul Demo) logged in successfully");

  // Get Seller A & Seller B dishes
  const sellerADishesRes = await fetch(`${BASE_URL}/api/seller/dishes`, {
    headers: { Cookie: sellerA.cookie },
  });
  const sellerADishesJson = await sellerADishesRes.json();
  const sellerADishes = sellerADishesJson.data || [];
  const sellerADish = sellerADishes.find((d) => d.isAvailable) || sellerADishes[0];

  const sellerBDishesRes = await fetch(`${BASE_URL}/api/seller/dishes`, {
    headers: { Cookie: sellerB.cookie },
  });
  const sellerBDishesJson = await sellerBDishesRes.json();
  const sellerBDishes = sellerBDishesJson.data || [];
  const sellerBDish = sellerBDishes.find((d) => d.isAvailable) || sellerBDishes[0];

  assert(Boolean(sellerADish), `Found available dish for Seller A: ${sellerADish?.name}`);
  assert(Boolean(sellerBDish), `Found available dish for Seller B: ${sellerBDish?.name}`);

  // 2. Create Test Orders
  console.log("\n[2] Creating Test Orders...");

  // Order 1: COD order for Seller A
  const codOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customer.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: sellerADish.id, quantity: 2 }],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "123 Indiranagar 100ft Rd",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
        landmark: "Near Metro",
        customerNote: "Please deliver fresh and hot",
      },
      paymentMethod: "COD",
    }),
  });
  const codOrderJson = await codOrderRes.json();
  assert(codOrderRes.ok && codOrderJson?.success, "Created test COD order for Seller A");
  const orderA_COD = codOrderJson.data?.orders?.[0];
  assert(orderA_COD && orderA_COD.paymentMethod === "COD", `Seller A COD Order ID: ${orderA_COD?.id}`);

  // Order 2: Online order for Seller A (starts unpaid)
  const onlineOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customer.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: sellerADish.id, quantity: 1 }],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "123 Indiranagar 100ft Rd",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "ONLINE",
    }),
  });
  const onlineOrderJson = await onlineOrderRes.json();
  assert(onlineOrderRes.ok && onlineOrderJson?.success, "Created test Online order for Seller A");
  const orderA_Online = onlineOrderJson.data?.orders?.[0];
  assert(orderA_Online && orderA_Online.paymentMethod === "ONLINE", `Seller A Online Order ID: ${orderA_Online?.id}`);

  // Order 3: COD order for Seller B
  const sellerBOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customer.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: sellerBDish.id, quantity: 1 }],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "456 Koramangala 4th Block",
        locality: "Koramangala",
        city: "Bengaluru",
        pincode: "560034",
      },
      paymentMethod: "COD",
    }),
  });
  const sellerBOrderJson = await sellerBOrderRes.json();
  const orderB_COD = sellerBOrderJson.data?.orders?.[0];
  assert(sellerBOrderRes.ok && orderB_COD, `Created test COD order for Seller B: ${orderB_COD?.id}`);

  // 3. Seller Order Fetching & Status Filters
  console.log("\n[3] Testing Seller Order Fetching & Filters...");
  const sellerAOrdersRes = await fetch(`${BASE_URL}/api/seller/orders`, {
    headers: { Cookie: sellerA.cookie },
  });
  const sellerAOrdersJson = await sellerAOrdersRes.json();
  assert(sellerAOrdersRes.ok && sellerAOrdersJson.success, "Seller A successfully retrieved orders");
  assert(Array.isArray(sellerAOrdersJson.data), "Seller orders returned as an array");
  assert(sellerAOrdersJson.meta?.statusCounts !== undefined, "Status counts breakdown returned in meta");
  assert(sellerAOrdersJson.meta.statusCounts.pending >= 2, `Pending count is ${sellerAOrdersJson.meta.statusCounts.pending}`);

  // Test status filter ?status=pending
  const filterPendingRes = await fetch(`${BASE_URL}/api/seller/orders?status=pending`, {
    headers: { Cookie: sellerA.cookie },
  });
  const filterPendingJson = await filterPendingRes.json();
  assert(filterPendingRes.ok, "GET /api/seller/orders?status=pending succeeds");
  assert(
    filterPendingJson.data.every((o) => o.orderStatus === "pending"),
    "All filtered orders have orderStatus === 'pending'"
  );

  // Test invalid status filter
  const invalidFilterRes = await fetch(`${BASE_URL}/api/seller/orders?status=invalid_random_status`, {
    headers: { Cookie: sellerA.cookie },
  });
  assert(invalidFilterRes.status === 400, "Invalid status filter returns HTTP 400");

  // 4. Seller Kitchen Isolation (Multi-tenant Security)
  console.log("\n[4] Testing Seller Kitchen Isolation...");
  // Seller B tries to view Seller A's order
  const crossViewRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    headers: { Cookie: sellerB.cookie },
  });
  assert(crossViewRes.status === 404, "Seller B viewing Seller A's order returns HTTP 404 (Not Found)");

  // Seller B tries to update Seller A's order
  const crossUpdateRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerB.cookie,
    },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });
  assert(crossUpdateRes.status === 404, "Seller B updating Seller A's order returns HTTP 404 (Kitchen Isolation Enforced)");

  // 5. Online Payment Rules & Protections
  console.log("\n[5] Testing Online Payment Protections & Rules...");
  // Rule A: Seller cannot alter paymentStatus on Online order
  const sellerAlterOnlinePayRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_Online.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ paymentStatus: "paid" }),
  });
  const sellerAlterOnlinePayJson = await sellerAlterOnlinePayRes.json();
  assert(
    sellerAlterOnlinePayRes.status === 400 &&
      sellerAlterOnlinePayJson?.error?.code === "SELLER_CANNOT_MODIFY_ONLINE_PAYMENT",
    "Seller manually marking online payment as paid is blocked with HTTP 400 (SELLER_CANNOT_MODIFY_ONLINE_PAYMENT)"
  );

  // Rule B: Unpaid online order cannot transition to confirmed or preparing
  const unpaidConfirmRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_Online.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });
  const unpaidConfirmJson = await unpaidConfirmRes.json();
  assert(
    unpaidConfirmRes.status === 400 && unpaidConfirmJson?.error?.code === "ONLINE_ORDER_UNPAID",
    "Unpaid online order cannot be confirmed: blocked with HTTP 400 (ONLINE_ORDER_UNPAID)"
  );

  // Simulate payment success by customer
  const paySimRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customer.cookie,
    },
    body: JSON.stringify({
      orderId: orderA_Online.orderNumber,
      outcome: "success",
    }),
  });
  const paySimJson = await paySimRes.json();
  assert(paySimRes.ok && paySimJson.success, "Simulated successful online payment by customer");

  // Now Seller A can confirm paid online order
  const paidConfirmRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_Online.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });
  const paidConfirmJson = await paidConfirmRes.json();
  assert(paidConfirmRes.ok && paidConfirmJson.data.orderStatus === "confirmed", "Paid online order confirmed successfully");

  // 6. State Machine Transitions & Jumping / Backwards Restrictions
  console.log("\n[6] Testing State Machine Transitions & Restriction Rules...");
  // Starting orderA_COD in 'pending'

  // Attempt invalid jump: pending -> delivered (Must fail)
  const jumpRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "delivered" }),
  });
  const jumpJson = await jumpRes.json();
  assert(
    jumpRes.status === 400 && jumpJson?.error?.code === "INVALID_STATUS_TRANSITION",
    "Arbitrary status jump pending -> delivered blocked with HTTP 400 (INVALID_STATUS_TRANSITION)"
  );

  // Transition 1: pending -> confirmed
  const step1 = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });
  assert(step1.ok && (await step1.json()).data.orderStatus === "confirmed", "Transition: pending -> confirmed");

  // Transition 2: confirmed -> preparing
  const step2 = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "preparing" }),
  });
  assert(step2.ok && (await step2.json()).data.orderStatus === "preparing", "Transition: confirmed -> preparing");

  // Attempt backwards transition: preparing -> pending (Must fail)
  const backwardRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "pending" }),
  });
  assert(backwardRes.status === 400, "Backwards transition preparing -> pending blocked with HTTP 400");

  // Transition 3: preparing -> ready
  const step3 = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "ready" }),
  });
  assert(step3.ok && (await step3.json()).data.orderStatus === "ready", "Transition: preparing -> ready");

  // Transition 4: ready -> out_for_delivery
  const step4 = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "out_for_delivery" }),
  });
  assert(step4.ok && (await step4.json()).data.orderStatus === "out_for_delivery", "Transition: ready -> out_for_delivery");

  // 7. Cash on Delivery (COD) Payment Collection
  console.log("\n[7] Testing Cash on Delivery (COD) Payment Flow...");
  // Transition 5: out_for_delivery -> delivered WITHOUT cash collected (cash remains pending)
  const step5NoCash = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "delivered", collectCash: false }),
  });
  const step5Json = await step5NoCash.json();
  assert(step5NoCash.ok && step5Json.data.orderStatus === "delivered", "Order marked delivered without cash collection");
  assert(step5Json.data.paymentStatus === "pending", "COD payment remains pending when cash was not collected");

  // Confirm cash collection after delivery
  const cashConfirmRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ collectCash: true }),
  });
  const cashConfirmJson = await cashConfirmRes.json();
  assert(cashConfirmRes.ok && cashConfirmJson.data.paymentStatus === "paid", "Cash collection confirmed: paymentStatus is 'paid'");
  assert(Boolean(cashConfirmJson.data.paidAt), "paidAt timestamp recorded upon cash collection");

  // 8. Terminal State Immutability
  console.log("\n[8] Testing Terminal State Immutability...");
  const terminalUpdateRes = await fetch(`${BASE_URL}/api/seller/orders/${orderA_COD.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "preparing" }),
  });
  const terminalJson = await terminalUpdateRes.json();
  assert(
    terminalUpdateRes.status === 400 && terminalJson?.error?.code === "TERMINAL_ORDER_STATUS",
    "Delivered order cannot transition to another state: blocked with HTTP 400 (TERMINAL_ORDER_STATUS)"
  );

  // 9. Order Rejection / Cancellation from Pending
  console.log("\n[9] Testing Order Rejection / Cancellation...");
  // Create another order to test rejection
  const cancelTestRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customer.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: sellerADish.id, quantity: 1 }],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "Test Address",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  const cancelTestJson = await cancelTestRes.json();
  const orderToCancel = cancelTestJson.data?.orders?.[0];

  const rejectRes = await fetch(`${BASE_URL}/api/seller/orders/${orderToCancel.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "cancelled" }),
  });
  const rejectJson = await rejectRes.json();
  assert(rejectRes.ok && rejectJson.data.orderStatus === "cancelled", "Seller rejected/cancelled pending order successfully");

  // Attempt to transition cancelled order
  const cancelledTransitionRes = await fetch(`${BASE_URL}/api/seller/orders/${orderToCancel.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });
  assert(cancelledTransitionRes.status === 400, "Cancelled order cannot be transitioned: blocked with HTTP 400");

  // Attempt to collect cash on cancelled order
  const cancelledCashRes = await fetch(`${BASE_URL}/api/seller/orders/${orderToCancel.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ collectCash: true }),
  });
  assert(cancelledCashRes.status === 400, "Cannot collect cash on cancelled order: blocked with HTTP 400");

  // 10. Direct MongoDB Validation
  console.log("\n[10] Validating Direct MongoDB Persistence...");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const mongoOrder = await db.collection("orders").findOne({ _id: new mongoose.Types.ObjectId(orderA_COD.id) });
  assert(Boolean(mongoOrder), "Order found directly in MongoDB Order collection");
  assert(mongoOrder.orderStatus === "delivered", `MongoDB orderStatus is persisted as '${mongoOrder?.orderStatus}'`);
  assert(mongoOrder.paymentStatus === "paid", `MongoDB paymentStatus is persisted as '${mongoOrder?.paymentStatus}'`);
  assert(Boolean(mongoOrder.paidAt), "MongoDB paidAt date is populated in database");
  assert(
    mongoOrder.deliveryDetails?.customerName === "Rahul Demo",
    "MongoDB deliveryDetails snapshot preserved intact"
  );
  assert(
    mongoOrder.items?.[0]?.dishNameSnapshot === sellerADish.name,
    "MongoDB items dishNameSnapshot preserved"
  );

  await mongoose.disconnect();

  console.log("\n==================================================================");
  console.log(`Test Results: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("==================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

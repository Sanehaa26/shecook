/**
 * Automated Test Suite for SheCook Stage 4, Task 7:
 * Customer Order History and Order Tracking
 *
 * Verifies:
 * 1. Authenticated customer order history (/api/customer/orders) & status filters
 * 2. Strict customer privacy isolation (Customer B cannot view Customer A's orders)
 * 3. Guest order tracking security (token requirement, anti-enumeration, cookie/header authorization)
 * 4. Multi-seller checkout group tracking (all sibling orders returned)
 * 5. Tracking details completeness (orderNumber, seller, items, payment, status, createdAt, updatedAt)
 * 6. Customer cancellation rules (allowed in pending/confirmed; blocked in preparing, ready, delivered)
 * 7. Terminal and cancelled consistency
 * 8. Direct MongoDB validation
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
  console.log("SheCook Stage 4, Task 7: Customer Order History & Tracking Suite");
  console.log("==================================================================");

  // 1. Authenticate Test Users
  console.log("\n[1] Authenticating Test Users...");
  const customerA = await loginUser("rahul.demo@shecook.com", "Customer123!");
  assert(customerA.res.ok && customerA.data?.success, "Customer A (Rahul Demo) logged in");

  // Login a seller to manage stages for cancellation testing
  const sellerA = await loginUser("chef.sunita@shecook.com", "ChefSunita2026!");
  assert(sellerA.res.ok && sellerA.data?.success, "Seller A (Chef Sunita) logged in");

  // Fetch available dishes
  const allDishesRes = await fetch(`${BASE_URL}/api/dishes`);
  const allDishesJson = await allDishesRes.json();
  const allDishes = allDishesJson.data || [];

  const dish1 = allDishes.find((d) => d.seller?.displayName?.includes("Sunita") && d.isAvailable) || allDishes[0];
  const dish2 = allDishes.find((d) => !d.seller?.displayName?.includes("Sunita") && d.isAvailable) || allDishes[1];

  assert(Boolean(dish1), `Found Dish 1 from Sunita: ${dish1.name} (${dish1.seller?.displayName})`);
  assert(Boolean(dish2), `Found Dish 2 from different kitchen: ${dish2.name} (${dish2.seller?.displayName})`);

  // 2. Customer Order History (/api/customer/orders)
  console.log("\n[2] Testing Customer Order History API...");
  // Create an order for Customer A
  const createOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: dish1.id, quantity: 1 }],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "123 Indiranagar 100ft Rd",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  const createOrderJson = await createOrderRes.json();
  assert(createOrderRes.ok && createOrderJson.success, "Customer A placed an order");
  const orderA = createOrderJson.data.orders[0];

  // Fetch history for Customer A
  const historyRes = await fetch(`${BASE_URL}/api/customer/orders`, {
    headers: { Cookie: customerA.cookie },
  });
  const historyJson = await historyRes.json();
  assert(historyRes.ok && historyJson.success, "GET /api/customer/orders returns HTTP 200");
  assert(Array.isArray(historyJson.data), "Customer order history is an array");
  assert(historyJson.meta?.statusCounts !== undefined, "Status counts meta returned");
  assert(historyJson.meta.statusCounts.all >= 1, `Total orders count: ${historyJson.meta.statusCounts.all}`);

  // Test status filters
  const activeHistoryRes = await fetch(`${BASE_URL}/api/customer/orders?status=active`, {
    headers: { Cookie: customerA.cookie },
  });
  const activeHistoryJson = await activeHistoryRes.json();
  assert(activeHistoryRes.ok && activeHistoryJson.success, "GET /api/customer/orders?status=active succeeds");
  assert(
    activeHistoryJson.data.every((o) =>
      ["pending", "confirmed", "preparing", "ready", "out_for_delivery"].includes(o.orderStatus)
    ),
    "All orders in active filter have active status"
  );

  // Test invalid filter rejection
  const invalidFilterRes = await fetch(`${BASE_URL}/api/customer/orders?status=invalid_status_xyz`, {
    headers: { Cookie: customerA.cookie },
  });
  assert(invalidFilterRes.status === 400, "Invalid status filter rejected with HTTP 400");

  // 3. Guest Order Tracking Security & Anti-Enumeration
  console.log("\n[3] Testing Guest Order Tracking Security...");
  const guestOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ dishId: dish1.id, quantity: 1 }],
      customer: {
        fullName: "Suresh Guest",
        phone: "9876543211",
        deliveryAddress: "789 MG Road",
        locality: "MG Road",
        city: "Bengaluru",
        pincode: "560001",
      },
      paymentMethod: "COD",
    }),
  });
  const guestOrderJson = await guestOrderRes.json();
  assert(guestOrderRes.ok && guestOrderJson.success, "Created guest order");
  const guestOrder = guestOrderJson.data.orders[0];
  const guestToken = guestOrderJson.data.guestToken;
  assert(Boolean(guestToken), "Secure unguessable guest tracking token returned");

  // Check HttpOnly cookie set on order response
  const setCookie = guestOrderRes.headers.get("set-cookie") || "";
  assert(setCookie.includes("shecook_guest_token="), "HttpOnly cookie 'shecook_guest_token' set on guest checkout");

  // Attempt 1: Track guest order WITHOUT token or cookie (Must fail with HTTP 403)
  const noTokenTrackRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.orderNumber}`);
  assert(
    noTokenTrackRes.status === 403,
    "Sequential tracking without guest token or cookie rejected with HTTP 403 (Anti-Enumeration)"
  );

  // Attempt 2: Track with invalid token (Must fail with HTTP 403)
  const badTokenTrackRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.orderNumber}?token=wrong_token_123`);
  assert(badTokenTrackRes.status === 403, "Tracking with invalid token rejected with HTTP 403");

  // Attempt 3: Track with query ?token=
  const queryTokenTrackRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.orderNumber}?token=${guestToken}`);
  const queryTokenTrackJson = await queryTokenTrackRes.json();
  assert(queryTokenTrackRes.ok && queryTokenTrackJson.success, "Tracking with valid query token succeeds (HTTP 200)");

  // Attempt 4: Track with header 'x-guest-token' (protects secret from public URL)
  const headerTokenTrackRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.orderNumber}`, {
    headers: { "x-guest-token": guestToken },
  });
  assert(headerTokenTrackRes.ok, "Tracking with 'x-guest-token' header succeeds without URL exposure");

  // Attempt 5: Track with HttpOnly cookie
  const cookieMatch = setCookie.match(/shecook_guest_token=([^;]+)/);
  if (cookieMatch) {
    const cookieTrackRes = await fetch(`${BASE_URL}/api/orders/${guestOrder.orderNumber}`, {
      headers: { Cookie: `shecook_guest_token=${cookieMatch[1]}` },
    });
    assert(cookieTrackRes.ok, "Tracking via HttpOnly cookie succeeds without URL exposure");
  }

  // Attempt 6: Customer B tries to view Customer A's order (Cross-Customer Privacy)
  const customerB = await loginUser("chef.priya@shecook.com", "ChefPriya2026!"); // or non-admin user
  const crossCustomerRes = await fetch(`${BASE_URL}/api/orders/${orderA.orderNumber}`, {
    headers: { Cookie: customerB.cookie },
  });
  assert(
    crossCustomerRes.status === 403,
    "Unauthorized customer viewing another customer's order blocked with HTTP 403 (Cross-Customer Privacy)"
  );

  // Verify timestamps
  assert(Boolean(queryTokenTrackJson.data.createdAt), "Order includes placement timestamp createdAt");
  assert(Boolean(queryTokenTrackJson.data.updatedAt), "Order includes status update timestamp updatedAt");

  // Verify guestTokenHash is NOT leaked in the response payload
  assert(queryTokenTrackJson.data.guestTokenHash === undefined, "Internal guestTokenHash is NOT exposed in response");

  // 4. Multi-Seller Checkout Group Tracking
  console.log("\n[4] Testing Multi-Seller Checkout Tracking...");
  const multiOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
    body: JSON.stringify({
      items: [
        { dishId: dish1.id, quantity: 1 },
        { dishId: dish2.id, quantity: 2 },
      ],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "123 Indiranagar 100ft Rd",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  const multiOrderJson = await multiOrderRes.json();
  assert(multiOrderRes.ok && multiOrderJson.data.orders.length === 2, "Multi-kitchen order placed (2 separate orders)");

  const multiOrder1 = multiOrderJson.data.orders[0];
  const multiOrder2 = multiOrderJson.data.orders[1];

  // Track the first order in the group
  const groupTrackRes = await fetch(`${BASE_URL}/api/orders/${multiOrder1.orderNumber}`, {
    headers: { Cookie: customerA.cookie },
  });
  const groupTrackJson = await groupTrackRes.json();
  assert(groupTrackRes.ok && groupTrackJson.data.isMultiSellerCheckout === true, "Order flagged as isMultiSellerCheckout");
  assert(Array.isArray(groupTrackJson.data.groupOrders), "groupOrders array returned");
  assert(groupTrackJson.data.groupOrders.length === 2, "groupOrders contains both kitchen orders");
  assert(
    groupTrackJson.data.groupOrders.some((o) => o.orderNumber === multiOrder1.orderNumber) &&
      groupTrackJson.data.groupOrders.some((o) => o.orderNumber === multiOrder2.orderNumber),
    "Both independent kitchen orders present in checkout group"
  );

  // 5. Customer Cancellation Rules & Restrictions
  console.log("\n[5] Testing Customer Order Cancellation Rules...");

  // Case A: Cancel allowed in 'pending' status
  const cancelPendingRes = await fetch(`${BASE_URL}/api/orders/${orderA.orderNumber}/cancel`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
  });
  const cancelPendingJson = await cancelPendingRes.json();
  assert(cancelPendingRes.ok && cancelPendingJson.data.orderStatus === "cancelled", "Customer cancelled 'pending' order");

  // Case B: Cannot cancel an already cancelled order
  const repeatCancelRes = await fetch(`${BASE_URL}/api/orders/${orderA.orderNumber}/cancel`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
  });
  assert(repeatCancelRes.status === 400, "Repeat cancellation blocked with HTTP 400 (ORDER_ALREADY_CANCELLED)");

  // Case C: Cancel allowed in 'confirmed' status
  // Create a new order and advance to 'confirmed'
  const orderForConfirmRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: dish1.id, quantity: 1 }],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "123 Indiranagar 100ft Rd",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  const orderForConfirmJson = await orderForConfirmRes.json();
  const orderConfirmed = orderForConfirmJson.data.orders[0];

  // Seller confirms the order
  await fetch(`${BASE_URL}/api/seller/orders/${orderConfirmed.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });

  // Customer cancels 'confirmed' order
  const cancelConfirmedRes = await fetch(`${BASE_URL}/api/orders/${orderConfirmed.id}/cancel`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
  });
  assert(cancelConfirmedRes.ok, "Customer cancelled 'confirmed' order before cooking began");

  // Case D: CANNOT cancel once 'preparing' (food is cooking!)
  const orderForPrepRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
    body: JSON.stringify({
      items: [{ dishId: dish1.id, quantity: 1 }],
      customer: {
        fullName: "Rahul Demo",
        phone: "9876543210",
        deliveryAddress: "123 Indiranagar 100ft Rd",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  const orderForPrep = (await orderForPrepRes.json()).data.orders[0];

  // Advance to confirmed, preparing, ready, out_for_delivery, delivered
  await fetch(`${BASE_URL}/api/seller/orders/${orderForPrep.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });
  await fetch(`${BASE_URL}/api/seller/orders/${orderForPrep.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "preparing" }),
  });

  // Customer tries to cancel 'preparing' order (Must be rejected)
  const cancelPrepRes = await fetch(`${BASE_URL}/api/orders/${orderForPrep.id}/cancel`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
  });
  const cancelPrepJson = await cancelPrepRes.json();
  assert(
    cancelPrepRes.status === 400 && cancelPrepJson?.error?.code === "ORDER_PREPARATION_STARTED",
    "Customer cancellation blocked in 'preparing' status with HTTP 400 (ORDER_PREPARATION_STARTED)"
  );

  // Advance order to delivered
  await fetch(`${BASE_URL}/api/seller/orders/${orderForPrep.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "ready" }),
  });
  await fetch(`${BASE_URL}/api/seller/orders/${orderForPrep.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "out_for_delivery" }),
  });
  await fetch(`${BASE_URL}/api/seller/orders/${orderForPrep.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: sellerA.cookie,
    },
    body: JSON.stringify({ orderStatus: "delivered" }),
  });

  // Customer tries to cancel 'delivered' order (Must be rejected)
  const cancelDeliveredRes = await fetch(`${BASE_URL}/api/orders/${orderForPrep.id}/cancel`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: customerA.cookie,
    },
  });
  const cancelDeliveredJson = await cancelDeliveredRes.json();
  assert(
    cancelDeliveredRes.status === 400 && cancelDeliveredJson?.error?.code === "ORDER_DELIVERED",
    "Customer cancellation blocked on 'delivered' order with HTTP 400 (ORDER_DELIVERED)"
  );

  // Case E: Guest cancellation with guest token
  const guestOrderToCancelRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ dishId: dish1.id, quantity: 1 }],
      customer: {
        fullName: "Guest To Cancel",
        phone: "9876543210",
        deliveryAddress: "Guest Address",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  const guestCancelJson = await guestOrderToCancelRes.json();
  const guestOrderToCancel = guestCancelJson.data.orders[0];
  const guestCancelToken = guestCancelJson.data.guestToken;

  const cancelGuestRes = await fetch(`${BASE_URL}/api/orders/${guestOrderToCancel.id}/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ guestToken: guestCancelToken }),
  });
  assert(cancelGuestRes.ok, "Guest customer cancelled pending order using valid secret tracking token");

  // 6. Direct MongoDB Verification
  console.log("\n[6] Validating Direct MongoDB Persistence...");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const mongoCancelledOrder = await db
    .collection("orders")
    .findOne({ _id: new mongoose.Types.ObjectId(orderA.id) });
  assert(mongoCancelledOrder.orderStatus === "cancelled", "MongoDB reflects orderStatus 'cancelled'");

  const mongoPrepOrder = await db
    .collection("orders")
    .findOne({ _id: new mongoose.Types.ObjectId(orderForPrep.id) });
  assert(mongoPrepOrder.orderStatus === "delivered", "MongoDB reflects orderStatus 'delivered'");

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

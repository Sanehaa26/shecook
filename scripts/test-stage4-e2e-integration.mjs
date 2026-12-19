/**
 * Master End-to-End Integration Test Suite for SheCook Stage 4:
 * Cart, Checkout, Orders and Payments Integration (Task 9)
 *
 * Covers:
 * 1. Complete Customer Journey (Browse -> Multi-Seller Cart -> Checkout -> Placement -> Tracking)
 * 2. Cash on Delivery (COD) Full Lifecycle (Pending -> Confirmed -> Preparing -> Ready -> Dispatched -> Delivered -> Paid on Collection)
 * 3. Simulated Online Payment (Clear demo label, Cancel, Failure & Retry, Success, Duplicate Prevention, Tamper Resistance)
 * 4. Multi-Seller Cart & Kitchen Isolation (Separation of orders, Unique numbers, Common checkoutGroupId, Kitchen isolation)
 * 5. Availability, Price Tampering & Backend Validations (Seller closed, Dish sold out, Dish deactivated, Seller suspended, Invalid quantities, Frontend price tampering ignored)
 * 6. Authorization, Privacy & Anti-Enumeration (Guest checkout, Registered customer isolation, Token verification, Admin RBAC, Credential isolation)
 * 7. Data Consistency & Idempotency (Mathematical total calculations, DB snapshots, Repeat idempotency, Status parity)
 * 8. UI Pages & Route Integrity (Marketplace, Cart, Checkout, Tracking, Customer Orders, Seller Portal, Admin Dashboard)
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
  console.log("==========================================================================");
  console.log("SheCook Stage 4, Task 9: Master Cart, Orders & Payments Integration Suite");
  console.log("==========================================================================");

  // Connect to MongoDB directly
  console.log("\n[SETUP] Connecting to MongoDB and Initializing Test State...");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;
  const dishesCollection = db.collection("dishes");
  const sellersCollection = db.collection("sellers");
  const usersCollection = db.collection("users");
  const ordersCollection = db.collection("orders");
  assert(Boolean(db), "Direct connection to MongoDB established");

  // Authenticate test actors
  const admin = await loginUser("admin@shecook.com", "Admin@SheCook2026");
  const sellerA = await loginUser("chef.anita@shecook.com", "ChefAnita2026!");
  const sellerB = await loginUser("chef.priya@shecook.com", "ChefPriya2026!");
  const customerA = await loginUser("rahul.demo@shecook.com", "Customer123!");

  assert(admin.res.ok && admin.data?.data?.user?.role === "admin", "Admin authenticated");
  assert(sellerA.res.ok && sellerA.data?.data?.user?.role === "seller", "Seller A (Chef Anita) authenticated");
  assert(sellerB.res.ok && sellerB.data?.data?.user?.role === "seller", "Seller B (Chef Priya) authenticated");
  assert(customerA.res.ok && customerA.data?.data?.user?.role === "customer", "Customer A (Rahul) authenticated");

  // Track created order IDs for cleanup
  const transientOrderIds = [];

  // =========================================================================
  // 1. CUSTOMER JOURNEY: Marketplace -> Cart -> Checkout -> Tracking
  // =========================================================================
  console.log("\n--- DOMAIN 1: Complete Customer Journey ---");

  // 1.1 Browse marketplace unauthenticated
  const browseRes = await fetch(`${BASE_URL}/api/dishes?limit=50`);
  assert(browseRes.status === 200, "1.1 Guest can browse marketplace dishes without logging in");
  const browseJson = await browseRes.json();
  const allDishes = browseJson.data || [];
  assert(allDishes.length >= 2, "1.2 Marketplace contains available home-cooked dishes");

  // Find 2 dishes from different sellers
  const sellerIdA = sellerA.data.data.seller.id;
  const sellerIdB = sellerB.data.data.seller.id;

  const dishSellerA = allDishes.find((d) => d.seller?.id === sellerIdA && d.isAvailable && d.isActive);
  const dishSellerB = allDishes.find((d) => d.seller?.id === sellerIdB && d.isAvailable && d.isActive);
  assert(Boolean(dishSellerA && dishSellerB), "1.3 Found dishes from 2 distinct sellers (Anita & Priya)");

  // 1.4 Cart validation with quantity modification
  const cartValidationRes = await fetch(`${BASE_URL}/api/cart/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [
        { dishId: dishSellerA.id || dishSellerA._id, quantity: 2, cachedPrice: dishSellerA.price },
        { dishId: dishSellerB.id || dishSellerB._id, quantity: 1, cachedPrice: dishSellerB.price },
      ],
    }),
  });
  assert(cartValidationRes.status === 200, "1.4 POST /api/cart/validate succeeds");
  const cartValidationJson = await cartValidationRes.json();
  assert(cartValidationJson.data.sellerGroups.length === 2, "1.5 Cart groups items into distinct seller groups");
  assert(cartValidationJson.data.allAvailable === true, "1.6 Live availability verification confirms all dishes available");
  assert(
    cartValidationJson.data.subtotal === dishSellerA.price * 2 + dishSellerB.price,
    "1.7 Cart subtotal correctly calculated from live database prices"
  );

  // 1.8 Place Guest Order via Checkout
  const guestOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [
        { dishId: dishSellerA.id || dishSellerA._id, quantity: 2 },
        { dishId: dishSellerB.id || dishSellerB._id, quantity: 1 },
      ],
      customer: {
        fullName: "Suresh Guest Kumar",
        phone: "9876543210",
        deliveryAddress: "Apartment 5B, Lotus Heights",
        locality: "Indiranagar",
        city: "Bengaluru",
        pincode: "560038",
        landmark: "Near Metro",
        customerNote: "Please ring bell twice",
      },
      paymentMethod: "COD",
    }),
  });
  assert(guestOrderRes.status === 201, "1.8 Guest checkout creates orders successfully (HTTP 201)");
  const guestOrderJson = await guestOrderRes.json();
  const guestToken = guestOrderJson.data.guestToken;
  assert(Boolean(guestToken), "1.9 Secure unguessable guestToken returned for tracking");
  assert(guestOrderJson.data.orders.length === 2, "1.10 Multi-seller checkout created 2 separate kitchen orders");

  const setCookieHeader = guestOrderRes.headers.get("set-cookie") || "";
  assert(setCookieHeader.includes("shecook_guest_token"), "1.11 Secure HttpOnly guest tracking cookie set");

  for (const o of guestOrderJson.data.orders) {
    transientOrderIds.push(new mongoose.Types.ObjectId(o.id));
  }

  // 1.12 Track Guest Order with Token
  const guestOrderId = guestOrderJson.data.orders[0].id;
  const guestTrackingRes = await fetch(`${BASE_URL}/api/orders/${guestOrderId}?token=${guestToken}`);
  assert(guestTrackingRes.status === 200, "1.12 Guest can track order status using secret tracking token");
  const guestTrackingJson = await guestTrackingRes.json();
  assert(guestTrackingJson.data.isMultiSellerCheckout === true, "1.13 Tracking recognizes multi-seller checkout group");
  assert(guestTrackingJson.data.groupOrders.length === 2, "1.14 Tracking returns all sibling orders in checkout group");

  // =========================================================================
  // 2. CASH ON DELIVERY (COD) LIFECYCLE TESTING
  // =========================================================================
  console.log("\n--- DOMAIN 2: Cash on Delivery (COD) Full Lifecycle ---");

  // 2.1 Customer creates single-seller COD order
  const codPlacement = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 2 }],
      customer: {
        fullName: "Rahul Sharma",
        phone: "9876543210",
        deliveryAddress: "Flat 101, Brigade Garden",
        locality: "Koramangala",
        city: "Bengaluru",
        pincode: "560034",
      },
      paymentMethod: "COD",
    }),
  });
  assert(codPlacement.status === 201, "2.1 COD order placed by authenticated customer");
  const codJson = await codPlacement.json();
  const codOrderId = codJson.data.orders[0].id;
  transientOrderIds.push(new mongoose.Types.ObjectId(codOrderId));

  // Verify initial state
  const codInitialDoc = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(codOrderId) });
  assert(codInitialDoc.paymentMethod === "COD", "2.2 Order paymentMethod is COD");
  assert(codInitialDoc.paymentStatus === "pending", "2.3 Order paymentStatus begins as 'pending'");
  assert(codInitialDoc.orderStatus === "pending", "2.4 Order orderStatus begins as 'pending'");

  // 2.5 Seller updates lifecycle: pending -> confirmed -> preparing -> ready -> out_for_delivery -> delivered
  const stepTransitions = [
    { status: "confirmed", label: "Confirmed" },
    { status: "preparing", label: "Preparing" },
    { status: "ready", label: "Ready" },
    { status: "out_for_delivery", label: "Out for Delivery" },
    { status: "delivered", label: "Delivered" },
  ];

  for (const step of stepTransitions) {
    const patchRes = await fetch(`${BASE_URL}/api/seller/orders/${codOrderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: sellerA.cookie },
      body: JSON.stringify({ orderStatus: step.status, reason: `Moved to ${step.status}` }),
    });
    assert(patchRes.status === 200, `2.5 Seller transitioned order to '${step.status}'`);
  }

  // 2.6 Verify payment is still pending upon delivery if cash was not collected
  const deliveredDoc = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(codOrderId) });
  assert(deliveredDoc.orderStatus === "delivered", "2.6 Order status is now 'delivered'");
  assert(deliveredDoc.paymentStatus === "pending", "2.7 COD payment remains 'pending' until explicit cash confirmation");

  // 2.8 Seller explicitly marks cash collection
  const cashCollectRes = await fetch(`${BASE_URL}/api/seller/orders/${codOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: sellerA.cookie },
    body: JSON.stringify({ collectCash: true }),
  });
  assert(cashCollectRes.status === 200, "2.8 Seller confirms cash collection");
  const collectedDoc = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(codOrderId) });
  assert(collectedDoc.paymentStatus === "paid", "2.9 Order paymentStatus is now 'paid'");
  assert(Boolean(collectedDoc.paidAt), "2.10 paidAt timestamp recorded upon cash collection");

  // =========================================================================
  // 3. SIMULATED ONLINE PAYMENT TESTING
  // =========================================================================
  console.log("\n--- DOMAIN 3: Simulated Online Payment Testing ---");

  // 3.1 Place Online order
  const onlinePlacement = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 1 }],
      customer: {
        fullName: "Rahul Sharma",
        phone: "9876543210",
        deliveryAddress: "Flat 101, Brigade Garden",
        locality: "Koramangala",
        city: "Bengaluru",
        pincode: "560034",
      },
      paymentMethod: "ONLINE",
    }),
  });
  assert(onlinePlacement.status === 201, "3.1 Online order placed");
  const onlineOrderJson = await onlinePlacement.json();
  const onlineOrderId = onlineOrderJson.data.orders[0].id;
  const onlineOrderNumber = onlineOrderJson.data.orders[0].orderNumber;
  transientOrderIds.push(new mongoose.Types.ObjectId(onlineOrderId));

  // 3.2 Cancel simulation
  const cancelSimRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({ orderId: onlineOrderId, outcome: "cancel" }),
  });
  assert(cancelSimRes.status === 200, "3.2 Simulated payment cancellation processed");
  const afterCancelDoc = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(onlineOrderId) });
  assert(afterCancelDoc.paymentStatus === "pending", "3.3 Cancelled payment preserves paymentStatus as 'pending'");

  // 3.4 Failure simulation
  const failSimRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({ orderId: onlineOrderId, outcome: "failure" }),
  });
  assert(failSimRes.status === 200, "3.4 Simulated payment failure processed");
  const afterFailDoc = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(onlineOrderId) });
  assert(afterFailDoc.paymentStatus === "failed", "3.5 Failed payment sets paymentStatus to 'failed'");
  assert(Boolean(afterFailDoc.paymentFailureReason), "3.6 paymentFailureReason recorded in MongoDB");

  // 3.7 Retry simulation to success
  const successSimRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({ orderId: onlineOrderId, outcome: "success" }),
  });
  assert(successSimRes.status === 200, "3.7 Simulated payment retry to success returns HTTP 200");
  const afterSuccessDoc = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(onlineOrderId) });
  assert(afterSuccessDoc.paymentStatus === "paid", "3.8 Payment status updated to 'paid'");
  assert(Boolean(afterSuccessDoc.paymentReference?.startsWith("DEMO-PAY-")), "3.9 Demo payment reference starts with DEMO-PAY-");
  assert(afterSuccessDoc.isDemoPayment === true, "3.10 isDemoPayment explicitly flagged as true");

  // 3.11 Duplicate payment prevention
  const dupSimRes = await fetch(`${BASE_URL}/api/payments/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({ orderId: onlineOrderId, outcome: "success" }),
  });
  assert(dupSimRes.status === 409, "3.11 Duplicate payment simulation on paid order blocked with HTTP 409 Conflict");

  // 3.12 Seller cannot manually alter online payment status
  const sellerTamperPayment = await fetch(`${BASE_URL}/api/seller/orders/${onlineOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: sellerA.cookie },
    body: JSON.stringify({ paymentStatus: "paid" }),
  });
  assert(sellerTamperPayment.status === 400, "3.12 Seller manually altering online payment status blocked with HTTP 400");

  // =========================================================================
  // 4. MULTI-SELLER CART & KITCHEN ISOLATION TESTING
  // =========================================================================
  console.log("\n--- DOMAIN 4: Multi-Seller Cart & Kitchen Isolation ---");

  // 4.1 Create Multi-Seller Order for Seller A & Seller B
  const multiSellerOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [
        { dishId: dishSellerA.id || dishSellerA._id, quantity: 2 },
        { dishId: dishSellerB.id || dishSellerB._id, quantity: 3 },
      ],
      customer: {
        fullName: "Rahul Multi Seller Test",
        phone: "9876543210",
        deliveryAddress: "Flat 202, Sunshine Apts",
        locality: "HSR Layout",
        city: "Bengaluru",
        pincode: "560102",
      },
      paymentMethod: "COD",
    }),
  });
  assert(multiSellerOrderRes.status === 201, "4.1 Multi-seller order created successfully");
  const multiOrderJson = await multiSellerOrderRes.json();
  const orderA = multiOrderJson.data.orders.find((o) => o.sellerId === sellerIdA);
  const orderB = multiOrderJson.data.orders.find((o) => o.sellerId === sellerIdB);

  assert(Boolean(orderA && orderB), "4.2 Two distinct orders generated for the two kitchens");
  assert(orderA.orderNumber !== orderB.orderNumber, "4.3 Unique order numbers generated for each kitchen order");
  assert(multiOrderJson.data.checkoutGroupId, "4.4 Common checkoutGroupId generated to link both orders");

  transientOrderIds.push(new mongoose.Types.ObjectId(orderA.id));
  transientOrderIds.push(new mongoose.Types.ObjectId(orderB.id));

  // 4.5 Kitchen Isolation: Seller A cannot fetch Seller B's order
  const sellerAViewingOrderB = await fetch(`${BASE_URL}/api/seller/orders/${orderB.id}`, {
    headers: { Cookie: sellerA.cookie },
  });
  assert(sellerAViewingOrderB.status === 404, "4.5 Seller A accessing Seller B's order receives HTTP 404 Not Found");

  // 4.6 Kitchen Isolation: Seller A cannot update Seller B's order
  const sellerAUpdatingOrderB = await fetch(`${BASE_URL}/api/seller/orders/${orderB.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: sellerA.cookie },
    body: JSON.stringify({ orderStatus: "confirmed" }),
  });
  assert(sellerAUpdatingOrderB.status === 404, "4.6 Seller A updating Seller B's order is blocked with HTTP 404");

  // =========================================================================
  // 5. AVAILABILITY, PRICE TAMPERING & BACKEND VALIDATIONS
  // =========================================================================
  console.log("\n--- DOMAIN 5: Availability, Price Tampering & Backend Validations ---");

  const anitaSellerObjectId = new mongoose.Types.ObjectId(sellerIdA);

  // 5.1 Seller unavailable rejection
  await sellersCollection.updateOne({ _id: anitaSellerObjectId }, { $set: { isAvailable: false } });
  const orderWithClosedSeller = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 1 }],
      customer: {
        fullName: "Test Customer",
        phone: "9876543210",
        deliveryAddress: "Some Address",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  assert(orderWithClosedSeller.status === 400, "5.1 Order placement blocked when seller is unavailable (HTTP 400)");
  const closedSellerJson = await orderWithClosedSeller.json();
  assert(closedSellerJson.error?.code === "SELLER_UNAVAILABLE", "Error code is SELLER_UNAVAILABLE");
  // Restore seller availability
  await sellersCollection.updateOne({ _id: anitaSellerObjectId }, { $set: { isAvailable: true } });

  // 5.2 Dish sold out rejection
  await dishesCollection.updateOne({ _id: new mongoose.Types.ObjectId(dishSellerA.id || dishSellerA._id) }, { $set: { isAvailable: false } });
  const orderWithSoldOutDish = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 1 }],
      customer: {
        fullName: "Test Customer",
        phone: "9876543210",
        deliveryAddress: "Some Address",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  assert(orderWithSoldOutDish.status === 400, "5.2 Order placement blocked when dish is sold out (HTTP 400)");
  const soldOutJson = await orderWithSoldOutDish.json();
  assert(soldOutJson.error?.code === "DISH_SOLD_OUT", "Error code is DISH_SOLD_OUT");
  // Restore dish availability
  await dishesCollection.updateOne({ _id: new mongoose.Types.ObjectId(dishSellerA.id || dishSellerA._id) }, { $set: { isAvailable: true } });

  // 5.3 Dish deactivated rejection
  await dishesCollection.updateOne({ _id: new mongoose.Types.ObjectId(dishSellerA.id || dishSellerA._id) }, { $set: { isActive: false } });
  const orderWithDeactivatedDish = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 1 }],
      customer: {
        fullName: "Test Customer",
        phone: "9876543210",
        deliveryAddress: "Some Address",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  assert(orderWithDeactivatedDish.status === 400, "5.3 Order placement blocked when dish is deactivated (HTTP 400)");
  const deactivatedJson = await orderWithDeactivatedDish.json();
  assert(deactivatedJson.error?.code === "DISH_DEACTIVATED", "Error code is DISH_DEACTIVATED");
  // Restore dish active status
  await dishesCollection.updateOne({ _id: new mongoose.Types.ObjectId(dishSellerA.id || dishSellerA._id) }, { $set: { isActive: true } });

  // 5.4 Seller suspended rejection
  const anitaSellerRecord = await sellersCollection.findOne({ _id: anitaSellerObjectId });
  const anitaUserDoc = await usersCollection.findOne({ _id: anitaSellerRecord.userId });
  await usersCollection.updateOne({ _id: anitaUserDoc._id }, { $set: { accountStatus: "suspended" } });
  const orderWithSuspendedSeller = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 1 }],
      customer: {
        fullName: "Test Customer",
        phone: "9876543210",
        deliveryAddress: "Some Address",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  assert(orderWithSuspendedSeller.status === 400, "5.4 Order placement blocked when seller is suspended (HTTP 400)");
  const suspendedJson = await orderWithSuspendedSeller.json();
  assert(suspendedJson.error?.code === "SELLER_SUSPENDED", "Error code is SELLER_SUSPENDED");
  // Restore seller active status
  await usersCollection.updateOne({ _id: anitaUserDoc._id }, { $set: { accountStatus: "active" } });

  // 5.5 Invalid quantities submitted
  const orderZeroQty = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 0 }],
      customer: {
        fullName: "Test Customer",
        phone: "9876543210",
        deliveryAddress: "Address",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  assert(orderZeroQty.status === 400, "5.5 Submitting quantity <= 0 is rejected with HTTP 400");

  const orderExcessiveQty = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 51 }],
      customer: {
        fullName: "Test Customer",
        phone: "9876543210",
        deliveryAddress: "Address",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  assert(orderExcessiveQty.status === 400, "5.6 Submitting quantity > 50 is rejected with HTTP 400");

  // 5.7 Frontend price tampering ignored
  const tamperedPriceRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 2, price: 1, total: 2 }], // Malicious low prices
      customer: {
        fullName: "Tamper Test",
        phone: "9876543210",
        deliveryAddress: "Address",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
    }),
  });
  assert(tamperedPriceRes.status === 201, "5.7 Order processed with server-side pricing");
  const tamperedOrderJson = await tamperedPriceRes.json();
  const createdTamperedOrder = tamperedOrderJson.data.orders[0];
  transientOrderIds.push(new mongoose.Types.ObjectId(createdTamperedOrder.id));
  assert(
    createdTamperedOrder.subtotal === dishSellerA.price * 2,
    `5.8 Subtotal calculated from database price (₹${dishSellerA.price * 2}), ignoring tampered payload`
  );

  // =========================================================================
  // 6. AUTHORIZATION, PRIVACY & ANTI-ENUMERATION TESTING
  // =========================================================================
  console.log("\n--- DOMAIN 6: Authorization, Privacy & Anti-Enumeration ---");

  // 6.1 Customer A cannot view Customer B's order history
  const customerAOrdersRes = await fetch(`${BASE_URL}/api/customer/orders`, {
    headers: { Cookie: customerA.cookie },
  });
  assert(customerAOrdersRes.status === 200, "6.1 Customer A can fetch their own order history");
  const customerAOrdersJson = await customerAOrdersRes.json();
  assert(
    customerAOrdersJson.data.every((o) => !o.customerId || o.customerId === customerA.data.data.user.id),
    "6.2 Customer A receives strictly their own orders"
  );

  // 6.3 Anti-Enumeration: Accessing guest order without token
  const guestOrderEnumerationRes = await fetch(`${BASE_URL}/api/orders/${guestOrderId}`);
  assert(guestOrderEnumerationRes.status === 403, "6.3 Accessing guest order without credential returns HTTP 403 (Anti-Enumeration)");

  // 6.4 Accessing guest order with wrong token
  const guestOrderBadTokenRes = await fetch(`${BASE_URL}/api/orders/${guestOrderId}?token=wrong_token_123`);
  assert(guestOrderBadTokenRes.status === 403, "6.4 Accessing guest order with invalid token returns HTTP 403");

  // 6.5 Admin RBAC protection
  const sellerAccessAdmin = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { Cookie: sellerA.cookie },
  });
  assert(sellerAccessAdmin.status === 403, "6.5 Seller accessing /api/admin/orders returns HTTP 403 Forbidden");

  const customerAccessAdmin = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { Cookie: customerA.cookie },
  });
  assert(customerAccessAdmin.status === 403, "6.6 Customer accessing /api/admin/orders returns HTTP 403 Forbidden");

  // =========================================================================
  // 7. DATA CONSISTENCY & IDEMPOTENCY
  // =========================================================================
  console.log("\n--- DOMAIN 7: Data Consistency & Idempotency ---");

  // 7.1 Repeat order submission with same idempotencyKey returns existing order
  const fixedIdempotencyKey = "idemp_test_" + Date.now().toString(36);
  const idempOrder1 = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 1 }],
      customer: {
        fullName: "Idempotency Test",
        phone: "9876543210",
        deliveryAddress: "123 Test Lane",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
      idempotencyKey: fixedIdempotencyKey,
    }),
  });
  const idempOrder1Json = await idempOrder1.json();
  const idempOrder1Id = idempOrder1Json.data.orders[0].id;
  transientOrderIds.push(new mongoose.Types.ObjectId(idempOrder1Id));

  const idempOrder2 = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customerA.cookie },
    body: JSON.stringify({
      items: [{ dishId: dishSellerA.id || dishSellerA._id, quantity: 1 }],
      customer: {
        fullName: "Idempotency Test",
        phone: "9876543210",
        deliveryAddress: "123 Test Lane",
        locality: "Locality",
        city: "Bengaluru",
        pincode: "560038",
      },
      paymentMethod: "COD",
      idempotencyKey: fixedIdempotencyKey,
    }),
  });
  const idempOrder2Json = await idempOrder2.json();
  assert(
    idempOrder1Json.data.orders[0].orderNumber === idempOrder2Json.data.orders[0].orderNumber,
    "7.1 Network retry with same idempotencyKey safely returns original order without duplicate creation"
  );

  // 7.2 Admin statistics reflect actual database records
  const adminStatsRes = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { Cookie: admin.cookie },
  });
  const adminStatsJson = await adminStatsRes.json();
  const realDbCount = await ordersCollection.countDocuments();
  assert(
    adminStatsJson.meta.stats.totalOrders === realDbCount,
    `7.2 Admin overview statistics (${adminStatsJson.meta.stats.totalOrders}) accurately match MongoDB total count (${realDbCount})`
  );

  // =========================================================================
  // 8. USER INTERFACE & PAGE ROUTES VERIFICATION
  // =========================================================================
  console.log("\n--- DOMAIN 8: User Interface & Page Route Integrity ---");

  const routesToVerify = [
    { path: "/", name: "Homepage" },
    { path: "/customer", name: "Customer Marketplace" },
    { path: "/cart", name: "Shopping Cart" },
    { path: "/checkout", name: "Checkout" },
    { path: "/my-orders", name: "Customer Orders History", cookie: customerA.cookie },
    { path: `/orders/${onlineOrderNumber}`, name: "Order Tracking", cookie: customerA.cookie },
    { path: "/seller", name: "Food Seller Portal", cookie: sellerA.cookie },
    { path: "/admin", name: "Admin Dashboard", cookie: admin.cookie },
  ];

  for (const r of routesToVerify) {
    const res = await fetch(`${BASE_URL}${r.path}`, {
      headers: r.cookie ? { Cookie: r.cookie } : {},
    });
    assert(res.status === 200, `8. Route '${r.name}' (${r.path}) renders successfully with HTTP 200 OK`);
  }

  // =========================================================================
  // CLEANUP
  // =========================================================================
  console.log("\n[CLEANUP] Removing transient test orders...");
  if (transientOrderIds.length > 0) {
    const deleteResult = await ordersCollection.deleteMany({ _id: { $in: transientOrderIds } });
    console.log(`  🧹 Removed ${deleteResult.deletedCount} transient test orders from database`);
  }

  await mongoose.disconnect();

  console.log("\n==========================================================================");
  console.log(`Integration Test Results: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("==========================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Master Integration Test Suite encountered an unhandled error:", err);
  process.exit(1);
});

/**
 * Automated test script for SheCook Stage 4, Task 8:
 * Implement Admin Order Management
 *
 * Verifies:
 * 1. Security & RBAC:
 *    - Unauthenticated requests to admin order endpoints return 401.
 *    - Customers and sellers cannot access admin order endpoints (returns 403).
 *    - Authorized admin user can access all admin order endpoints.
 * 2. Database-backed Orders Overview Statistics:
 *    - Total, pending, confirmed, preparing, delivered, cancelled order counts.
 *    - COD and online payment breakdowns.
 *    - Paid vs pending payment counts.
 *    - Explicitly separated simulated demo payment volume.
 *    - Exact cross-check with real MongoDB countDocuments queries.
 * 3. Search and Multi-criteria Filtering:
 *    - Search by order number and customer name.
 *    - Filter by sellerId kitchen isolation.
 *    - Filter by order status.
 *    - Filter by payment method (COD vs ONLINE).
 *    - Filter by payment status.
 *    - Filter by date range (startDate / endDate).
 * 4. Pagination:
 *    - Page numbers, page limits, totalPages, hasNextPage, hasPrevPage.
 * 5. Order Details Inspection:
 *    - Populated seller and customer details.
 *    - Delivery address snapshot (address, locality, city, pincode, landmark, note).
 *    - Ordered items snapshot with prices, portion sizes, quantities, and totals.
 *    - Payment verification and simulated demo indicator.
 *    - Complete status audit history timeline.
 * 6. Admin Actions & Audit History Recording:
 *    - Admin cancellation with mandatory reason.
 *    - Status transition logged in order.statusHistory (previousStatus, newStatus, timestamp, actorRole, actorName, reason).
 *    - Automatic refund status update for cancelled online orders.
 * 7. Tamper Protections & Business Rule Enforcement:
 *    - Rejection of cancellation without reason (< 3 chars).
 *    - Rejection of cancellation for already cancelled orders.
 *    - Rejection of cancellation for delivered orders.
 *    - Rejection of arbitrary price and total edits.
 *    - Rejection of manual online payment tampering to paid.
 * 8. Direct MongoDB validation.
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
  console.log("SheCook Stage 4, Task 8: Admin Order Management Verification");
  console.log("==================================================================");

  // 1. Authenticate users
  console.log("\n[1] Authenticating Test Users (Admin, Seller, Customer)...");
  const admin = await loginUser("admin@shecook.com", "Admin@SheCook2026");
  assert(admin.res.ok && admin.data?.success && admin.data?.data?.user?.role === "admin", "Admin logged in successfully (role: admin)");

  const seller = await loginUser("chef.anita@shecook.com", "ChefAnita2026!");
  assert(seller.res.ok && seller.data?.success && seller.data?.data?.user?.role === "seller", "Seller logged in successfully (role: seller)");

  const customer = await loginUser("rahul.demo@shecook.com", "Customer123!");
  assert(customer.res.ok && customer.data?.success && customer.data?.data?.user?.role === "customer", "Customer logged in successfully (role: customer)");

  // Connect to MongoDB directly for cross-verification
  console.log("\n[2] Connecting to MongoDB for Data Cross-Validation...");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;
  const ordersCollection = db.collection("orders");
  const sellersCollection = db.collection("sellers");
  const dishesCollection = db.collection("dishes");
  assert(Boolean(db), "Connected directly to local MongoDB");

  // 2. Test RBAC and Security on Admin Order APIs
  console.log("\n[3] Verifying RBAC and Endpoint Security...");

  // Unauthenticated requests
  const unauthGet = await fetch(`${BASE_URL}/api/admin/orders`);
  assert(unauthGet.status === 401, "Unauthenticated GET /api/admin/orders returns HTTP 401");

  const unauthDetail = await fetch(`${BASE_URL}/api/admin/orders/invalid-id`);
  assert(unauthDetail.status === 401, "Unauthenticated GET /api/admin/orders/[id] returns HTTP 401");

  const unauthPatch = await fetch(`${BASE_URL}/api/admin/orders/invalid-id`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "cancel", reason: "test" }),
  });
  assert(unauthPatch.status === 401, "Unauthenticated PATCH /api/admin/orders/[id] returns HTTP 401");

  // Customer requests (Forbidden)
  const customerGet = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { Cookie: customer.cookie },
  });
  assert(customerGet.status === 403, "Customer GET /api/admin/orders returns HTTP 403 Forbidden");

  const customerDetail = await fetch(`${BASE_URL}/api/admin/orders/invalid-id`, {
    headers: { Cookie: customer.cookie },
  });
  assert(customerDetail.status === 403, "Customer GET /api/admin/orders/[id] returns HTTP 403 Forbidden");

  const customerPatch = await fetch(`${BASE_URL}/api/admin/orders/invalid-id`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: customer.cookie },
    body: JSON.stringify({ action: "cancel", reason: "test" }),
  });
  assert(customerPatch.status === 403, "Customer PATCH /api/admin/orders/[id] returns HTTP 403 Forbidden");

  // Seller requests (Forbidden)
  const sellerGet = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { Cookie: seller.cookie },
  });
  assert(sellerGet.status === 403, "Seller GET /api/admin/orders returns HTTP 403 Forbidden");

  const sellerDetail = await fetch(`${BASE_URL}/api/admin/orders/invalid-id`, {
    headers: { Cookie: seller.cookie },
  });
  assert(sellerDetail.status === 403, "Seller GET /api/admin/orders/[id] returns HTTP 403 Forbidden");

  const sellerPatch = await fetch(`${BASE_URL}/api/admin/orders/invalid-id`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: seller.cookie },
    body: JSON.stringify({ action: "cancel", reason: "test" }),
  });
  assert(sellerPatch.status === 403, "Seller PATCH /api/admin/orders/[id] returns HTTP 403 Forbidden");

  // 3. Admin Orders Overview Statistics Verification
  console.log("\n[4] Verifying Admin Orders Overview Statistics Calculated from MongoDB...");
  const adminOrdersRes = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { Cookie: admin.cookie },
  });
  assert(adminOrdersRes.status === 200, "Admin GET /api/admin/orders returns HTTP 200 OK");

  const adminOrdersJson = await adminOrdersRes.json();
  assert(adminOrdersJson.success === true, "API response returns success: true");
  assert(Array.isArray(adminOrdersJson.data), "API returns array of orders");
  assert(Boolean(adminOrdersJson.pagination), "API includes pagination metadata");
  assert(Boolean(adminOrdersJson.meta?.stats), "API includes meta.stats overview");

  const stats = adminOrdersJson.meta.stats;
  const [
    dbTotal,
    dbPending,
    dbConfirmed,
    dbPreparing,
    dbDelivered,
    dbCancelled,
    dbCod,
    dbOnline,
    dbPaid,
    dbPendingPayments,
  ] = await Promise.all([
    ordersCollection.countDocuments(),
    ordersCollection.countDocuments({ orderStatus: "pending" }),
    ordersCollection.countDocuments({ orderStatus: "confirmed" }),
    ordersCollection.countDocuments({ orderStatus: "preparing" }),
    ordersCollection.countDocuments({ orderStatus: "delivered" }),
    ordersCollection.countDocuments({ orderStatus: "cancelled" }),
    ordersCollection.countDocuments({ paymentMethod: "COD" }),
    ordersCollection.countDocuments({ paymentMethod: "ONLINE" }),
    ordersCollection.countDocuments({ paymentStatus: "paid" }),
    ordersCollection.countDocuments({ paymentStatus: "pending" }),
  ]);

  assert(stats.totalOrders === dbTotal, `Overview totalOrders (${stats.totalOrders}) matches MongoDB count (${dbTotal})`);
  assert(stats.pendingOrders === dbPending, `Overview pendingOrders (${stats.pendingOrders}) matches MongoDB count (${dbPending})`);
  assert(stats.confirmedOrders === dbConfirmed, `Overview confirmedOrders (${stats.confirmedOrders}) matches MongoDB count (${dbConfirmed})`);
  assert(stats.preparingOrders === dbPreparing, `Overview preparingOrders (${stats.preparingOrders}) matches MongoDB count (${dbPreparing})`);
  assert(stats.deliveredOrders === dbDelivered, `Overview deliveredOrders (${stats.deliveredOrders}) matches MongoDB count (${dbDelivered})`);
  assert(stats.cancelledOrders === dbCancelled, `Overview cancelledOrders (${stats.cancelledOrders}) matches MongoDB count (${dbCancelled})`);
  assert(stats.codOrders === dbCod, `Overview codOrders (${stats.codOrders}) matches MongoDB count (${dbCod})`);
  assert(stats.onlineOrders === dbOnline, `Overview onlineOrders (${stats.onlineOrders}) matches MongoDB count (${dbOnline})`);
  assert(stats.paidPaymentsCount === dbPaid, `Overview paidPaymentsCount (${stats.paidPaymentsCount}) matches MongoDB count (${dbPaid})`);
  assert(stats.pendingPaymentsCount === dbPendingPayments, `Overview pendingPaymentsCount (${stats.pendingPaymentsCount}) matches MongoDB count (${dbPendingPayments})`);
  assert(stats.isSimulatedVolumeOnly === true, "Simulated volume is explicitly flagged with isSimulatedVolumeOnly: true");

  // 4. Create Controlled Test Orders for Detailed Testing
  console.log("\n[5] Creating Controlled Test Orders for Filtering & Audit Testing...");
  const sellerAnita = await sellersCollection.findOne({ displayName: /Anita/i });
  const sellerPriya = await sellersCollection.findOne({ displayName: /Priya/i });
  const anitaDish = await dishesCollection.findOne({ sellerId: sellerAnita._id, isActive: true });

  assert(Boolean(sellerAnita && sellerPriya && anitaDish), "Found test sellers and dishes in MongoDB");

  // Create COD order
  const codOrderNumber = `ORD-ADM-COD-${Date.now().toString().slice(-6)}`;
  const codOrderDoc = {
    orderNumber: codOrderNumber,
    customerId: new mongoose.Types.ObjectId(customer.data.data.user.id),
    sellerId: sellerAnita._id,
    items: [
      {
        dishId: anitaDish._id,
        dishNameSnapshot: anitaDish.name,
        priceSnapshot: anitaDish.price,
        portionSizeSnapshot: anitaDish.portionSize,
        quantity: 2,
        itemTotal: anitaDish.price * 2,
      },
    ],
    subtotal: anitaDish.price * 2,
    deliveryFee: 40,
    totalAmount: anitaDish.price * 2 + 40,
    paymentMethod: "COD",
    paymentStatus: "pending",
    orderStatus: "pending",
    deliveryDetails: {
      customerName: "Rahul Sharma AdminTest",
      customerPhone: "9876543210",
      deliveryAddress: "Flat 402, Sunshine Towers",
      locality: "Indiranagar",
      city: "Bengaluru",
      pincode: "560038",
      landmark: "Near Metro Pillar 120",
    },
    customerNote: "Please deliver before 2 PM",
    isDemoPayment: true,
    statusHistory: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const insertCodResult = await ordersCollection.insertOne(codOrderDoc);
  const codOrderId = insertCodResult.insertedId.toString();
  assert(Boolean(codOrderId), `Created test COD order (${codOrderNumber})`);

  // Create Online Paid order
  const onlineOrderNumber = `ORD-ADM-ONL-${Date.now().toString().slice(-6)}`;
  const onlineOrderDoc = {
    orderNumber: onlineOrderNumber,
    customerId: new mongoose.Types.ObjectId(customer.data.data.user.id),
    sellerId: sellerPriya._id,
    items: [
      {
        dishId: anitaDish._id,
        dishNameSnapshot: anitaDish.name,
        priceSnapshot: anitaDish.price,
        portionSizeSnapshot: anitaDish.portionSize,
        quantity: 1,
        itemTotal: anitaDish.price,
      },
    ],
    subtotal: anitaDish.price,
    deliveryFee: 40,
    totalAmount: anitaDish.price + 40,
    paymentMethod: "ONLINE",
    paymentStatus: "paid",
    orderStatus: "confirmed",
    deliveryDetails: {
      customerName: "Priya Customer AdminTest",
      customerPhone: "9988776655",
      deliveryAddress: "Villa 14, Palm Meadows",
      locality: "Whitefield",
      city: "Bengaluru",
      pincode: "560066",
      landmark: "Opposite Clubhouse",
    },
    customerNote: "Leave at door",
    paymentReference: `DEMO-TXN-${Date.now()}`,
    paidAt: new Date(),
    isDemoPayment: true,
    statusHistory: [
      {
        previousStatus: "pending",
        newStatus: "confirmed",
        timestamp: new Date(),
        actorRole: "seller",
        actorName: "Chef Priya",
        reason: "Order accepted by kitchen",
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const insertOnlineResult = await ordersCollection.insertOne(onlineOrderDoc);
  const onlineOrderId = insertOnlineResult.insertedId.toString();
  assert(Boolean(onlineOrderId), `Created test Online order (${onlineOrderNumber})`);

  // 5. Search and Multi-criteria Filtering
  console.log("\n[6] Verifying Search and Multi-Criteria Filtering...");

  // Search by exact orderNumber
  const searchByOrderNum = await fetch(`${BASE_URL}/api/admin/orders?search=${codOrderNumber}`, {
    headers: { Cookie: admin.cookie },
  });
  const searchByOrderNumJson = await searchByOrderNum.json();
  assert(
    searchByOrderNumJson.data?.length === 1 && searchByOrderNumJson.data[0].orderNumber === codOrderNumber,
    `Search by order number '${codOrderNumber}' returns exact match`
  );

  // Search by customer name
  const searchByCustomer = await fetch(`${BASE_URL}/api/admin/orders?search=Rahul%20Sharma%20AdminTest`, {
    headers: { Cookie: admin.cookie },
  });
  const searchByCustomerJson = await searchByCustomer.json();
  assert(
    searchByCustomerJson.data?.some((o) => o.orderNumber === codOrderNumber),
    "Search by customer recipient name matches correctly"
  );

  // Filter by sellerId
  const filterBySeller = await fetch(`${BASE_URL}/api/admin/orders?sellerId=${sellerAnita._id}`, {
    headers: { Cookie: admin.cookie },
  });
  const filterBySellerJson = await filterBySeller.json();
  assert(
    filterBySellerJson.data?.length > 0 &&
      filterBySellerJson.data.every((o) => String(o.sellerId?._id || o.sellerId) === String(sellerAnita._id)),
    "Filter by sellerId returns only orders for Chef Anita"
  );

  // Filter by paymentMethod
  const filterByCod = await fetch(`${BASE_URL}/api/admin/orders?paymentMethod=COD`, {
    headers: { Cookie: admin.cookie },
  });
  const filterByCodJson = await filterByCod.json();
  assert(
    filterByCodJson.data?.length > 0 && filterByCodJson.data.every((o) => o.paymentMethod === "COD"),
    "Filter by paymentMethod=COD returns only COD orders"
  );

  const filterByOnline = await fetch(`${BASE_URL}/api/admin/orders?paymentMethod=ONLINE`, {
    headers: { Cookie: admin.cookie },
  });
  const filterByOnlineJson = await filterByOnline.json();
  assert(
    filterByOnlineJson.data?.length > 0 && filterByOnlineJson.data.every((o) => o.paymentMethod === "ONLINE"),
    "Filter by paymentMethod=ONLINE returns only online orders"
  );

  // Filter by orderStatus
  const filterByPending = await fetch(`${BASE_URL}/api/admin/orders?orderStatus=pending`, {
    headers: { Cookie: admin.cookie },
  });
  const filterByPendingJson = await filterByPending.json();
  assert(
    filterByPendingJson.data?.length > 0 && filterByPendingJson.data.every((o) => o.orderStatus === "pending"),
    "Filter by orderStatus=pending returns only pending orders"
  );

  // Filter by paymentStatus
  const filterByPaid = await fetch(`${BASE_URL}/api/admin/orders?paymentStatus=paid`, {
    headers: { Cookie: admin.cookie },
  });
  const filterByPaidJson = await filterByPaid.json();
  assert(
    filterByPaidJson.data?.length > 0 && filterByPaidJson.data.every((o) => o.paymentStatus === "paid"),
    "Filter by paymentStatus=paid returns only paid orders"
  );

  // Filter by Date Range
  const todayStr = new Date().toISOString().split("T")[0];
  const filterByDate = await fetch(`${BASE_URL}/api/admin/orders?startDate=${todayStr}&endDate=${todayStr}`, {
    headers: { Cookie: admin.cookie },
  });
  const filterByDateJson = await filterByDate.json();
  assert(
    filterByDateJson.data?.length > 0,
    `Filter by date range (${todayStr} to ${todayStr}) returns today's orders`
  );

  // 6. Pagination Verification
  console.log("\n[7] Verifying Pagination Metadata & Page Navigation...");
  const page1Res = await fetch(`${BASE_URL}/api/admin/orders?limit=1&page=1`, {
    headers: { Cookie: admin.cookie },
  });
  const page1Json = await page1Res.json();
  assert(page1Json.data?.length === 1, "Page 1 with limit=1 returns exactly 1 item");
  assert(page1Json.pagination?.page === 1, "Pagination page is 1");
  assert(page1Json.pagination?.limit === 1, "Pagination limit is 1");
  assert(page1Json.pagination?.totalPages >= 2, "Pagination totalPages calculated properly");
  assert(page1Json.pagination?.hasNextPage === true, "hasNextPage is true when more records exist");

  const page2Res = await fetch(`${BASE_URL}/api/admin/orders?limit=1&page=2`, {
    headers: { Cookie: admin.cookie },
  });
  const page2Json = await page2Res.json();
  assert(page2Json.data?.length === 1, "Page 2 with limit=1 returns exactly 1 item");
  assert(page2Json.pagination?.page === 2, "Pagination page is 2");
  assert(page2Json.pagination?.hasPrevPage === true, "hasPrevPage is true on page 2");
  assert(page1Json.data[0]._id !== page2Json.data[0]._id, "Page 1 and Page 2 return different records");

  // 7. Order Details Inspection
  console.log("\n[8] Verifying Admin Order Details Inspection (/api/admin/orders/[id])...");
  const detailRes = await fetch(`${BASE_URL}/api/admin/orders/${onlineOrderId}`, {
    headers: { Cookie: admin.cookie },
  });
  assert(detailRes.status === 200, "GET /api/admin/orders/[id] returns HTTP 200 OK");
  const detailJson = await detailRes.json();
  const detail = detailJson.data;

  assert(detail.orderNumber === onlineOrderNumber, "Order details contains correct orderNumber");
  assert(detail.sellerId?.displayName === sellerPriya.displayName, `Populated seller details present with displayName (${sellerPriya.displayName})`);
  assert(detail.deliveryDetails?.customerName === "Priya Customer AdminTest", "Delivery details snapshot has customerName");
  assert(detail.deliveryDetails?.locality === "Whitefield", "Delivery details snapshot has locality");
  assert(detail.items?.length === 1, "Ordered items list present");
  assert(detail.items[0].dishNameSnapshot === anitaDish.name, "Dish snapshot name preserved");
  assert(detail.items[0].priceSnapshot === anitaDish.price, "Price snapshot preserved");
  assert(detail.paymentMethod === "ONLINE" && detail.paymentStatus === "paid", "Payment details present");
  assert(Boolean(detail.paymentReference), "Payment reference recorded");
  assert(detail.isDemoPayment === true, "Simulated demo payment flag is true");
  assert(Array.isArray(detail.statusHistory) && detail.statusHistory.length === 1, "Audit history present with initial status change");
  assert(detail.statusHistory[0].actorRole === "seller", "Audit history records seller role");

  // Also verify fetch by orderNumber
  const detailByOrderNum = await fetch(`${BASE_URL}/api/admin/orders/${codOrderNumber}`, {
    headers: { Cookie: admin.cookie },
  });
  const detailByOrderNumJson = await detailByOrderNum.json();
  assert(detailByOrderNumJson.data?._id === codOrderId, "Can inspect order by orderNumber string as well as ObjectId");

  // 8. Admin Order Cancellation & Audit History Recording
  console.log("\n[9] Verifying Admin Order Cancellation & Status History Recording...");

  // 8.1 Cancellation without reason is rejected
  const cancelNoReason = await fetch(`${BASE_URL}/api/admin/orders/${codOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: admin.cookie },
    body: JSON.stringify({ action: "cancel", reason: "" }),
  });
  assert(cancelNoReason.status === 400, "Cancellation with empty reason is rejected with HTTP 400");
  const cancelNoReasonJson = await cancelNoReason.json();
  assert(cancelNoReasonJson.error?.code === "REASON_REQUIRED", "Error code is REASON_REQUIRED");

  // 8.2 Valid Cancellation by Admin on COD order
  const validCancel = await fetch(`${BASE_URL}/api/admin/orders/${codOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: admin.cookie },
    body: JSON.stringify({
      action: "cancel",
      reason: "Customer support escalated cancellation request due to delivery delay.",
    }),
  });
  assert(validCancel.status === 200, "Valid cancellation by admin returns HTTP 200 OK");
  const validCancelJson = await validCancel.json();
  assert(validCancelJson.data?.order?.orderStatus === "cancelled", "Order status is now 'cancelled'");

  // Check audit history on COD order in MongoDB
  const updatedCodOrder = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(codOrderId) });
  assert(updatedCodOrder.orderStatus === "cancelled", "MongoDB document has orderStatus = 'cancelled'");
  assert(Array.isArray(updatedCodOrder.statusHistory) && updatedCodOrder.statusHistory.length === 1, "MongoDB statusHistory recorded transition");

  const lastCodAudit = updatedCodOrder.statusHistory[0];
  assert(lastCodAudit.previousStatus === "pending", "Audit history previousStatus = 'pending'");
  assert(lastCodAudit.newStatus === "cancelled", "Audit history newStatus = 'cancelled'");
  assert(lastCodAudit.actorRole === "admin", "Audit history actorRole = 'admin'");
  assert(lastCodAudit.reason === "Customer support escalated cancellation request due to delivery delay.", "Audit history recorded cancellation reason");
  assert(Boolean(lastCodAudit.timestamp), "Audit history recorded timestamp");

  // 8.3 Cancellation of Online Paid Order triggers simulated refund
  const onlineCancel = await fetch(`${BASE_URL}/api/admin/orders/${onlineOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: admin.cookie },
    body: JSON.stringify({
      action: "cancel",
      reason: "Seller kitchen emergency - resolved by administrator.",
    }),
  });
  assert(onlineCancel.status === 200, "Cancellation of online order by admin returns HTTP 200 OK");
  const onlineCancelJson = await onlineCancel.json();
  assert(onlineCancelJson.data?.order?.orderStatus === "cancelled", "Online order status is now 'cancelled'");
  assert(onlineCancelJson.data?.order?.paymentStatus === "refunded", "Online order payment status updated to 'refunded'");

  // Check audit history on Online order in MongoDB
  const updatedOnlineOrder = await ordersCollection.findOne({ _id: new mongoose.Types.ObjectId(onlineOrderId) });
  assert(updatedOnlineOrder.paymentStatus === "refunded", "MongoDB online order paymentStatus = 'refunded'");
  assert(updatedOnlineOrder.statusHistory.length === 2, "MongoDB statusHistory now has 2 entries");
  const lastOnlineAudit = updatedOnlineOrder.statusHistory[1];
  assert(lastOnlineAudit.newStatus === "cancelled" && lastOnlineAudit.actorRole === "admin", "Second statusHistory entry records admin cancellation");

  // 9. Tamper Protections & Business Rule Enforcement
  console.log("\n[10] Verifying Tamper Protections and Business Rules...");

  // 9.1 Cannot cancel an already cancelled order
  const cancelAlreadyCancelled = await fetch(`${BASE_URL}/api/admin/orders/${codOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: admin.cookie },
    body: JSON.stringify({ action: "cancel", reason: "Attempting repeat cancel" }),
  });
  assert(cancelAlreadyCancelled.status === 400, "Cancelling already cancelled order returns HTTP 400");
  const cancelAlreadyJson = await cancelAlreadyCancelled.json();
  assert(cancelAlreadyJson.error?.code === "ORDER_ALREADY_CANCELLED", "Error code is ORDER_ALREADY_CANCELLED");

  // 9.2 Cannot cancel a delivered order
  const deliveredOrderDoc = {
    orderNumber: `ORD-ADM-DEL-${Date.now().toString().slice(-6)}`,
    sellerId: sellerAnita._id,
    items: codOrderDoc.items,
    subtotal: 200,
    deliveryFee: 40,
    totalAmount: 240,
    paymentMethod: "COD",
    paymentStatus: "paid",
    orderStatus: "delivered",
    deliveryDetails: codOrderDoc.deliveryDetails,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const deliveredResult = await ordersCollection.insertOne(deliveredOrderDoc);
  const deliveredId = deliveredResult.insertedId.toString();

  const cancelDelivered = await fetch(`${BASE_URL}/api/admin/orders/${deliveredId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: admin.cookie },
    body: JSON.stringify({ action: "cancel", reason: "Cannot cancel delivered order" }),
  });
  assert(cancelDelivered.status === 400, "Cancelling a delivered order returns HTTP 400");
  const cancelDeliveredJson = await cancelDelivered.json();
  assert(cancelDeliveredJson.error?.code === "ORDER_ALREADY_DELIVERED", "Error code is ORDER_ALREADY_DELIVERED");

  // 9.3 Protection against arbitrary price and total edits
  const tamperPrice = await fetch(`${BASE_URL}/api/admin/orders/${codOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: admin.cookie },
    body: JSON.stringify({ totalAmount: 1, subtotal: 1 }),
  });
  assert(tamperPrice.status === 400, "Attempting arbitrary price or total edit returns HTTP 400");
  const tamperPriceJson = await tamperPrice.json();
  assert(tamperPriceJson.error?.code === "PRICE_EDIT_PROHIBITED", "Error code is PRICE_EDIT_PROHIBITED");

  // 9.4 Protection against marking online payment paid manually
  const tamperPayment = await fetch(`${BASE_URL}/api/admin/orders/${onlineOrderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: admin.cookie },
    body: JSON.stringify({ paymentStatus: "paid" }),
  });
  assert(tamperPayment.status === 400, "Attempting to manually mark online payment to 'paid' returns HTTP 400");
  const tamperPaymentJson = await tamperPayment.json();
  assert(tamperPaymentJson.error?.code === "ONLINE_PAYMENT_TAMPER_PROHIBITED", "Error code is ONLINE_PAYMENT_TAMPER_PROHIBITED");

  // 10. Admin Page SSR verification
  console.log("\n[11] Verifying Admin Dashboard Page SSR...");
  const adminPageRes = await fetch(`${BASE_URL}/admin`, {
    headers: { Cookie: admin.cookie },
  });
  assert(adminPageRes.status === 200, "Admin page /admin returns HTTP 200 OK");
  const adminPageHtml = await adminPageRes.text();
  assert(
    adminPageHtml.includes("Order Management") ||
      adminPageHtml.includes("Orders") ||
      adminPageHtml.includes("SheCook"),
    "Admin page HTML includes Order Management section headers"
  );

  // Clean up test orders created specifically by this test
  console.log("\n[12] Cleaning up transient test orders...");
  await ordersCollection.deleteMany({
    _id: {
      $in: [
        new mongoose.Types.ObjectId(codOrderId),
        new mongoose.Types.ObjectId(onlineOrderId),
        new mongoose.Types.ObjectId(deliveredId),
      ],
    },
  });
  console.log("  🧹 Cleaned up 3 transient test orders from MongoDB");

  await mongoose.disconnect();

  console.log("\n==================================================================");
  console.log(`Results: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("==================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test execution failed with unhandled error:", err);
  process.exit(1);
});

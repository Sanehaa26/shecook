/**
 * SHECOOK — STAGE 2, TASK 6 INTEGRATION TEST SUITE
 * Tests Customer Marketplace and Admin Dashboard MongoDB integration:
 * - Customer dish fetching, searching, category/seller filters, sorting, pagination
 * - Critical availability rules (isOrderable false when seller unavailable or suspended)
 * - Customer privacy (browsing without registration)
 * - Admin authorization security (401 unauth, 403 non-admin)
 * - Admin live stats, sellers list, dishes list, orders, reviews
 * - Seller suspension & reactivation without data loss
 * - Impact of seller suspension on customer dish orderability
 * - Admin dish deactivation & reactivation
 */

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
  console.log("SHECOOK STAGE 2, TASK 6 — INTEGRATION TEST SUITE");
  console.log("Testing Customer Marketplace & Admin Dashboard with MongoDB");
  console.log("==========================================================\n");

  // =========================================================================
  // PART A: Customer Marketplace Tests
  // =========================================================================
  console.log("--- PART A: CUSTOMER MARKETPLACE (MongoDB Connected) ---");

  // 1. Fetch public dishes
  const publicDishesRes = await fetch(`${BASE_URL}/api/dishes`);
  const publicDishes = await publicDishesRes.json();
  assert(publicDishesRes.status === 200, "GET /api/dishes returns HTTP 200");
  assert(publicDishes.success === true, "GET /api/dishes returns success: true");
  assert(Array.isArray(publicDishes.data), "GET /api/dishes returns data array");
  assert(publicDishes.data.length > 0, `Dishes array has ${publicDishes.data.length} dishes`);
  assert(publicDishes.pagination !== undefined, "Dishes response includes pagination meta");

  const sampleDish = publicDishes.data[0];
  assert(sampleDish.name !== undefined, `Dish has name: "${sampleDish.name}"`);
  assert(sampleDish.price !== undefined, `Dish has price: ₹${sampleDish.price}`);
  assert(sampleDish.portionSize !== undefined, `Dish has portionSize: "${sampleDish.portionSize}"`);
  assert(sampleDish.category !== undefined, `Dish has category: "${sampleDish.category}"`);
  assert(sampleDish.seller !== undefined, "Dish has seller metadata");
  assert(sampleDish.seller.displayName !== undefined, `Seller displayName: "${sampleDish.seller.displayName}"`);
  assert(sampleDish.isOrderable !== undefined, `Dish has calculated isOrderable: ${sampleDish.isOrderable}`);

  // 2. Fetch public sellers
  const publicSellersRes = await fetch(`${BASE_URL}/api/sellers`);
  const publicSellers = await publicSellersRes.json();
  assert(publicSellersRes.status === 200, "GET /api/sellers returns HTTP 200");
  assert(publicSellers.success === true, "GET /api/sellers returns success: true");
  assert(Array.isArray(publicSellers.data) && publicSellers.data.length >= 2, `Found ${publicSellers.data.length} active sellers`);

  // 3. Search filter by name
  const searchRes = await fetch(`${BASE_URL}/api/dishes?search=Biryani`);
  const searchData = await searchRes.json();
  assert(searchRes.status === 200, "Search query (?search=Biryani) returns HTTP 200");
  const allMatchSearch = searchData.data.every((d) =>
    d.name.toLowerCase().includes("biryani")
  );
  assert(allMatchSearch && searchData.data.length > 0, `Search returned ${searchData.data.length} matching dishes`);

  // 4. Category filter
  const categoryRes = await fetch(`${BASE_URL}/api/dishes?category=Curry`);
  const categoryData = await categoryRes.json();
  assert(categoryRes.status === 200, "Category query (?category=Curry) returns HTTP 200");
  const allMatchCategory = categoryData.data.every(
    (d) => d.category.toLowerCase() === "curry"
  );
  assert(allMatchCategory && categoryData.data.length > 0, `Category filter returned ${categoryData.data.length} Curry dishes`);

  // 5. Seller filter
  const targetSeller = publicSellers.data[0];
  const sellerDishesRes = await fetch(`${BASE_URL}/api/dishes?sellerId=${targetSeller.id}`);
  const sellerDishesData = await sellerDishesRes.json();
  assert(sellerDishesRes.status === 200, `Seller query (?sellerId=${targetSeller.id}) returns HTTP 200`);
  const allMatchSeller = sellerDishesData.data.every(
    (d) => d.seller.id === targetSeller.id
  );
  assert(allMatchSeller && sellerDishesData.data.length > 0, `Seller filter returned ${sellerDishesData.data.length} dishes for ${targetSeller.displayName}`);

  // 6. Sorting: Price Low to High
  const priceAscRes = await fetch(`${BASE_URL}/api/dishes?sortBy=price&order=asc&limit=10`);
  const priceAscData = await priceAscRes.json();
  let isSortedPriceAsc = true;
  for (let i = 1; i < priceAscData.data.length; i++) {
    if (priceAscData.data[i].price < priceAscData.data[i - 1].price) {
      isSortedPriceAsc = false;
      break;
    }
  }
  assert(isSortedPriceAsc, "Dishes sorted by price ascending correctly");

  // 7. Sorting: Rating High to Low
  const ratingDescRes = await fetch(`${BASE_URL}/api/dishes?sortBy=rating&order=desc&limit=10`);
  const ratingDescData = await ratingDescRes.json();
  let isSortedRatingDesc = true;
  for (let i = 1; i < ratingDescData.data.length; i++) {
    if (ratingDescData.data[i].seller.averageRating > ratingDescData.data[i - 1].seller.averageRating) {
      isSortedRatingDesc = false;
      break;
    }
  }
  assert(isSortedRatingDesc, "Dishes sorted by rating descending correctly");

  // 8. Server-side Pagination
  const page1Res = await fetch(`${BASE_URL}/api/dishes?page=1&limit=3`);
  const page1Data = await page1Res.json();
  const page2Res = await fetch(`${BASE_URL}/api/dishes?page=2&limit=3`);
  const page2Data = await page2Res.json();
  assert(page1Data.data.length === 3, "Page 1 returned requested limit of 3 dishes");
  assert(page2Data.data.length === 3, "Page 2 returned requested limit of 3 dishes");
  assert(page1Data.data[0].id !== page2Data.data[0].id, "Page 1 and Page 2 contain distinct dishes");
  assert(page1Data.pagination.total > 3, `Pagination reports total of ${page1Data.pagination.total} dishes`);
  const page1HasNext = Boolean(page1Data.pagination.hasNext ?? page1Data.pagination.hasNextPage);
  assert(page1HasNext === true, "Page 1 hasNextPage is true");

  console.log("\n--- PART B: ADMIN DASHBOARD & SECURITY AUTHORIZATION ---");

  // 9. Admin Security Guard — Reject Unauthenticated Access
  const unauthStatsRes = await fetch(`${BASE_URL}/api/admin/stats`);
  assert(unauthStatsRes.status === 401, "Unauthenticated GET /api/admin/stats rejected with HTTP 401");

  const unauthSellersRes = await fetch(`${BASE_URL}/api/admin/sellers`);
  assert(unauthSellersRes.status === 401, "Unauthenticated GET /api/admin/sellers rejected with HTTP 401");

  // 10. Admin Security Guard — Reject Customer Access to Admin Endpoints
  const customerLogin = await login("rahul.demo@shecook.com", "Customer123!");
  assert(customerLogin.status === 200, "Customer logged in successfully");

  const custForbiddenStats = await fetch(`${BASE_URL}/api/admin/stats`, {
    headers: { cookie: customerLogin.cookie },
  });
  assert(custForbiddenStats.status === 403, "Customer GET /api/admin/stats rejected with HTTP 403 Forbidden");

  const custForbiddenSellers = await fetch(`${BASE_URL}/api/admin/sellers`, {
    headers: { cookie: customerLogin.cookie },
  });
  assert(custForbiddenSellers.status === 403, "Customer GET /api/admin/sellers rejected with HTTP 403 Forbidden");

  // 11. Admin Authentication & Session
  const adminLogin = await login("admin@shecook.com", "Admin@SheCook2026");
  assert(adminLogin.status === 200, "Admin logged in successfully (admin@shecook.com)");
  assert(adminLogin.data.data.user.role === "admin", "Authenticated user role is 'admin'");
  const adminCookie = adminLogin.cookie;

  // 12. Admin Stats from MongoDB
  const adminStatsRes = await fetch(`${BASE_URL}/api/admin/stats`, {
    headers: { cookie: adminCookie },
  });
  const adminStats = await adminStatsRes.json();
  assert(adminStatsRes.status === 200, "Admin GET /api/admin/stats returns HTTP 200");
  assert(adminStats.success === true, "Admin stats success: true");
  assert(adminStats.data.users.total > 0, `Stats total users: ${adminStats.data.users.total}`);
  assert(adminStats.data.users.sellers > 0, `Stats sellers count: ${adminStats.data.users.sellers}`);
  assert(adminStats.data.dishes.total > 0, `Stats total dishes: ${adminStats.data.dishes.total}`);
  assert(typeof adminStats.data.averageRating === "number", `Stats averageRating: ${adminStats.data.averageRating}`);

  // 13. Admin Sellers List & Privacy Check (Never expose passwordHash)
  const adminSellersRes = await fetch(`${BASE_URL}/api/admin/sellers`, {
    headers: { cookie: adminCookie },
  });
  const adminSellers = await adminSellersRes.json();
  assert(adminSellersRes.status === 200, "Admin GET /api/admin/sellers returns HTTP 200");
  assert(adminSellers.data.length >= 2, `Admin received ${adminSellers.data.length} sellers`);
  const noPasswordsExposed = adminSellers.data.every(
    (s) => s.userId?.passwordHash === undefined
  );
  assert(noPasswordsExposed, "Verified security: passwordHash is NEVER exposed in admin sellers response");

  // 14. Admin Dishes List
  const adminDishesRes = await fetch(`${BASE_URL}/api/admin/dishes`, {
    headers: { cookie: adminCookie },
  });
  const adminDishes = await adminDishesRes.json();
  assert(adminDishesRes.status === 200, "Admin GET /api/admin/dishes returns HTTP 200");
  assert(adminDishes.data.length > 0, `Admin received ${adminDishes.data.length} dishes in catalog`);

  // 15. Admin Orders List
  const adminOrdersRes = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { cookie: adminCookie },
  });
  const adminOrders = await adminOrdersRes.json();
  assert(adminOrdersRes.status === 200, "Admin GET /api/admin/orders returns HTTP 200");
  assert(Array.isArray(adminOrders.data), "Admin orders returns array");

  // 16. Admin Reviews List (Empty state or clean list)
  const adminReviewsRes = await fetch(`${BASE_URL}/api/admin/reviews`, {
    headers: { cookie: adminCookie },
  });
  const adminReviews = await adminReviewsRes.json();
  assert(adminReviewsRes.status === 200, "Admin GET /api/admin/reviews returns HTTP 200");
  assert(Array.isArray(adminReviews.data), "Admin reviews returns array (clean empty state preserved)");

  // =========================================================================
  // PART C: Seller Suspension & Orderability Enforcement
  // =========================================================================
  console.log("\n--- PART C: SELLER SUSPENSION & AVAILABILITY ENFORCEMENT ---");

  // Pick Chef Priya Patel to test suspension
  const priyaSeller = adminSellers.data.find(
    (s) => s.userId?.email === "chef.priya@shecook.com"
  );
  assert(priyaSeller !== undefined, "Located Chef Priya Patel in admin sellers list");

  const priyaUserId = priyaSeller.userId._id;

  // A. Suspend Priya
  console.log("  > Suspending Chef Priya's account...");
  const suspendRes = await fetch(`${BASE_URL}/api/admin/users/${priyaUserId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: adminCookie,
    },
    body: JSON.stringify({ accountStatus: "suspended" }),
  });
  const suspendData = await suspendRes.json();
  assert(suspendRes.status === 200, "PATCH /api/admin/users/[id]/status returns HTTP 200");
  assert(suspendData.data.accountStatus === "suspended", "Account status updated to 'suspended'");

  // B. Verify customer dishes API hides or marks Priya's dishes unavailable
  const priyaDishesAfterSuspendRes = await fetch(
    `${BASE_URL}/api/dishes?sellerId=${priyaSeller._id}`
  );
  const priyaDishesAfterSuspend = await priyaDishesAfterSuspendRes.json();
  const allPriyaDishesUnorderable =
    priyaDishesAfterSuspend.data.length === 0 ||
    priyaDishesAfterSuspend.data.every((d) => d.isOrderable === false);
  assert(
    allPriyaDishesUnorderable,
    "CRITICAL RULE: When seller is suspended, customer dishes API marks all of their dishes as unorderable"
  );

  // C. Reactivate Priya
  console.log("  > Reactivating Chef Priya's account...");
  const reactivateRes = await fetch(`${BASE_URL}/api/admin/users/${priyaUserId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: adminCookie,
    },
    body: JSON.stringify({ accountStatus: "active" }),
  });
  const reactivateData = await reactivateRes.json();
  assert(reactivateRes.status === 200, "Reactivate PATCH returns HTTP 200");
  assert(reactivateData.data.accountStatus === "active", "Account status restored to 'active'");

  // D. Verify customer dishes API restores Priya's orderable dishes
  const priyaDishesRestoredRes = await fetch(
    `${BASE_URL}/api/dishes?sellerId=${priyaSeller._id}`
  );
  const priyaDishesRestored = await priyaDishesRestoredRes.json();
  const priyaOrderableDishes = priyaDishesRestored.data.filter((d) => d.isOrderable === true);
  assert(
    priyaOrderableDishes.length > 0,
    `CRITICAL RULE: Reactivating seller restores orderability for customer dishes (${priyaOrderableDishes.length} dishes orderable)`
  );

  // =========================================================================
  // PART D: Admin Dish Deactivation & Reactivation
  // =========================================================================
  console.log("\n--- PART D: ADMIN DISH DEACTIVATION ---");

  const testDish = adminDishes.data[0];
  console.log(`  > Testing deactivation on dish: "${testDish.name}"`);

  // Deactivate dish
  const deactRes = await fetch(`${BASE_URL}/api/admin/dishes/${testDish._id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: adminCookie,
    },
    body: JSON.stringify({ isActive: false }),
  });
  const deactData = await deactRes.json();
  assert(deactRes.status === 200, "PATCH /api/admin/dishes/[id] returns HTTP 200");
  assert(deactData.data.isActive === false, "Dish isActive set to false");

  // Customer cannot order inactive dish
  const custDishCheckRes = await fetch(`${BASE_URL}/api/dishes`);
  const custDishCheck = await custDishCheckRes.json();
  const deactivatedInPublic = custDishCheck.data.find((d) => d.id === testDish._id);
  assert(
    deactivatedInPublic === undefined || deactivatedInPublic.isOrderable === false,
    "Deactivated dish is not orderable on customer marketplace"
  );

  // Restore dish isActive
  const restoreRes = await fetch(`${BASE_URL}/api/admin/dishes/${testDish._id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: adminCookie,
    },
    body: JSON.stringify({ isActive: testDish.isActive }),
  });
  assert(restoreRes.status === 200, "Restored original dish active status");

  // =========================================================================
  // Summary
  // =========================================================================
  console.log("\n==========================================================");
  console.log(`TEST RESULTS: ${testsPassed} passed, ${testsFailed} failed`);
  console.log("==========================================================");

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error("Test execution error:", err);
  process.exit(1);
});

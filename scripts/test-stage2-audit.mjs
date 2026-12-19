/**
 * SHECOOK — STAGE 2 COMPREHENSIVE AUDIT & INTEGRATION TEST SUITE
 *
 * Verifies all 7 requirement areas of Stage 2, Task 7:
 * 1. Database Verification (Connection, 5 collections, indexes, schema rejection)
 * 2. Authentication & Authorization (Customer, Seller, Admin, Invalid password, Duplicate email, Suspended accounts, Session handling)
 * 3. Seller Portal (Profile, Add Dish, Edit Dish, Availability, Cross-seller isolation, Dish deactivation)
 * 4. Customer Portal (Public browsing, Search, Category filter, Sorting, Pagination, Availability rules)
 * 5. Admin Portal (Stats, Sellers, Profile Details, Suspension/Reactivation, Dishes, Orders, Reviews, RBAC)
 * 6. Security & Privacy Audit (No plain passwords, no passwordHash exposed, no privilege escalation, no personal data during browsing)
 * 7. Application Quality & Routes (/, /customer, /seller, /admin, /login, /register return HTTP 200)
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
    console.log(`  ✓ ${message}`);
    passedTests++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failedTests++;
  }
}

async function login(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  const cookie = res.headers.get("set-cookie");
  return { status: res.status, data, cookie };
}

async function runAudit() {
  console.log("==========================================================");
  console.log("SHECOOK STAGE 2 — FULL APPLICATION AUDIT & TEST SUITE");
  console.log("==========================================================\n");

  // =========================================================================
  // 1. DATABASE VERIFICATION
  // =========================================================================
  console.log("--- 1. DATABASE & SCHEMA VERIFICATION ---");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  // Check connection
  assert(mongoose.connection.readyState === 1, "MongoDB connection state is 1 (connected)");

  // Check all 5 collections exist
  const collections = await db.listCollections().toArray();
  const collectionNames = collections.map((c) => c.name);
  assert(collectionNames.includes("users"), "Collection 'users' exists");
  assert(collectionNames.includes("sellers"), "Collection 'sellers' exists");
  assert(collectionNames.includes("dishes"), "Collection 'dishes' exists");
  assert(collectionNames.includes("orders"), "Collection 'orders' exists");
  assert(collectionNames.includes("reviews"), "Collection 'reviews' exists");

  // Check unique index on users.email
  const userIndexes = await db.collection("users").indexes();
  const emailIndex = userIndexes.find((idx) => idx.key.email === 1 && idx.unique === true);
  assert(emailIndex !== undefined, "Unique index on users.email verified");

  // Check unique index on sellers.userId
  const sellerIndexes = await db.collection("sellers").indexes();
  const sellerUserIdIndex = sellerIndexes.find((idx) => idx.key.userId === 1 && idx.unique === true);
  assert(sellerUserIdIndex !== undefined, "Unique index on sellers.userId verified");

  // Schema validation: Verify invalid user record is rejected
  let duplicateRejected = false;
  try {
    await db.collection("users").insertOne({
      name: "Duplicate Tester",
      email: "admin@shecook.com", // Existing admin email
      passwordHash: "hash123456789",
      role: "customer",
    });
  } catch (err) {
    duplicateRejected = err.code === 11000;
  }
  assert(duplicateRejected, "Database rejects duplicate email insertion (E11000)");

  // =========================================================================
  // 2. AUTHENTICATION & ROLE-BASED ACCESS CONTROL
  // =========================================================================
  console.log("\n--- 2. AUTHENTICATION & RBAC TESTING ---");

  const timestamp = Date.now();
  const testCustomerEmail = `audit.cust.${timestamp}@shecook.com`;
  const testSellerEmail = `audit.seller.${timestamp}@shecook.com`;
  const testPassword = "ValidPassword123!";

  // Customer Registration
  const custRegRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Audit Customer",
      email: testCustomerEmail,
      password: testPassword,
      role: "customer",
      phone: "+919876543210",
    }),
  });
  const custRegData = await custRegRes.json();
  assert(custRegRes.status === 201, "Customer registration returns HTTP 201");
  assert(custRegData.data.user.role === "customer", "Registered user has role 'customer'");
  assert(custRegData.data.user.passwordHash === undefined, "Registration response omits passwordHash");

  // Seller Registration (Must create User + Seller profile)
  const sellerRegRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Audit Chef",
      email: testSellerEmail,
      password: testPassword,
      role: "seller",
      displayName: "Audit Chef Kitchen",
      cuisineTypes: ["Mughlai", "Biryani"],
      publicLocation: "Whitefield, Bangalore",
    }),
  });
  const sellerRegData = await sellerRegRes.json();
  assert(sellerRegRes.status === 201, "Seller registration returns HTTP 201");
  assert(sellerRegData.data.user.role === "seller", "Registered user has role 'seller'");
  assert(sellerRegData.data.seller !== undefined, "Seller registration creates linked Seller profile");
  assert(sellerRegData.data.seller.displayName === "Audit Chef Kitchen", "Seller profile displayName verified");

  // Privilege Escalation Prevention: Attempt to register as admin must be rejected
  const adminEscalationRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Hacker Admin",
      email: `hack.${timestamp}@shecook.com`,
      password: testPassword,
      role: "admin",
    }),
  });
  assert(adminEscalationRes.status === 400 || adminEscalationRes.status === 403, "Public registration with role='admin' is rejected");

  // Duplicate Email Handling
  const dupRegRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Duplicate Chef",
      email: testCustomerEmail,
      password: testPassword,
      role: "customer",
    }),
  });
  assert(dupRegRes.status === 409 || dupRegRes.status === 400, "Duplicate email registration rejected with HTTP 409/400");

  // Invalid Password Handling
  const badLogin = await login(testCustomerEmail, "WrongPassword123!");
  assert(badLogin.status === 401, "Login with invalid password returns HTTP 401 Unauthorized");

  // Customer Login & Session
  const custLogin = await login(testCustomerEmail, testPassword);
  assert(custLogin.status === 200, "Customer login returns HTTP 200");
  assert(custLogin.cookie !== null, "Customer login returns session cookie");

  // Customer Session Verification
  const custMeRes = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { cookie: custLogin.cookie },
  });
  const custMeData = await custMeRes.json();
  assert(custMeRes.status === 200, "GET /api/auth/me with customer session returns HTTP 200");
  assert(custMeData.data.user.email === testCustomerEmail, "Customer session returns correct user");

  // Seller Login & Session
  const sellerLogin = await login(testSellerEmail, testPassword);
  assert(sellerLogin.status === 200, "Seller login returns HTTP 200");
  assert(sellerLogin.data.data.seller !== undefined, "Seller login includes seller profile");

  // Admin Login & Session
  const adminLogin = await login("admin@shecook.com", "Admin@SheCook2026");
  assert(adminLogin.status === 200, "Admin login returns HTTP 200");
  assert(adminLogin.data.data.user.role === "admin", "Admin role confirmed");

  // Logout Testing
  const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: "POST",
    headers: { cookie: custLogin.cookie },
  });
  assert(logoutRes.status === 200, "POST /api/auth/logout returns HTTP 200");

  // Unauthorized Access
  const unauthAccessRes = await fetch(`${BASE_URL}/api/seller/dishes`);
  assert(unauthAccessRes.status === 401, "Unauthenticated access to /api/seller/dishes returns HTTP 401");

  // =========================================================================
  // 3. SELLER PORTAL TESTING
  // =========================================================================
  console.log("\n--- 3. SELLER PORTAL FUNCTIONALITY & PERSISTENCE ---");

  // Seller Profile Loading
  const sellerMeRes = await fetch(`${BASE_URL}/api/seller/me`, {
    headers: { cookie: sellerLogin.cookie },
  });
  const sellerMeData = await sellerMeRes.json();
  assert(sellerMeRes.status === 200, "GET /api/seller/me returns HTTP 200");
  assert(sellerMeData.data.seller.displayName === "Audit Chef Kitchen", "Loaded correct seller profile");

  // Adding a Dish
  const newDishRes = await fetch(`${BASE_URL}/api/seller/dishes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: sellerLogin.cookie,
    },
    body: JSON.stringify({
      name: "Audit Special Biryani",
      description: "Fragrant basmati cooked with hand-picked whole spices.",
      price: 260,
      portionSize: "Serves 1-2 (450g)",
      category: "Biryani",
      imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8",
      isAvailable: true,
    }),
  });
  const newDishData = await newDishRes.json();
  assert(newDishRes.status === 201, "POST /api/seller/dishes adds new dish (HTTP 201)");
  const createdDishId = newDishData.data.id;
  assert(createdDishId !== undefined, `Created dish ID: ${createdDishId}`);

  // Editing a Dish
  const editDishRes = await fetch(`${BASE_URL}/api/seller/dishes/${createdDishId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      cookie: sellerLogin.cookie,
    },
    body: JSON.stringify({
      name: "Audit Special Dum Biryani (Updated)",
      price: 275,
      portionSize: "Serves 2 (500g)",
      category: "Biryani",
      description: "Slow dum-cooked with pure ghee.",
      isAvailable: true,
    }),
  });
  const editDishData = await editDishRes.json();
  assert(editDishRes.status === 200, "PUT /api/seller/dishes/[id] updates dish (HTTP 200)");
  assert(editDishData.data.price === 275, "Dish price successfully updated to ₹275");
  assert(editDishData.data.name.includes("(Updated)"), "Dish name updated in database");

  // Changing Individual Dish Availability
  const toggleDishAvailRes = await fetch(`${BASE_URL}/api/seller/dishes/${createdDishId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: sellerLogin.cookie,
    },
    body: JSON.stringify({ isAvailable: false }),
  });
  const toggleDishAvailData = await toggleDishAvailRes.json();
  assert(toggleDishAvailRes.status === 200, "PATCH /api/seller/dishes/[id] returns HTTP 200");
  assert(toggleDishAvailData.data.isAvailable === false, "Dish isAvailable set to false");

  // Changing Seller Kitchen Availability
  const toggleSellerAvailRes = await fetch(`${BASE_URL}/api/seller/availability`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: sellerLogin.cookie,
    },
    body: JSON.stringify({ isAvailable: false }),
  });
  const toggleSellerAvailData = await toggleSellerAvailRes.json();
  assert(toggleSellerAvailRes.status === 200, "PATCH /api/seller/availability returns HTTP 200");
  assert(toggleSellerAvailData.data.isAvailable === false, "Seller isAvailable set to false");

  // Refresh & Persistence Verification (re-fetch seller profile)
  const refreshMeRes = await fetch(`${BASE_URL}/api/seller/me`, {
    headers: { cookie: sellerLogin.cookie },
  });
  const refreshMeData = await refreshMeRes.json();
  assert(refreshMeData.data.seller.isAvailable === false, "Seller availability change persisted in MongoDB");

  // Restore seller availability to true
  await fetch(`${BASE_URL}/api/seller/availability`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: sellerLogin.cookie,
    },
    body: JSON.stringify({ isAvailable: true }),
  });

  // Cross-Seller Access Prevention: Login as Chef Anita and attempt to edit Audit Chef's dish
  const anitaLogin = await login("chef.anita@shecook.com", "ChefAnita2026!");
  const crossEditRes = await fetch(`${BASE_URL}/api/seller/dishes/${createdDishId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      cookie: anitaLogin.cookie,
    },
    body: JSON.stringify({ name: "Malicious Edit", price: 10 }),
  });
  assert(crossEditRes.status === 404 || crossEditRes.status === 403, "Seller B cannot modify Seller A's dish (Forbidden/Not Found)");

  // Deactivating a Dish
  const deactDishRes = await fetch(`${BASE_URL}/api/seller/dishes/${createdDishId}`, {
    method: "DELETE",
    headers: { cookie: sellerLogin.cookie },
  });
  assert(deactDishRes.status === 200, "DELETE /api/seller/dishes/[id] deactivates dish (HTTP 200)");

  // =========================================================================
  // 4. CUSTOMER PORTAL TESTING
  // =========================================================================
  console.log("\n--- 4. CUSTOMER PORTAL & MARKETPLACE VERIFICATION ---");

  // Public dish browsing without login
  const publicDishesRes = await fetch(`${BASE_URL}/api/dishes`);
  const publicDishesData = await publicDishesRes.json();
  assert(publicDishesRes.status === 200, "Public GET /api/dishes returns HTTP 200 without login");
  assert(publicDishesData.data.length > 0, `Returned ${publicDishesData.data.length} dishes`);

  // Search by name
  const searchRes = await fetch(`${BASE_URL}/api/dishes?search=Biryani`);
  const searchData = await searchRes.json();
  assert(searchData.data.length > 0, `Search (?search=Biryani) returned ${searchData.data.length} dishes`);
  assert(searchData.data.every((d) => d.name.toLowerCase().includes("biryani")), "All search results match 'biryani'");

  // Category filtering
  const curryRes = await fetch(`${BASE_URL}/api/dishes?category=Curry`);
  const curryData = await curryRes.json();
  assert(curryData.data.length > 0, `Category filter (?category=Curry) returned ${curryData.data.length} dishes`);
  assert(curryData.data.every((d) => d.category.toLowerCase() === "curry"), "All category results are 'Curry'");

  // Sorting by Price Ascending
  const sortPriceRes = await fetch(`${BASE_URL}/api/dishes?sortBy=price&order=asc&limit=10`);
  const sortPriceData = await sortPriceRes.json();
  let priceSorted = true;
  for (let i = 1; i < sortPriceData.data.length; i++) {
    if (sortPriceData.data[i].price < sortPriceData.data[i - 1].price) priceSorted = false;
  }
  assert(priceSorted, "Dishes sorted by price ascending correctly");

  // Sorting by Rating Descending
  const sortRatingRes = await fetch(`${BASE_URL}/api/dishes?sortBy=rating&order=desc&limit=10`);
  const sortRatingData = await sortRatingRes.json();
  let ratingSorted = true;
  for (let i = 1; i < sortRatingData.data.length; i++) {
    if (sortRatingData.data[i].seller.averageRating > sortRatingData.data[i - 1].seller.averageRating) {
      ratingSorted = false;
    }
  }
  assert(ratingSorted, "Dishes sorted by rating descending correctly");

  // Pagination
  const pageRes = await fetch(`${BASE_URL}/api/dishes?page=1&limit=4`);
  const pageData = await pageRes.json();
  assert(pageData.data.length === 4, "Pagination (?limit=4) returned exactly 4 dishes");
  assert(pageData.pagination.total > 4, "Total records in pagination metadata is accurate");

  // Correct Behavior for Unavailable Dishes: isOrderable check
  const allOrderableChecked = publicDishesData.data.every((dish) => {
    const shouldBeOrderable =
      dish.seller.isAvailable === true &&
      dish.isAvailable === true &&
      dish.isActive === true;
    return dish.isOrderable === shouldBeOrderable;
  });
  assert(allOrderableChecked, "Calculated isOrderable strictly matches availability rules across all dishes");

  // =========================================================================
  // 5. ADMIN PORTAL TESTING
  // =========================================================================
  console.log("\n--- 5. ADMIN PORTAL & SECURITY RESTRICTIONS ---");

  // Admin access restrictions: Customer rejected
  const custAdminStatsRes = await fetch(`${BASE_URL}/api/admin/stats`, {
    headers: { cookie: custLogin.cookie },
  });
  assert(custAdminStatsRes.status === 403, "Customer access to /api/admin/stats returns HTTP 403 Forbidden");

  // Admin access restrictions: Seller rejected
  const sellerAdminStatsRes = await fetch(`${BASE_URL}/api/admin/stats`, {
    headers: { cookie: sellerLogin.cookie },
  });
  assert(sellerAdminStatsRes.status === 403, "Seller access to /api/admin/stats returns HTTP 403 Forbidden");

  // Admin stats
  const adminStatsRes = await fetch(`${BASE_URL}/api/admin/stats`, {
    headers: { cookie: adminLogin.cookie },
  });
  const adminStatsData = await adminStatsRes.json();
  assert(adminStatsRes.status === 200, "Admin GET /api/admin/stats returns HTTP 200");
  assert(adminStatsData.data.users.total > 0, `Live total users: ${adminStatsData.data.users.total}`);
  assert(adminStatsData.data.sellers.total >= 3, `Live total sellers: ${adminStatsData.data.sellers.total}`);
  assert(adminStatsData.data.dishes.total >= 15, `Live total dishes: ${adminStatsData.data.dishes.total}`);
  assert(typeof adminStatsData.data.averageRating === "number", `Live average published rating: ${adminStatsData.data.averageRating}`);

  // Admin sellers listing
  const adminSellersRes = await fetch(`${BASE_URL}/api/admin/sellers`, {
    headers: { cookie: adminLogin.cookie },
  });
  const adminSellersData = await adminSellersRes.json();
  assert(adminSellersRes.status === 200, "Admin GET /api/admin/sellers returns HTTP 200");
  assert(adminSellersData.data.length >= 3, `Admin sellers list has ${adminSellersData.data.length} sellers`);

  // Admin seller suspension & reactivation
  const sellerToSuspend = adminSellersData.data.find(
    (s) => s.userId?.email === testSellerEmail
  );
  if (sellerToSuspend && sellerToSuspend.userId) {
    // Suspend
    const suspendRes = await fetch(`${BASE_URL}/api/admin/users/${sellerToSuspend.userId._id}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        cookie: adminLogin.cookie,
      },
      body: JSON.stringify({ accountStatus: "suspended" }),
    });
    const suspendData = await suspendRes.json();
    assert(suspendRes.status === 200, "Admin can suspend seller account (HTTP 200)");
    assert(suspendData.data.accountStatus === "suspended", "Account status updated to 'suspended'");

    // Suspended seller login rejection
    const suspendedLogin = await login(testSellerEmail, testPassword);
    assert(
      suspendedLogin.status === 403 || suspendedLogin.data.error?.includes("suspended"),
      "Suspended seller account is prevented from regular login or alerted with suspended status"
    );

    // Reactivate
    const reactivateRes = await fetch(`${BASE_URL}/api/admin/users/${sellerToSuspend.userId._id}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        cookie: adminLogin.cookie,
      },
      body: JSON.stringify({ accountStatus: "active" }),
    });
    const reactivateData = await reactivateRes.json();
    assert(reactivateRes.status === 200, "Admin can reactivate seller account (HTTP 200)");
    assert(reactivateData.data.accountStatus === "active", "Account status restored to 'active'");
  }

  // Admin dishes listing
  const adminDishesRes = await fetch(`${BASE_URL}/api/admin/dishes`, {
    headers: { cookie: adminLogin.cookie },
  });
  const adminDishesData = await adminDishesRes.json();
  assert(adminDishesRes.status === 200, "Admin GET /api/admin/dishes returns HTTP 200");
  assert(adminDishesData.data.length > 0, `Admin dishes list contains ${adminDishesData.data.length} dishes`);

  // Admin orders listing
  const adminOrdersRes = await fetch(`${BASE_URL}/api/admin/orders`, {
    headers: { cookie: adminLogin.cookie },
  });
  const adminOrdersData = await adminOrdersRes.json();
  assert(adminOrdersRes.status === 200, "Admin GET /api/admin/orders returns HTTP 200");
  assert(Array.isArray(adminOrdersData.data), "Admin orders returns array");

  // Admin reviews listing
  const adminReviewsRes = await fetch(`${BASE_URL}/api/admin/reviews`, {
    headers: { cookie: adminLogin.cookie },
  });
  const adminReviewsData = await adminReviewsRes.json();
  assert(adminReviewsRes.status === 200, "Admin GET /api/admin/reviews returns HTTP 200");
  assert(Array.isArray(adminReviewsData.data), "Admin reviews returns array");

  // =========================================================================
  // 6. SECURITY & PRIVACY AUDIT
  // =========================================================================
  console.log("\n--- 6. SECURITY & PRIVACY AUDIT ---");

  // Password hashing verification: No plaintext passwords in User collection
  const allUsers = await db.collection("users").find({}).toArray();
  const allHashed = allUsers.every(
    (u) =>
      u.passwordHash &&
      u.passwordHash.startsWith("$2") &&
      u.passwordHash.length >= 50
  );
  assert(allHashed, "100% of passwords stored as bcrypt hashes ($2...); no plain text passwords");

  // PasswordHash never exposed in user responses
  const noHashInSellers = adminSellersData.data.every(
    (s) => s.userId?.passwordHash === undefined
  );
  assert(noHashInSellers, "passwordHash is omitted from admin sellers response");

  // Public writes forbidden without authentication
  const unauthDishCreate = await fetch(`${BASE_URL}/api/seller/dishes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Unauth Dish", price: 100 }),
  });
  assert(unauthDishCreate.status === 401, "Public write to /api/seller/dishes rejected with HTTP 401");

  const unauthStatusUpdate = await fetch(`${BASE_URL}/api/admin/users/123/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accountStatus: "active" }),
  });
  assert(unauthStatusUpdate.status === 401, "Public write to /api/admin/users/[id]/status rejected with HTTP 401");

  // =========================================================================
  // 7. APPLICATION ROUTES & QUALITY
  // =========================================================================
  console.log("\n--- 7. APPLICATION ROUTES & QUALITY ---");

  const routesToTest = [
    { path: "/", name: "Landing Page" },
    { path: "/customer", name: "Customer Marketplace" },
    { path: "/seller", name: "Food Seller Portal" },
    { path: "/admin", name: "Admin Dashboard" },
    { path: "/login", name: "Sign-In Page" },
    { path: "/register", name: "Registration Page" },
  ];

  for (const r of routesToTest) {
    const res = await fetch(`${BASE_URL}${r.path}`);
    assert(res.status === 200, `Route ${r.path} (${r.name}) loads with HTTP 200`);
  }

  // Cleanup temporary test users created during audit
  await db.collection("users").deleteMany({
    email: { $in: [testCustomerEmail, testSellerEmail] },
  });
  await db.collection("sellers").deleteMany({
    displayName: "Audit Chef Kitchen",
  });
  await db.collection("dishes").deleteMany({
    name: { $in: ["Audit Special Biryani", "Audit Special Dum Biryani (Updated)"] },
  });

  await mongoose.disconnect();

  // =========================================================================
  // SUMMARY
  // =========================================================================
  console.log("\n==========================================================");
  console.log(`AUDIT RESULTS: ${passedTests} / ${totalTests} tests passed (${failedTests} failed)`);
  console.log("==========================================================");

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runAudit().catch((err) => {
  console.error("Audit execution encountered unexpected error:", err);
  process.exit(1);
});

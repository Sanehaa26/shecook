/**
 * SHECOOK STAGE 2 TASK 4 — Authentication & Role-Based Access Control Test Suite
 * Comprehensive automated verification for registration, login, session cookies,
 * RBAC authorization, cross-seller security boundaries, and suspended account handling.
 */

import mongoose from "mongoose";

const BASE_URL = "http://localhost:3000";
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shecook";

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passCount++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failCount++;
  }
}

// Helper to make fetch requests and track cookies across calls
class TestClient {
  constructor(name = "Client") {
    this.name = name;
    this.cookies = new Map();
  }

  setCookieFromHeader(setCookieHeader) {
    if (!setCookieHeader) return;
    const cookies = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : [setCookieHeader];
    for (const cookieStr of cookies) {
      const parts = cookieStr.split(";")[0].split("=");
      if (parts.length >= 2) {
        const key = parts[0].trim();
        const value = parts.slice(1).join("=").trim();
        this.cookies.set(key, value);
      }
    }
  }

  getCookieHeader() {
    const list = [];
    for (const [k, v] of this.cookies.entries()) {
      if (v) list.push(`${k}=${v}`);
    }
    return list.join("; ");
  }

  async request(path, options = {}) {
    const url = `${BASE_URL}${path}`;
    const headers = {
      Accept: "application/json",
      ...(options.headers || {}),
    };

    const cookieHeader = this.getCookieHeader();
    if (cookieHeader) {
      headers["Cookie"] = cookieHeader;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    // Save cookies from Set-Cookie headers
    const rawCookies =
      response.headers.getSetCookie?.() ||
      (response.headers.get("set-cookie")
        ? [response.headers.get("set-cookie")]
        : []);

    for (const cookieStr of rawCookies) {
      const parts = cookieStr.split(";")[0].split("=");
      if (parts.length >= 2) {
        const key = parts[0].trim();
        const value = parts.slice(1).join("=").trim();
        this.cookies.set(key, value);
      }
    }

    const data = await response.json().catch(() => null);
    return {
      status: response.status,
      data,
      headers: response.headers,
    };
  }
}

async function main() {
  console.log("=== SHECOOK AUTHENTICATION & RBAC TEST SUITE ===\n");

  // Step 1: Database Setup and Cleanup
  console.log("1. Preparing clean test state in MongoDB...");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  await db.collection("users").deleteMany({});
  await db.collection("sellers").deleteMany({});
  await db.collection("dishes").deleteMany({});
  console.log("   MongoDB collections cleared.\n");

  // Step 2: Test Admin Account Setup & Duplicate Prevention
  console.log("2. Testing Admin Account Setup...");
  {
    const client = new TestClient("Setup");
    // Call init endpoint to seed admin
    const res1 = await client.request("/api/admin/init", { method: "POST" });
    assert(res1.status === 201, "Initial admin creation returns HTTP 201");
    assert(res1.data.data.created === true, "Admin created flag is true");
    assert(res1.data.data.adminEmail === "admin@shecook.com", "Admin email matches configuration");

    // Call init again to verify duplicate prevention
    const res2 = await client.request("/api/admin/init", { method: "POST" });
    assert(res2.status === 200, "Second admin init returns HTTP 200 without error");
    assert(res2.data.data.created === false, "Does not recreate admin account");
    assert(res2.data.data.message.includes("already exists"), "Friendly duplicate notice returned");

    const adminCount = await db.collection("users").countDocuments({ role: "admin" });
    assert(adminCount === 1, "Exactly one admin document exists in database");
  }

  // Step 3: Test Customer Registration & Security Validation
  console.log("\n3. Testing Customer Registration...");
  const customerClient = new TestClient("Customer");
  let customerUserId = "";
  {
    // A. Invalid inputs
    const resShortPass = await customerClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Rahul Sharma",
        email: "rahul@example.com",
        password: "123", // too short
        role: "customer",
      }),
    });
    assert(resShortPass.status === 400, "Short password returns HTTP 400");

    const resInvalidEmail = await customerClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Rahul Sharma",
        email: "not-an-email",
        password: "Password123!",
        role: "customer",
      }),
    });
    assert(resInvalidEmail.status === 400, "Invalid email returns HTTP 400");

    // B. Privilege escalation attempt: public user trying role: "admin"
    const resAdminEscalation = await customerClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Hacker User",
        email: "hacker@example.com",
        password: "Password123!",
        role: "admin",
      }),
    });
    assert(resAdminEscalation.status === 403, "Public admin registration blocked with HTTP 403");

    // C. Valid customer registration
    const resValid = await customerClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Rahul Sharma",
        email: "rahul.sharma@example.com",
        password: "SecurePassword123!",
        phone: "+919876500001",
        role: "customer",
      }),
    });
    assert(resValid.status === 201, "Valid customer registration returns HTTP 201");
    assert(resValid.data.data.user.role === "customer", "Created user role is 'customer'");
    assert(resValid.data.data.user.email === "rahul.sharma@example.com", "Created user email matches");
    assert(resValid.data.data.seller === undefined, "Customer has no seller profile");
    assert(!JSON.stringify(resValid.data).includes("passwordHash"), "Never exposes passwordHash");

    customerUserId = resValid.data.data.user.id;

    // Verify session cookie was set
    assert(customerClient.cookies.has("shecook_session"), "Session cookie was set on registration");

    // D. Duplicate email rejection
    const resDup = await customerClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Another Person",
        email: "rahul.sharma@example.com",
        password: "AnotherPassword123!",
        role: "customer",
      }),
    });
    assert(resDup.status === 409, "Duplicate email registration rejected with HTTP 409");
  }

  // Step 4: Test Food Seller Registration (Anita & Priya)
  console.log("\n4. Testing Food Seller Registration...");
  const sellerAClient = new TestClient("SellerAnita");
  const sellerBClient = new TestClient("SellerPriya");
  let sellerAId = "";
  let sellerBId = "";

  {
    // A. Seller without cuisine or location should fail validation
    const resIncompleteSeller = await sellerAClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Chef Anita",
        email: "chef.anita@example.com",
        password: "ChefPassword123!",
        role: "seller",
        // missing cuisine and publicLocation
      }),
    });
    assert(resIncompleteSeller.status === 400, "Seller registration without cuisine fails with HTTP 400");

    // B. Register Seller A (Anita)
    const resSellerA = await sellerAClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Chef Anita Sharma",
        email: "chef.anita@example.com",
        password: "ChefPassword123!",
        phone: "+919876500002",
        role: "seller",
        displayName: "Anita's Home Kitchen",
        cuisineTypes: ["North Indian", "Hyderabadi"],
        publicLocation: "Indiranagar, Bangalore",
        description: "Fresh homemade delicacies cooked with pure ghee.",
      }),
    });
    assert(resSellerA.status === 201, "Seller A registration returns HTTP 201");
    assert(resSellerA.data.data.user.role === "seller", "Seller A user role is 'seller'");
    assert(resSellerA.data.data.seller !== undefined, "Seller A profile was created and linked");
    assert(
      resSellerA.data.data.seller.displayName === "Anita's Home Kitchen",
      "Seller A displayName matches"
    );
    sellerAId = resSellerA.data.data.seller.id;

    // C. Register Seller B (Priya)
    const resSellerB = await sellerBClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Chef Priya Patel",
        email: "chef.priya@example.com",
        password: "ChefPassword456!",
        phone: "+919876500003",
        role: "seller",
        displayName: "Priya's Gujarati Rasoi",
        cuisineTypes: ["Gujarati", "Kathiyawadi"],
        publicLocation: "Koramangala, Bangalore",
      }),
    });
    assert(resSellerB.status === 201, "Seller B registration returns HTTP 201");
    sellerBId = resSellerB.data.data.seller.id;
    assert(Boolean(sellerBId), "Seller B ID is valid and non-empty");
  }

  // Step 5: Test Login, Logout, and Session Validation
  console.log("\n5. Testing Login, Logout, and Session Validation...");
  const loginClient = new TestClient("LoginTester");
  {
    // A. Invalid password
    const resBadPass = await loginClient.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "chef.anita@example.com",
        password: "WrongPassword!",
      }),
    });
    assert(resBadPass.status === 401, "Incorrect password returns HTTP 401");
    assert(resBadPass.data.error.message === "Invalid email or password.", "Generic error message returned");

    // B. Non-existent email
    const resBadEmail = await loginClient.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "nonexistent@example.com",
        password: "AnyPassword123!",
      }),
    });
    assert(resBadEmail.status === 401, "Nonexistent email returns HTTP 401");
    assert(resBadEmail.data.error.message === "Invalid email or password.", "Generic error prevents enumeration");

    // C. Successful login as Admin
    const adminClient = new TestClient("Admin");
    const resAdminLogin = await adminClient.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "admin@shecook.com",
        password: "Admin@SheCook2026",
      }),
    });
    assert(resAdminLogin.status === 200, "Admin login returns HTTP 200");
    assert(resAdminLogin.data.data.user.role === "admin", "Logged in user has role 'admin'");
    assert(adminClient.cookies.has("shecook_session"), "Admin session cookie set");

    // D. Session validation GET /api/auth/me
    const resMe = await adminClient.request("/api/auth/me");
    assert(resMe.status === 200, "GET /api/auth/me with session returns HTTP 200");
    assert(resMe.data.data.user.email === "admin@shecook.com", "Session verified correct user identity");

    // E. Logout POST /api/auth/logout
    const resLogout = await adminClient.request("/api/auth/logout", { method: "POST" });
    assert(resLogout.status === 200, "Logout returns HTTP 200");

    // Verify session is cleared after logout
    const resMeAfterLogout = await adminClient.request("/api/auth/me");
    assert(resMeAfterLogout.status === 401, "GET /api/auth/me after logout returns HTTP 401");
  }

  // Re-login Admin for subsequent tests
  const adminClient = new TestClient("Admin");
  await adminClient.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "admin@shecook.com",
      password: "Admin@SheCook2026",
    }),
  });

  // Step 6: Test Role-Based Authorization & Boundaries
  console.log("\n6. Testing Role-Based Authorization & Protected Routes...");
  {
    // A. Unauthenticated request to seller and admin endpoints
    const unauthClient = new TestClient("Unauthenticated");
    const resUnauthSeller = await unauthClient.request("/api/seller/me");
    assert(resUnauthSeller.status === 401, "Unauthenticated access to seller endpoint returns HTTP 401");

    const resUnauthAdmin = await unauthClient.request("/api/admin/stats");
    assert(resUnauthAdmin.status === 401, "Unauthenticated access to admin endpoint returns HTTP 401");

    // B. Customer trying to access Seller endpoint
    const resCustToSeller = await customerClient.request("/api/seller/me");
    assert(resCustToSeller.status === 403, "Customer accessing seller endpoint returns HTTP 403 Forbidden");

    // C. Customer trying to access Admin endpoint
    const resCustToAdmin = await customerClient.request("/api/admin/stats");
    assert(resCustToAdmin.status === 403, "Customer accessing admin endpoint returns HTTP 403 Forbidden");

    // D. Seller trying to access Admin endpoint
    const resSellerToAdmin = await sellerAClient.request("/api/admin/stats");
    assert(resSellerToAdmin.status === 403, "Seller accessing admin endpoint returns HTTP 403 Forbidden");

    // E. Seller accessing their own profile
    const resSellerMe = await sellerAClient.request("/api/seller/me");
    assert(resSellerMe.status === 200, "Seller accessing /api/seller/me returns HTTP 200");
    assert(resSellerMe.data.data.seller.displayName === "Anita's Home Kitchen", "Returns Anita's profile");

    // F. Admin accessing admin endpoints
    const resAdminStats = await adminClient.request("/api/admin/stats");
    assert(resAdminStats.status === 200, "Admin accessing /api/admin/stats returns HTTP 200");
    assert(resAdminStats.data.data.users.total >= 3, "Admin stats returns correct total users");

    const resAdminUsers = await adminClient.request("/api/admin/users");
    assert(resAdminUsers.status === 200, "Admin accessing /api/admin/users returns HTTP 200");
    assert(Array.isArray(resAdminUsers.data.data), "Admin users data is array");
    assert(!JSON.stringify(resAdminUsers.data).includes("passwordHash"), "Admin users never exposes passwordHash");
  }

  // Step 7: Test Cross-Seller Dish Protection & Availability
  console.log("\n7. Testing Cross-Seller Protection & Availability Updates...");
  let dishAnitaId = "";
  {
    // A. Seller A creates a dish
    const resCreateDish = await sellerAClient.request("/api/seller/dishes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Hyderabadi Chicken Biryani",
        description: "Dum cooked biryani with fragrant basmati rice.",
        price: 280,
        portionSize: "Serves 1-2 (500g)",
        category: "Biryani",
      }),
    });
    assert(resCreateDish.status === 201, "Seller A creates dish returns HTTP 201");
    dishAnitaId = resCreateDish.data.data.id;
    assert(resCreateDish.data.data.sellerId === sellerAId, "Dish is automatically bound to Seller A's ID");

    // B. Seller B attempts to modify Seller A's dish (Cross-seller write attack)
    const resCrossUpdate = await sellerBClient.request(`/api/seller/dishes/${dishAnitaId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Hacked Biryani By Priya",
        price: 10,
      }),
    });
    assert(resCrossUpdate.status === 403, "Seller B modifying Seller A's dish blocked with HTTP 403 Forbidden");

    // C. Seller B attempts to delete Seller A's dish (Cross-seller delete attack)
    const resCrossDelete = await sellerBClient.request(`/api/seller/dishes/${dishAnitaId}`, {
      method: "DELETE",
    });
    assert(resCrossDelete.status === 403, "Seller B deleting Seller A's dish blocked with HTTP 403 Forbidden");

    // D. Seller A updates their OWN dish
    const resOwnUpdate = await sellerAClient.request(`/api/seller/dishes/${dishAnitaId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        price: 295,
      }),
    });
    assert(resOwnUpdate.status === 200, "Seller A updates their own dish returns HTTP 200");
    assert(resOwnUpdate.data.data.price === 295, "Dish price successfully updated");

    // E. Seller updates their OWN availability
    const resAvail = await sellerAClient.request("/api/seller/availability", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: false }),
    });
    assert(resAvail.status === 200, "Seller updates availability returns HTTP 200");
    assert(resAvail.data.data.isAvailable === false, "Kitchen availability toggled to false");
  }

  // Step 8: Test Account Suspension & Revocation
  console.log("\n8. Testing Account Suspension & Access Revocation...");
  {
    // A. Admin cannot suspend themselves
    const adminUser = await db.collection("users").findOne({ role: "admin" });
    const resSelfSuspend = await adminClient.request(`/api/admin/users/${adminUser._id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountStatus: "suspended" }),
    });
    assert(resSelfSuspend.status === 400, "Admin suspending self blocked with HTTP 400");

    // B. Admin suspends Customer account
    const resSuspendCust = await adminClient.request(`/api/admin/users/${customerUserId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountStatus: "suspended" }),
    });
    assert(resSuspendCust.status === 200, "Admin suspends customer returns HTTP 200");
    assert(resSuspendCust.data.data.accountStatus === "suspended", "Account status updated to suspended");

    // C. Suspended customer attempts request with existing session cookie
    const resSuspendedMe = await customerClient.request("/api/auth/me");
    assert(resSuspendedMe.status === 403, "Suspended customer session rejected with HTTP 403");
    assert(resSuspendedMe.data.error.code === "ACCOUNT_SUSPENDED", "Error code is ACCOUNT_SUSPENDED");

    // D. Suspended customer attempts to log in
    const resSuspendedLogin = await customerClient.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "rahul.sharma@example.com",
        password: "SecurePassword123!",
      }),
    });
    assert(resSuspendedLogin.status === 403, "Suspended account login blocked with HTTP 403");

    // E. Admin reactivates Customer account
    const resReactivate = await adminClient.request(`/api/admin/users/${customerUserId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountStatus: "active" }),
    });
    assert(resReactivate.status === 200, "Admin reactivates customer returns HTTP 200");

    // F. Re-activated customer can log in again
    const resReactivatedLogin = await customerClient.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "rahul.sharma@example.com",
        password: "SecurePassword123!",
      }),
    });
    assert(resReactivatedLogin.status === 200, "Reactivated customer login succeeds with HTTP 200");
  }

  await mongoose.disconnect();

  console.log("\n=== TEST RUN SUMMARY ===");
  console.log(`Passed: ${passCount}`);
  console.log(`Failed: ${failCount}`);

  if (failCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

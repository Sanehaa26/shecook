/**
 * SHECOOK STAGE 2 TASK 5 — Seller Dashboard MongoDB Integration Test Suite
 * Automated verification of real MongoDB seller profile, dishes, availability,
 * orders, and strict cross-seller authorization isolation.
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

class TestClient {
  constructor(name = "Client") {
    this.name = name;
    this.cookies = new Map();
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

  async login(email, password) {
    return this.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  }
}

async function main() {
  console.log("=== SHECOOK STAGE 2 TASK 5: SELLER DASHBOARD MONGODB TEST SUITE ===\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const anitaClient = new TestClient("SellerAnita");
  const priyaClient = new TestClient("SellerPriya");

  // Step 1: Login as Seller A (Anita)
  console.log("1. Authenticating as Seller A (Chef Anita Sharma)...");
  {
    const loginRes = await anitaClient.login("chef.anita@shecook.com", "ChefAnita2026!");
    assert(loginRes.status === 200, "Seller A login returns HTTP 200");
    assert(loginRes.data.data.user.role === "seller", "User role is 'seller'");
    assert(loginRes.data.data.seller !== undefined, "Seller profile is present");
    assert(
      loginRes.data.data.seller.displayName === "Anita's Home Kitchen",
      "Seller display name matches MongoDB record"
    );
  }

  // Step 2: Test Loading Profile, Dishes, and Orders from MongoDB
  console.log("\n2. Testing MongoDB Data Loading for Seller A...");
  let anitaSellerId = "";
  let anitaDishes = [];
  {
    // Profile
    const meRes = await anitaClient.request("/api/seller/me");
    assert(meRes.status === 200, "GET /api/seller/me returns HTTP 200");
    assert(meRes.data.data.user.email === "chef.anita@shecook.com", "Session identifies correct user email");
    assert(meRes.data.data.seller.publicLocation === "Indiranagar, Bangalore", "Location matches MongoDB document");
    anitaSellerId = meRes.data.data.seller.id;

    // Dishes
    const dishesRes = await anitaClient.request("/api/seller/dishes");
    assert(dishesRes.status === 200, "GET /api/seller/dishes returns HTTP 200");
    assert(Array.isArray(dishesRes.data.data), "Dishes response data is an array");
    anitaDishes = dishesRes.data.data;
    assert(
      anitaDishes.length >= 5,
      `Seller A has >= 5 dishes in MongoDB for demo requirement (found ${anitaDishes.length})`
    );

    // Orders
    const ordersRes = await anitaClient.request("/api/seller/orders");
    assert(ordersRes.status === 200, "GET /api/seller/orders returns HTTP 200");
    assert(Array.isArray(ordersRes.data.data), "Orders response data is an array");
    assert(ordersRes.data.data.length >= 1, "Seller A has at least 1 order in MongoDB");
    assert(
      ordersRes.data.data[0].orderNumber === "ORD-2026-001",
      "Order number matches seeded order ORD-2026-001"
    );
  }

  // Step 3: Test Availability Management (Toggle & Persist to MongoDB)
  console.log("\n3. Testing Availability Management & Persistence...");
  {
    // A. Toggle to Unavailable (false)
    const toggleOff = await anitaClient.request("/api/seller/availability", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: false }),
    });
    assert(toggleOff.status === 200, "Toggle availability to false returns HTTP 200");
    assert(toggleOff.data.data.isAvailable === false, "Response confirms isAvailable: false");

    // B. Verify MongoDB document directly
    const sellerDoc1 = await db.collection("sellers").findOne({ _id: new mongoose.Types.ObjectId(anitaSellerId) });
    assert(sellerDoc1.isAvailable === false, "Seller collection reflects isAvailable: false in MongoDB");

    // C. Verify Public Customer API reflects unavailable
    const pubSellerRes1 = await fetch(`${BASE_URL}/api/sellers/${anitaSellerId}`);
    const pubSellerJson1 = await pubSellerRes1.json();
    assert(pubSellerJson1.data.isAvailable === false, "Public seller API reflects isAvailable: false");

    // D. Verify dishes isOrderable is false when seller is unavailable
    const pubDishesRes1 = await fetch(`${BASE_URL}/api/dishes?sellerId=${anitaSellerId}`);
    const pubDishesJson1 = await pubDishesRes1.json();
    assert(
      pubDishesJson1.data.every((d) => d.isOrderable === false),
      "All dishes have isOrderable: false when seller is unavailable"
    );

    // E. Toggle back to Available (true)
    const toggleOn = await anitaClient.request("/api/seller/availability", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: true }),
    });
    assert(toggleOn.status === 200, "Toggle availability to true returns HTTP 200");
    assert(toggleOn.data.data.isAvailable === true, "Response confirms isAvailable: true");

    const sellerDoc2 = await db.collection("sellers").findOne({ _id: new mongoose.Types.ObjectId(anitaSellerId) });
    assert(sellerDoc2.isAvailable === true, "Seller collection reflects isAvailable: true in MongoDB");
  }

  // Step 4: Test Dish Management (Create, Edit, Individual Availability, Negative Price, Delete)
  console.log("\n4. Testing Dish Management (CRUD & Validations)...");
  let testDishId = "";
  {
    // A. Negative price validation on create
    const badPriceRes = await anitaClient.request("/api/seller/dishes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Invalid Dish",
        price: -50,
        portionSize: "1 plate",
        category: "Curry",
      }),
    });
    assert(badPriceRes.status === 400, "Negative price on creation rejected with HTTP 400");

    // B. Missing required fields validation
    const missingNameRes = await anitaClient.request("/api/seller/dishes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "",
        price: 150,
        portionSize: "1 plate",
        category: "Curry",
      }),
    });
    assert(missingNameRes.status === 400, "Empty dish name rejected with HTTP 400");

    // C. Valid Dish Creation
    const createRes = await anitaClient.request("/api/seller/dishes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Paneer Tikka Roll",
        description: "Char-grilled paneer wrapped in flaky whole wheat paratha.",
        price: 140,
        portionSize: "1 roll",
        category: "Snacks",
        imageUrl: "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46",
        isAvailable: true,
      }),
    });
    assert(createRes.status === 201, "Valid dish creation returns HTTP 201");
    testDishId = createRes.data.data.id;
    assert(createRes.data.data.name === "Paneer Tikka Roll", "Dish name saved accurately");
    assert(createRes.data.data.price === 140, "Dish price saved accurately");

    // D. Edit Dish (Update price & description)
    const editRes = await anitaClient.request(`/api/seller/dishes/${testDishId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Special Paneer Tikka Kathi Roll",
        price: 165,
        description: "Loaded with extra mint chutney and grilled onions.",
      }),
    });
    assert(editRes.status === 200, "Dish update returns HTTP 200");
    assert(editRes.data.data.name === "Special Paneer Tikka Kathi Roll", "Dish name updated in MongoDB");
    assert(editRes.data.data.price === 165, "Dish price updated to ₹165 in MongoDB");

    // E. Negative price on edit validation
    const badEditPrice = await anitaClient.request(`/api/seller/dishes/${testDishId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ price: -100 }),
    });
    assert(badEditPrice.status === 400, "Negative price on update rejected with HTTP 400");

    // F. Individual Dish Availability Toggle
    const toggleDishOff = await anitaClient.request(`/api/seller/dishes/${testDishId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: false }),
    });
    assert(toggleDishOff.status === 200, "Mark dish as sold out returns HTTP 200");
    assert(toggleDishOff.data.data.isAvailable === false, "Dish isAvailable is false");

    // Verify on public API: individual dish is NOT orderable even if seller is available
    const pubDishRes = await fetch(`${BASE_URL}/api/dishes/${testDishId}`);
    const pubDishJson = await pubDishRes.json();
    assert(pubDishJson.data.isAvailable === false, "Public dish reflects isAvailable: false");
    assert(pubDishJson.data.isOrderable === false, "Public dish has isOrderable: false when sold out");

    // G. Deactivate / Delete Dish
    const deleteRes = await anitaClient.request(`/api/seller/dishes/${testDishId}`, {
      method: "DELETE",
    });
    assert(deleteRes.status === 200, "Dish deactivation returns HTTP 200");
    assert(deleteRes.data.data.isActive === false, "Dish isActive is false");

    // Verify deactivated dish is excluded from public customer endpoints
    const pubDeletedRes = await fetch(`${BASE_URL}/api/dishes/${testDishId}`);
    assert(pubDeletedRes.status === 404, "Deactivated dish returns HTTP 404 on public lookup");
  }

  // Step 5: Test Cross-Seller Authorization Isolation (Seller A vs Seller B)
  console.log("\n5. Testing Cross-Seller Isolation (Seller A vs Seller B)...");
  let priyaSellerId = "";
  {
    // Login as Seller B (Priya)
    const priyaLogin = await priyaClient.login("chef.priya@shecook.com", "ChefPriya2026!");
    assert(priyaLogin.status === 200, "Seller B login returns HTTP 200");
    assert(priyaLogin.data.data.seller.displayName === "Priya's Gujarati Rasoi", "Seller B is Priya");
    priyaSellerId = priyaLogin.data.data.seller.id;
    assert(Boolean(priyaSellerId), "Seller B ID is valid and non-empty");

    // Verify Seller B only sees Seller B's dishes
    const priyaDishesRes = await priyaClient.request("/api/seller/dishes");
    assert(priyaDishesRes.status === 200, "Seller B GET /api/seller/dishes returns HTTP 200");
    assert(
      priyaDishesRes.data.data.length >= 5,
      `Seller B has >= 5 dishes in MongoDB for demo requirement (found ${priyaDishesRes.data.data.length})`
    );
    const priyaNames = priyaDishesRes.data.data.map((d) => d.name);
    assert(!priyaNames.includes("Hyderabadi Chicken Dum Biryani"), "Seller B cannot see Anita's dishes in seller view");

    // Seller B attempts to edit Seller A's dish
    const anitaFirstDishId = anitaDishes[0].id;
    const crossEditRes = await priyaClient.request(`/api/seller/dishes/${anitaFirstDishId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Malicious Tampering by Priya", price: 10 }),
    });
    assert(crossEditRes.status === 403, "Seller B modifying Seller A's dish blocked with HTTP 403 Forbidden");

    // Seller B attempts to delete Seller A's dish
    const crossDeleteRes = await priyaClient.request(`/api/seller/dishes/${anitaFirstDishId}`, {
      method: "DELETE",
    });
    assert(crossDeleteRes.status === 403, "Seller B deleting Seller A's dish blocked with HTTP 403 Forbidden");

    // Seller B views orders: cannot see Seller A's orders
    const priyaOrdersRes = await priyaClient.request("/api/seller/orders");
    assert(priyaOrdersRes.status === 200, "Seller B GET /api/seller/orders returns HTTP 200");
    const priyaOrderNumbers = priyaOrdersRes.data.data.map((o) => o.orderNumber);
    assert(!priyaOrderNumbers.includes("ORD-2026-001"), "Seller B cannot see Seller A's customer orders");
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

/**
 * SHECOOK STAGE 2 TASK 3 — End-to-End API Test Suite
 * Tests all backend routes, query validation, availability rules, and edge cases.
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

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);
  return { status: response.status, data, headers: response.headers };
}

async function main() {
  console.log("=== SHECOOK API INTEGRATION TEST SUITE ===\n");

  // Step 1: Connect to database to seed deterministic test data
  console.log("1. Setting up test database fixture...");
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  // Clear existing collections for a clean test run
  await db.collection("users").deleteMany({});
  await db.collection("sellers").deleteMany({});
  await db.collection("dishes").deleteMany({});

  // Create Users
  const userAnitaId = new mongoose.Types.ObjectId();
  const userPriyaId = new mongoose.Types.ObjectId();
  const userSuspendedId = new mongoose.Types.ObjectId();

  await db.collection("users").insertMany([
    {
      _id: userAnitaId,
      name: "Chef Anita Sharma",
      email: "chef.anita@example.com",
      phone: "+919876543210",
      passwordHash: "SUPER_SECRET_HASH_DO_NOT_EXPOSE",
      role: "seller",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: userPriyaId,
      name: "Chef Priya Patel",
      email: "chef.priya@example.com",
      phone: "+919876543211",
      passwordHash: "SUPER_SECRET_HASH_DO_NOT_EXPOSE",
      role: "seller",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: userSuspendedId,
      name: "Suspended Seller",
      email: "suspended@example.com",
      phone: "+919876543212",
      passwordHash: "SUPER_SECRET_HASH_DO_NOT_EXPOSE",
      role: "seller",
      accountStatus: "suspended",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]);

  // Create Sellers
  const sellerAnitaId = new mongoose.Types.ObjectId();
  const sellerPriyaId = new mongoose.Types.ObjectId();
  const sellerSuspendedId = new mongoose.Types.ObjectId();

  await db.collection("sellers").insertMany([
    {
      _id: sellerAnitaId,
      userId: userAnitaId,
      displayName: "Anita's Home Kitchen",
      description: "Authentic North Indian and Hyderabadi home specials.",
      cuisineTypes: ["North Indian", "Hyderabadi"],
      publicLocation: "Indiranagar, Bangalore",
      profileImage: "https://images.unsplash.com/photo-1544005313-94ddf0286df2",
      isAvailable: true,
      averageRating: 4.8,
      totalReviews: 45,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date(),
    },
    {
      _id: sellerPriyaId,
      userId: userPriyaId,
      displayName: "Priya's Gujarati Rasoi",
      description: "Traditional Gujarati and Kathiyawadi comforting home meals.",
      cuisineTypes: ["Gujarati", "Vegetarian"],
      publicLocation: "Koramangala, Bangalore",
      profileImage: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2",
      isAvailable: false, // Chef is currently unavailable / closed for the day
      averageRating: 4.5,
      totalReviews: 20,
      createdAt: new Date("2026-01-02"),
      updatedAt: new Date(),
    },
    {
      _id: sellerSuspendedId,
      userId: userSuspendedId,
      displayName: "Suspended Kitchen",
      description: "This kitchen account is suspended.",
      cuisineTypes: ["Continental"],
      publicLocation: "Whitefield, Bangalore",
      profileImage: "",
      isAvailable: true,
      averageRating: 3.2,
      totalReviews: 5,
      createdAt: new Date("2026-01-03"),
      updatedAt: new Date(),
    },
  ]);

  // Create Dishes
  const dishBiryaniId = new mongoose.Types.ObjectId();
  const dishPaneerId = new mongoose.Types.ObjectId();
  const dishGulabJamunId = new mongoose.Types.ObjectId(); // inactive dish
  const dishDhoklaId = new mongoose.Types.ObjectId();
  const dishDalBatiId = new mongoose.Types.ObjectId();
  const dishSuspendedChefDishId = new mongoose.Types.ObjectId();

  await db.collection("dishes").insertMany([
    {
      _id: dishBiryaniId,
      sellerId: sellerAnitaId,
      name: "Hyderabadi Chicken Dum Biryani",
      description: "Slow-cooked aromatics with tender marinated chicken.",
      price: 280,
      currency: "INR",
      portionSize: "Serves 1-2 (500g)",
      category: "Biryani",
      imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8",
      isAvailable: true,
      isActive: true,
      createdAt: new Date("2026-02-01"),
      updatedAt: new Date(),
    },
    {
      _id: dishPaneerId,
      sellerId: sellerAnitaId,
      name: "Paneer Butter Masala",
      description: "Fresh cottage cheese cubes in rich cashew-tomato gravy.",
      price: 220,
      currency: "INR",
      portionSize: "Serves 2 (400g)",
      category: "Curry",
      imageUrl: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7",
      isAvailable: false, // Dish is currently sold out / unavailable
      isActive: true,
      createdAt: new Date("2026-02-02"),
      updatedAt: new Date(),
    },
    {
      _id: dishGulabJamunId,
      sellerId: sellerAnitaId,
      name: "Hot Gulab Jamun",
      description: "Soft milk dumplings steeped in rose cardamom syrup.",
      price: 90,
      currency: "INR",
      portionSize: "2 pieces",
      category: "Dessert",
      imageUrl: "",
      isAvailable: true,
      isActive: false, // Soft deleted / deactivated by seller
      createdAt: new Date("2026-02-03"),
      updatedAt: new Date(),
    },
    {
      _id: dishDhoklaId,
      sellerId: sellerPriyaId,
      name: "Khaman Dhokla",
      description: "Steamed fluffy gram flour cakes tempered with mustard seeds.",
      price: 120,
      currency: "INR",
      portionSize: "4 pieces (250g)",
      category: "Snacks",
      imageUrl: "https://images.unsplash.com/photo-1601050690597-df0568f70950",
      isAvailable: true,
      isActive: true,
      createdAt: new Date("2026-02-04"),
      updatedAt: new Date(),
    },
    {
      _id: dishDalBatiId,
      sellerId: sellerPriyaId,
      name: "Gujarati Dal Rice Meal",
      description: "Comforting sweet-tangy toor dal served with steamed basmati rice.",
      price: 160,
      currency: "INR",
      portionSize: "1 plate",
      category: "Thali",
      imageUrl: "",
      isAvailable: true,
      isActive: true,
      createdAt: new Date("2026-02-05"),
      updatedAt: new Date(),
    },
    {
      _id: dishSuspendedChefDishId,
      sellerId: sellerSuspendedId,
      name: "Secret Burger",
      description: "Dish belonging to a suspended seller account.",
      price: 150,
      currency: "INR",
      portionSize: "1 burger",
      category: "Snacks",
      imageUrl: "",
      isAvailable: true,
      isActive: true,
      createdAt: new Date("2026-02-06"),
      updatedAt: new Date(),
    },
  ]);

  console.log("   Test fixture created in MongoDB successfully.\n");

  // Step 2: Test GET /api/health
  console.log("2. Testing GET /api/health...");
  {
    const res = await request("/api/health");
    assert(res.status === 200, "Health endpoint returns HTTP 200");
    assert(res.data.status === "ok", "Health endpoint status is 'ok'");
    assert(res.data.application === "SheCook", "Application name is 'SheCook'");
    assert(res.data.database.connected === true, "Database is reported connected");
    assert(res.data.database.name === "shecook", "Database name is 'shecook'");
  }

  // Step 3: Test GET /api/sellers
  console.log("\n3. Testing GET /api/sellers...");
  {
    const res = await request("/api/sellers");
    assert(res.status === 200, "Sellers listing returns HTTP 200");
    assert(res.data.success === true, "Response has success: true");
    assert(Array.isArray(res.data.data), "Response data is an array");
    // Only Anita and Priya should be returned; suspended seller must be excluded
    assert(
      res.data.data.length === 2,
      `Only active sellers returned (expected 2, got ${res.data.data.length})`
    );
    const names = res.data.data.map((s) => s.displayName);
    assert(
      names.includes("Anita's Home Kitchen") && names.includes("Priya's Gujarati Rasoi"),
      "Includes Anita and Priya"
    );
    assert(!names.includes("Suspended Kitchen"), "Excludes suspended kitchen");

    // Security check: ensure no passwordHash or phone or email is exposed
    const sellerStr = JSON.stringify(res.data);
    assert(!sellerStr.includes("SUPER_SECRET_HASH"), "Never exposes passwordHash");
    assert(!sellerStr.includes("+919876543210"), "Never exposes seller user phone");
    assert(!sellerStr.includes("chef.anita@example.com"), "Never exposes seller user email");
  }

  // Step 4: Test GET /api/sellers with filtering
  console.log("\n4. Testing GET /api/sellers filters...");
  {
    const resAvail = await request("/api/sellers?available=true");
    assert(resAvail.status === 200, "Available filter returns HTTP 200");
    assert(resAvail.data.data.length === 1, "Only 1 available seller returned");
    assert(
      resAvail.data.data[0].displayName === "Anita's Home Kitchen",
      "Available seller is Anita"
    );

    const resUnavail = await request("/api/sellers?available=false");
    assert(resUnavail.status === 200, "Unavailable filter returns HTTP 200");
    assert(resUnavail.data.data.length === 1, "Only 1 unavailable seller returned");
    assert(
      resUnavail.data.data[0].displayName === "Priya's Gujarati Rasoi",
      "Unavailable seller is Priya"
    );

    const resInvalid = await request("/api/sellers?available=invalid-boolean");
    assert(resInvalid.status === 400, "Invalid available param returns HTTP 400");
    assert(resInvalid.data.success === false, "Returns success: false on validation error");
  }

  // Step 5: Test GET /api/sellers/[id]
  console.log("\n5. Testing GET /api/sellers/[id]...");
  {
    // Valid seller
    const resValid = await request(`/api/sellers/${sellerAnitaId}`);
    assert(resValid.status === 200, "Valid seller ID returns HTTP 200");
    assert(resValid.data.data.displayName === "Anita's Home Kitchen", "Returns correct seller");
    assert(resValid.data.data.user.name === "Chef Anita Sharma", "Returns seller user name");

    // Invalid ObjectId format
    const resInvalidId = await request("/api/sellers/invalid-hex-id-123");
    assert(resInvalidId.status === 400, "Invalid ObjectId returns HTTP 400");
    assert(resInvalidId.data.error.code === "INVALID_ID", "Error code is INVALID_ID");

    // Non-existent valid ObjectId
    const resNonExistent = await request("/api/sellers/507f1f77bcf86cd799439011");
    assert(resNonExistent.status === 404, "Non-existent seller returns HTTP 404");
    assert(resNonExistent.data.error.code === "NOT_FOUND", "Error code is NOT_FOUND");

    // Suspended seller profile should return 404 (not publicly visible)
    const resSuspended = await request(`/api/sellers/${sellerSuspendedId}`);
    assert(resSuspended.status === 404, "Suspended seller profile returns HTTP 404");
  }

  // Step 6: Test GET /api/dishes listing and availability rules
  console.log("\n6. Testing GET /api/dishes listing & availability rules...");
  {
    const res = await request("/api/dishes");
    assert(res.status === 200, "Dishes listing returns HTTP 200");
    assert(res.data.success === true, "Response has success: true");
    assert(res.data.pagination.total === 4, "Total dishes is 4 (excludes inactive dish and suspended seller dish)");

    const dishes = res.data.data;
    const biryani = dishes.find((d) => d.name.includes("Biryani"));
    const paneer = dishes.find((d) => d.name.includes("Paneer"));
    const dhokla = dishes.find((d) => d.name.includes("Dhokla"));

    // Availability rules:
    // Biryani: Anita (active, available=true) + Biryani (isAvailable=true, isActive=true) -> isOrderable: true
    assert(biryani.isOrderable === true, "Biryani isOrderable: true (seller avail + dish avail)");

    // Paneer: Anita (active, available=true) + Paneer (isAvailable=false, isActive=true) -> isOrderable: false
    assert(paneer.isOrderable === false, "Paneer isOrderable: false (seller avail, dish NOT avail)");

    // Dhokla: Priya (active, available=false) + Dhokla (isAvailable=true, isActive=true) -> isOrderable: false
    assert(dhokla.isOrderable === false, "Dhokla isOrderable: false (seller NOT avail, dish avail)");

    // Check that inactive Gulab Jamun is NOT in public listing
    const gulab = dishes.find((d) => d.name.includes("Gulab"));
    assert(!gulab, "Inactive dish is omitted from public listing");

    // Check that suspended chef's dish is NOT in public listing
    const secret = dishes.find((d) => d.name.includes("Secret"));
    assert(!secret, "Suspended chef's dish is omitted from public listing");
  }

  // Step 7: Test GET /api/dishes pagination
  console.log("\n7. Testing GET /api/dishes pagination...");
  {
    const resPage1 = await request("/api/dishes?page=1&limit=2");
    assert(resPage1.status === 200, "Page 1 returns HTTP 200");
    assert(resPage1.data.data.length === 2, "Page 1 has 2 items");
    assert(resPage1.data.pagination.page === 1, "Pagination page is 1");
    assert(resPage1.data.pagination.limit === 2, "Pagination limit is 2");
    assert(resPage1.data.pagination.totalPages === 2, "Total pages is 2");
    assert(resPage1.data.pagination.hasNextPage === true, "Page 1 hasNextPage is true");
    assert(resPage1.data.pagination.hasPrevPage === false, "Page 1 hasPrevPage is false");

    const resPage2 = await request("/api/dishes?page=2&limit=2");
    assert(resPage2.status === 200, "Page 2 returns HTTP 200");
    assert(resPage2.data.data.length === 2, "Page 2 has 2 items");
    assert(resPage2.data.pagination.hasNextPage === false, "Page 2 hasNextPage is false");
    assert(resPage2.data.pagination.hasPrevPage === true, "Page 2 hasPrevPage is true");

    // Invalid pagination values
    const resInvalidPage = await request("/api/dishes?page=0");
    assert(resInvalidPage.status === 400, "page=0 returns HTTP 400");
    assert(resInvalidPage.data.error.code === "INVALID_PAGINATION", "Error code is INVALID_PAGINATION");

    const resExcessiveLimit = await request("/api/dishes?limit=500");
    assert(resExcessiveLimit.status === 400, "limit=500 returns HTTP 400 (> 100 limit)");
  }

  // Step 8: Test GET /api/dishes sorting
  console.log("\n8. Testing GET /api/dishes sorting...");
  {
    // Price ascending
    const resPriceAsc = await request("/api/dishes?sortBy=price&order=asc");
    assert(resPriceAsc.status === 200, "Price asc sorting returns HTTP 200");
    const prices = resPriceAsc.data.data.map((d) => d.price);
    assert(
      prices[0] <= prices[1] && prices[1] <= prices[2] && prices[2] <= prices[3],
      `Prices are in ascending order: ${prices.join(", ")}`
    );

    // Price descending
    const resPriceDesc = await request("/api/dishes?sortBy=price&order=desc");
    const pricesDesc = resPriceDesc.data.data.map((d) => d.price);
    assert(
      pricesDesc[0] >= pricesDesc[1] && pricesDesc[1] >= pricesDesc[2],
      `Prices are in descending order: ${pricesDesc.join(", ")}`
    );

    // Rating descending
    const resRatingDesc = await request("/api/dishes?sortBy=rating&order=desc");
    assert(resRatingDesc.status === 200, "Rating desc sorting returns HTTP 200");
    const ratings = resRatingDesc.data.data.map((d) => d.seller.averageRating);
    assert(
      ratings[0] >= ratings[ratings.length - 1],
      `Top dish has highest seller rating (${ratings[0]} >= ${ratings[ratings.length - 1]})`
    );

    // Invalid sort field
    const resInvalidSort = await request("/api/dishes?sortBy=invalidField");
    assert(resInvalidSort.status === 400, "Invalid sortBy returns HTTP 400");
    assert(resInvalidSort.data.error.code === "INVALID_SORT", "Error code is INVALID_SORT");
  }

  // Step 9: Test GET /api/dishes filtering
  console.log("\n9. Testing GET /api/dishes filters (search, category, seller, availability)...");
  {
    // Search
    const resSearch = await request("/api/dishes?search=Biryani");
    assert(resSearch.status === 200, "Search returns HTTP 200");
    assert(resSearch.data.data.length === 1, "Search for 'Biryani' returns 1 dish");
    assert(resSearch.data.data[0].name.includes("Biryani"), "Dish name matches Biryani");

    // Category
    const resCat = await request("/api/dishes?category=Curry");
    assert(resCat.status === 200, "Category filter returns HTTP 200");
    assert(resCat.data.data.length === 1, "Category 'Curry' returns 1 dish");
    assert(resCat.data.data[0].category === "Curry", "Dish category is Curry");

    // Seller ID filter
    const resSeller = await request(`/api/dishes?sellerId=${sellerAnitaId}`);
    assert(resSeller.status === 200, "SellerId filter returns HTTP 200");
    assert(resSeller.data.data.length === 2, "Anita's dishes returned (2 active dishes)");
    assert(
      resSeller.data.data.every((d) => d.seller.id === sellerAnitaId.toString()),
      "All dishes belong to Anita"
    );

    // Invalid seller ID
    const resInvalidSeller = await request("/api/dishes?sellerId=bad-id");
    assert(resInvalidSeller.status === 400, "Invalid sellerId returns HTTP 400");

    // Seller availability filter
    const resSellerAvail = await request("/api/dishes?sellerAvailable=true");
    assert(resSellerAvail.status === 200, "sellerAvailable=true returns HTTP 200");
    assert(
      resSellerAvail.data.data.every((d) => d.seller.isAvailable === true),
      "All dishes belong to available sellers"
    );

    // Dish availability filter
    const resDishAvail = await request("/api/dishes?available=true");
    assert(resDishAvail.status === 200, "available=true returns HTTP 200");
    assert(
      resDishAvail.data.data.every((d) => d.isAvailable === true),
      "All dishes are individually available"
    );
  }

  // Step 10: Test GET /api/dishes/[id]
  console.log("\n10. Testing GET /api/dishes/[id]...");
  {
    // Valid dish
    const resDish = await request(`/api/dishes/${dishBiryaniId}`);
    assert(resDish.status === 200, "Valid dish ID returns HTTP 200");
    assert(resDish.data.data.name === "Hyderabadi Chicken Dum Biryani", "Returns correct dish");
    assert(resDish.data.data.seller.displayName === "Anita's Home Kitchen", "Returns populated seller");
    assert(resDish.data.data.isOrderable === true, "isOrderable is true");

    // Invalid dish ID
    const resInvalidId = await request("/api/dishes/not-an-id");
    assert(resInvalidId.status === 400, "Invalid dish ID returns HTTP 400");
    assert(resInvalidId.data.error.code === "INVALID_ID", "Error code is INVALID_ID");

    // Non-existent dish ID
    const resNonExistent = await request("/api/dishes/507f1f77bcf86cd799439011");
    assert(resNonExistent.status === 404, "Non-existent dish returns HTTP 404");
    assert(resNonExistent.data.error.code === "NOT_FOUND", "Error code is NOT_FOUND");

    // Inactive dish should return 404
    const resInactive = await request(`/api/dishes/${dishGulabJamunId}`);
    assert(resInactive.status === 404, "Inactive dish returns HTTP 404");

    // Dish belonging to suspended seller should return 404
    const resSuspendedDish = await request(`/api/dishes/${dishSuspendedChefDishId}`);
    assert(resSuspendedDish.status === 404, "Dish of suspended seller returns HTTP 404");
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


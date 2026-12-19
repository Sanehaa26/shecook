import mongoose from "mongoose";
import fs from "fs";
import path from "path";

// 1. Read .env.local for local test execution
function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx !== -1) {
        const key = trimmed.slice(0, idx).trim();
        const value = trimmed.slice(idx + 1).trim();
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
    }
  }
}

loadEnv();

async function runModelTests() {
  console.log("==================================================");
  console.log("  SheCook Mongoose Models Validation & Test Suite");
  console.log("==================================================\n");

  let passed = 0;
  let total = 0;

  function assert(condition, message) {
    total++;
    if (condition) {
      console.log(`  ✓ [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  ✗ [FAIL] ${message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // TEST SUITE 1: Model Imports
  // ---------------------------------------------------------------------------
  console.log("1. Testing Model Imports...");
  let User, Seller, Dish, Order, Review;
  try {
    const userMod = await import("../src/models/User.ts");
    const sellerMod = await import("../src/models/Seller.ts");
    const dishMod = await import("../src/models/Dish.ts");
    const orderMod = await import("../src/models/Order.ts");
    const reviewMod = await import("../src/models/Review.ts");

    User = userMod.User;
    Seller = sellerMod.Seller;
    Dish = dishMod.Dish;
    Order = orderMod.Order;
    Review = reviewMod.Review;

    assert(Boolean(User && User.modelName === "User"), "User model imported successfully");
    assert(Boolean(Seller && Seller.modelName === "Seller"), "Seller model imported successfully");
    assert(Boolean(Dish && Dish.modelName === "Dish"), "Dish model imported successfully");
    assert(Boolean(Order && Order.modelName === "Order"), "Order model imported successfully");
    assert(Boolean(Review && Review.modelName === "Review"), "Review model imported successfully");
  } catch (err) {
    console.error("Failed to import models:", err);
    process.exit(1);
  }

  async function getValidationError(doc) {
    try {
      await doc.validate();
      return null;
    } catch (err) {
      return err;
    }
  }

  // ---------------------------------------------------------------------------
  // TEST SUITE 2: User Model Validation
  // ---------------------------------------------------------------------------
  console.log("\n2. Testing User Model Validation (Offline / Validation-only)...");

  // Valid user
  const validUser = new User({
    name: "Sunita Sharma",
    email: "sunita@example.com",
    passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyz123456",
    role: "seller",
    accountStatus: "active",
  });
  const userValidError = await getValidationError(validUser);
  assert(!userValidError, "Valid user document passes schema validation");

  // Missing required fields
  const emptyUser = new User({});
  const emptyUserError = await getValidationError(emptyUser);
  assert(
    Boolean(emptyUserError?.errors?.name && emptyUserError?.errors?.email && emptyUserError?.errors?.passwordHash),
    "Missing required fields (name, email, passwordHash) rejected properly"
  );

  // Invalid email format
  const badEmailUser = new User({
    name: "Test User",
    email: "not-an-email",
    passwordHash: "validhash12345",
  });
  const badEmailError = await getValidationError(badEmailUser);
  assert(
    Boolean(badEmailError?.errors?.email),
    "Invalid email format ('not-an-email') rejected by regex validator"
  );

  // Invalid role
  const badRoleUser = new User({
    name: "Test User",
    email: "test@example.com",
    passwordHash: "validhash12345",
    role: "superadmin", // not in enum
  });
  const badRoleError = await getValidationError(badRoleUser);
  assert(
    Boolean(badRoleError?.errors?.role),
    "Invalid user role ('superadmin') rejected by enum validator"
  );

  // PasswordHash exclusion in JSON
  const userJson = validUser.toJSON();
  assert(userJson.passwordHash === undefined, "User toJSON() automatically hides passwordHash");

  // ---------------------------------------------------------------------------
  // TEST SUITE 3: Seller Model Validation
  // ---------------------------------------------------------------------------
  console.log("\n3. Testing Seller Model Validation...");

  const dummyUserId = new mongoose.Types.ObjectId();
  const validSeller = new Seller({
    userId: dummyUserId,
    displayName: "Sunita's Punjabi Rasoi",
    description: "Authentic Amritsari gravies and slow-cooked dal",
    cuisineTypes: ["North Indian", "Punjabi"],
    publicLocation: "Sector 14, Gurugram",
    isAvailable: true,
  });
  const sellerValidError = await getValidationError(validSeller);
  assert(!sellerValidError, "Valid seller document passes schema validation");

  // Missing required userId or publicLocation
  const badSeller = new Seller({
    displayName: "Kitchen Without User",
  });
  const badSellerError = await getValidationError(badSeller);
  assert(
    Boolean(badSellerError?.errors?.userId && badSellerError?.errors?.publicLocation),
    "Missing userId or publicLocation rejected properly"
  );

  // Invalid rating bounds (> 5)
  const overRatedSeller = new Seller({
    userId: dummyUserId,
    displayName: "Test Kitchen",
    publicLocation: "Delhi",
    averageRating: 6.5,
  });
  const overRateError = await getValidationError(overRatedSeller);
  assert(
    Boolean(overRateError?.errors?.averageRating),
    "Seller averageRating > 5 rejected by schema validator"
  );

  // ---------------------------------------------------------------------------
  // TEST SUITE 4: Dish Model Validation
  // ---------------------------------------------------------------------------
  console.log("\n4. Testing Dish Model Validation...");

  const dummySellerId = new mongoose.Types.ObjectId();
  const validDish = new Dish({
    sellerId: dummySellerId,
    name: "Amritsari Chole with Bhature",
    description: "Chickpeas slow cooked in tea leaves and spices",
    price: 180,
    currency: "INR",
    portionSize: "Serves 1-2",
    category: "Breakfast",
    isAvailable: true,
    isActive: true,
  });
  const dishValidError = await getValidationError(validDish);
  assert(!dishValidError, "Valid dish document passes schema validation");

  // Negative price rejection
  const negativePriceDish = new Dish({
    sellerId: dummySellerId,
    name: "Invalid Price Dish",
    price: -50,
    portionSize: "1 plate",
    category: "Main Course",
  });
  const negPriceError = await getValidationError(negativePriceDish);
  assert(
    Boolean(negPriceError?.errors?.price),
    "Negative dish price (-50) rejected by min: 0 validator"
  );

  // Missing portion size or category
  const missingFieldsDish = new Dish({
    sellerId: dummySellerId,
    name: "Incomplete Dish",
    price: 100,
  });
  const missingDishError = await getValidationError(missingFieldsDish);
  assert(
    Boolean(missingDishError?.errors?.portionSize && missingDishError?.errors?.category),
    "Missing portionSize or category rejected properly"
  );

  // ---------------------------------------------------------------------------
  // TEST SUITE 5: Order Model Validation
  // ---------------------------------------------------------------------------
  console.log("\n5. Testing Order Model Validation...");

  const dummyCustomerId = new mongoose.Types.ObjectId();
  const dummyDishId = new mongoose.Types.ObjectId();

  const validOrder = new Order({
    orderNumber: "ORD-2026-0001",
    customerId: dummyCustomerId,
    sellerId: dummySellerId,
    items: [
      {
        dishId: dummyDishId,
        dishNameSnapshot: "Amritsari Chole with Bhature",
        priceSnapshot: 180,
        portionSizeSnapshot: "Serves 1-2",
        quantity: 2,
        itemTotal: 360,
      },
    ],
    subtotal: 360,
    deliveryFee: 40,
    totalAmount: 400,
    paymentMethod: "COD",
    paymentStatus: "pending",
    orderStatus: "confirmed",
    deliveryDetails: {
      customerName: "Priya Nair",
      customerPhone: "+91 98765 43210",
      deliveryAddress: "Flat 402, Oakwood Heights, Gurugram",
    },
    customerNote: "Less spicy please",
  });
  const orderValidError = await getValidationError(validOrder);
  assert(!orderValidError, "Valid order document with item snapshots passes validation");

  // Empty items array rejection
  const emptyItemsOrder = new Order({
    orderNumber: "ORD-EMPTY",
    customerId: dummyCustomerId,
    sellerId: dummySellerId,
    items: [],
    subtotal: 0,
    totalAmount: 0,
    deliveryDetails: {
      customerName: "Priya",
      customerPhone: "123",
      deliveryAddress: "Street",
    },
  });
  const emptyItemsError = await getValidationError(emptyItemsOrder);
  assert(
    Boolean(emptyItemsError?.errors?.items),
    "Order with 0 items rejected by custom items length validator"
  );

  // Invalid paymentMethod or orderStatus enum
  const badEnumOrder = new Order({
    orderNumber: "ORD-BAD-ENUM",
    customerId: dummyCustomerId,
    sellerId: dummySellerId,
    items: [
      {
        dishId: dummyDishId,
        dishNameSnapshot: "Dish",
        priceSnapshot: 100,
        portionSizeSnapshot: "1 serving",
        quantity: 1,
        itemTotal: 100,
      },
    ],
    subtotal: 100,
    totalAmount: 100,
    paymentMethod: "CRYPTO", // invalid
    orderStatus: "flying_to_mars", // invalid
    deliveryDetails: {
      customerName: "Priya",
      customerPhone: "123",
      deliveryAddress: "Street",
    },
  });
  const badEnumError = await getValidationError(badEnumOrder);
  assert(
    Boolean(badEnumError?.errors?.paymentMethod && badEnumError?.errors?.orderStatus),
    "Invalid paymentMethod ('CRYPTO') and orderStatus ('flying_to_mars') rejected by enums"
  );

  // ---------------------------------------------------------------------------
  // TEST SUITE 6: Review Model Validation
  // ---------------------------------------------------------------------------
  console.log("\n6. Testing Review Model Validation...");

  const dummyOrderId = new mongoose.Types.ObjectId();
  const validReview = new Review({
    customerId: dummyCustomerId,
    sellerId: dummySellerId,
    dishId: dummyDishId,
    orderId: dummyOrderId,
    rating: 5,
    comment: "Genuinely tastes like home! Fresh and flavorful.",
    isVerifiedPurchase: false,
    reviewStatus: "published",
  });
  const reviewValidError = await getValidationError(validReview);
  assert(!reviewValidError, "Valid review document passes schema validation");

  // Non-integer rating rejection (e.g., 4.5)
  const floatRatingReview = new Review({
    customerId: dummyCustomerId,
    sellerId: dummySellerId,
    dishId: dummyDishId,
    orderId: dummyOrderId,
    rating: 4.5,
  });
  const floatRateError = await getValidationError(floatRatingReview);
  assert(
    Boolean(floatRateError?.errors?.rating),
    "Non-integer rating (4.5) rejected by integer validator"
  );

  // Rating out of bounds (< 1 or > 5)
  const zeroRatingReview = new Review({
    customerId: dummyCustomerId,
    sellerId: dummySellerId,
    dishId: dummyDishId,
    orderId: dummyOrderId,
    rating: 0,
  });
  const zeroRateError = await getValidationError(zeroRatingReview);
  assert(
    Boolean(zeroRateError?.errors?.rating),
    "Zero rating (0 stars) rejected by min: 1 validator"
  );

  // ---------------------------------------------------------------------------
  // TEST SUITE 7: Live MongoDB Index Registration
  // ---------------------------------------------------------------------------
  console.log("\n7. Testing Live MongoDB Connection & Index Registration...");
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI not found in environment; skipping index check.");
  } else {
    try {
      await mongoose.connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 5000,
      });

      console.log("  Syncing indexes on local MongoDB 'shecook' database...");
      await Promise.all([
        User.syncIndexes(),
        Seller.syncIndexes(),
        Dish.syncIndexes(),
        Order.syncIndexes(),
        Review.syncIndexes(),
      ]);

      const userIndexes = await User.collection.indexes();
      const sellerIndexes = await Seller.collection.indexes();
      const dishIndexes = await Dish.collection.indexes();
      const orderIndexes = await Order.collection.indexes();
      const reviewIndexes = await Review.collection.indexes();

      const hasUserEmailUnique = userIndexes.some(
        (idx) => idx.key?.email === 1 && idx.unique === true
      );
      assert(hasUserEmailUnique, "User collection has unique index on email");

      const hasSellerUserIdUnique = sellerIndexes.some(
        (idx) => idx.key?.userId === 1 && idx.unique === true
      );
      assert(hasSellerUserIdUnique, "Seller collection has unique index on userId");

      const hasOrderNumberUnique = orderIndexes.some(
        (idx) => idx.key?.orderNumber === 1 && idx.unique === true
      );
      assert(hasOrderNumberUnique, "Order collection has unique index on orderNumber");

      const hasReviewCompoundUnique = reviewIndexes.some(
        (idx) =>
          idx.key?.orderId === 1 &&
          idx.key?.customerId === 1 &&
          idx.key?.dishId === 1 &&
          idx.unique === true
      );
      assert(
        hasReviewCompoundUnique,
        "Review collection has compound unique index on { orderId: 1, customerId: 1, dishId: 1 }"
      );

      const hasDishCompound = dishIndexes.some(
        (idx) => idx.key?.sellerId === 1 && idx.key?.isAvailable === 1 && idx.key?.isActive === 1
      );
      assert(
        hasDishCompound,
        "Dish collection has compound index on { sellerId: 1, isAvailable: 1, isActive: 1 }"
      );
    } catch (err) {
      console.error("  Index test failed:", err.message);
    } finally {
      await mongoose.disconnect();
    }
  }

  console.log("\n==================================================");
  console.log(`  Summary: ${passed} of ${total} Model Tests Passed`);
  console.log("==================================================");

  if (passed === total) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runModelTests();

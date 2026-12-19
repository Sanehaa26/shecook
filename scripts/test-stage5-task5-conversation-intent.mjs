/**
 * SheCook — Stage 5, Task 5: AI Conversation & Intent Understanding Test Suite
 *
 * Tests:
 * 1. Intent definitions & normalization across all 12 categories.
 * 2. Sanitization helpers (price parsing, availability normalization).
 * 3. Schema validation & fallback safety (validateAndSanitizeAssistantOutput).
 * 4. Multilingual intent recognition with live Groq AI across 4 languages + Hinglish:
 *    - English (en): help_or_guidance, read_new_orders, explain_order_status
 *    - Hindi (hi): general_conversation, view_seller_availability, read_order_details
 *    - Marathi (mr): change_dish_price, change_seller_availability
 *    - Gujarati (gu): add_dish
 *    - Hinglish: change_dish_availability
 *    - Inaudible/Irrelevant query: unsupported_or_unclear
 * 5. Multi-turn conversation handling & missing field collection.
 * 6. Two-phase confirmation gate enforcement (requiresConfirmation = true for mutations).
 * 7. HTTP API Route POST /api/seller/assistant/chat:
 *    - 401 Unauthenticated guard.
 *    - 403 Customer role authorization guard.
 *    - 400 Empty body / missing message.
 *    - 400 Message length limit (>2000 chars).
 *    - 200 Authenticated seller conversation with live menu/order context injection.
 *    - Zero API key or secret leakage in responses.
 */

import assert from "node:assert/strict";
import {
  VALID_INTENTS,
  sanitizeNumericPrice,
  sanitizeBooleanAvailability,
  validateAndSanitizeAssistantOutput,
  processSellerMessage,
} from "../src/services/voiceAssistantService.ts";
import { connectDB } from "../src/lib/mongodb.ts";
import { User } from "../src/models/User.ts";
import { Seller } from "../src/models/Seller.ts";
import { Dish } from "../src/models/Dish.ts";
import { createSessionToken, AUTH_COOKIE_NAME } from "../src/lib/auth/session.ts";

let passedCount = 0;
let totalCount = 0;

function it(desc, fn) {
  totalCount++;
  try {
    fn();
    console.log(`  ✓ ${desc}`);
    passedCount++;
  } catch (err) {
    console.error(`  ✗ ${desc}`);
    console.error(`    ${err.message}`);
    throw err;
  }
}

async function itAsync(desc, fn) {
  totalCount++;
  try {
    await new Promise((r) => setTimeout(r, 400));
    await fn();
    console.log(`  ✓ ${desc}`);
    passedCount++;
  } catch (err) {
    console.error(`  ✗ ${desc}`);
    console.error(`    ${err.message}`);
    throw err;
  }
}

async function runTestSuite() {
  console.log("\n=================================================================");
  console.log("SheCook — Stage 5, Task 5: Conversational Intelligence Test Suite");
  console.log("=================================================================\n");

  // -------------------------------------------------------------------------
  // 1. Intent Definitions & Sanitization Helpers
  // -------------------------------------------------------------------------
  console.log("[1] Intent Definitions & Sanitization Helpers");

  it("VALID_INTENTS defines all 12 required intent categories", () => {
    assert.strictEqual(VALID_INTENTS.length, 12);
    const expected = [
      "general_conversation",
      "help_or_guidance",
      "add_dish",
      "edit_dish",
      "change_dish_price",
      "change_dish_availability",
      "view_seller_availability",
      "change_seller_availability",
      "read_new_orders",
      "read_order_details",
      "explain_order_status",
      "unsupported_or_unclear",
    ];
    for (const exp of expected) {
      assert.ok(VALID_INTENTS.includes(exp), `Missing expected intent category: ${exp}`);
    }
  });

  it("sanitizeNumericPrice extracts numbers from varying string and currency formats", () => {
    assert.strictEqual(sanitizeNumericPrice(150), 150);
    assert.strictEqual(sanitizeNumericPrice("150"), 150);
    assert.strictEqual(sanitizeNumericPrice("₹250"), 250);
    assert.strictEqual(sanitizeNumericPrice("180 rupees"), 180);
    assert.strictEqual(sanitizeNumericPrice("किंमत ३० रुपये"), 30); // Note: regex handles numeric digits
    assert.strictEqual(sanitizeNumericPrice("invalid"), undefined);
    assert.strictEqual(sanitizeNumericPrice(null), undefined);
  });

  it("sanitizeBooleanAvailability accurately handles multilingual affirmative/negative keywords", () => {
    assert.strictEqual(sanitizeBooleanAvailability(true), true);
    assert.strictEqual(sanitizeBooleanAvailability(false), false);
    assert.strictEqual(sanitizeBooleanAvailability("open"), true);
    assert.strictEqual(sanitizeBooleanAvailability("kholo"), true);
    assert.strictEqual(sanitizeBooleanAvailability("chalu"), true);
    assert.strictEqual(sanitizeBooleanAvailability("available"), true);
    assert.strictEqual(sanitizeBooleanAvailability("close"), false);
    assert.strictEqual(sanitizeBooleanAvailability("closed"), false);
    assert.strictEqual(sanitizeBooleanAvailability("band"), false);
    assert.strictEqual(sanitizeBooleanAvailability("sold out"), false);
    assert.strictEqual(sanitizeBooleanAvailability("something else"), undefined);
  });

  // -------------------------------------------------------------------------
  // 2. Schema Validation & Defensive Fallbacks
  // -------------------------------------------------------------------------
  console.log("\n[2] Schema Validation & Defensive Fallbacks");

  it("validateAndSanitizeAssistantOutput produces safe fallback on null or malformed model output", () => {
    const res = validateAndSanitizeAssistantOutput(null, "some query", "hi");
    assert.strictEqual(res.intent, "unsupported_or_unclear");
    assert.strictEqual(res.language, "hi");
    assert.strictEqual(res.requiresConfirmation, false);
    assert.ok(res.response.includes("समझ"));
  });

  it("validateAndSanitizeAssistantOutput enforces missingFields for incomplete add_dish", () => {
    const raw = {
      intent: "add_dish",
      language: "en",
      entities: {
        dishName: "Dal Tadka",
      },
      response: "What is the price and portion size for Dal Tadka?",
    };
    const res = validateAndSanitizeAssistantOutput(raw, "Add Dal Tadka", "en");
    assert.strictEqual(res.intent, "add_dish");
    assert.ok(res.missingFields.includes("price"));
    assert.ok(res.missingFields.includes("portionSize"));
    assert.strictEqual(res.requiresConfirmation, false);
    assert.strictEqual(res.confirmationAction, undefined);
  });

  it("validateAndSanitizeAssistantOutput enforces requiresConfirmation when all add_dish fields are present", () => {
    const raw = {
      intent: "add_dish",
      language: "en",
      entities: {
        dishName: "Dal Tadka",
        price: 120,
        portionSize: "1 bowl",
        category: "Main Course",
      },
      response: "I'm ready to add Dal Tadka for ₹120. Please confirm.",
    };
    const res = validateAndSanitizeAssistantOutput(raw, "Add Dal Tadka for 120", "en");
    assert.strictEqual(res.intent, "add_dish");
    assert.strictEqual(res.missingFields.length, 0);
    assert.strictEqual(res.requiresConfirmation, true);
    assert.ok(res.confirmationAction);
    assert.strictEqual(res.confirmationAction.actionType, "ADD_DISH");
    assert.strictEqual(res.confirmationAction.parameters.dishName, "Dal Tadka");
    assert.strictEqual(res.confirmationAction.parameters.price, 120);
  });

  // -------------------------------------------------------------------------
  // 3. Live Groq AI Multilingual Intent Recognition
  // -------------------------------------------------------------------------
  console.log("\n[3] Live Groq AI Multilingual Intent Recognition");

  await itAsync("Recognizes 'general_conversation' in Hindi (Namaste)", async () => {
    const res = await processSellerMessage({
      message: "नमस्ते शेफ, आप कैसी हैं?",
      language: "hi",
    });
    assert.strictEqual(res.intent, "general_conversation");
    assert.strictEqual(res.language, "hi");
    assert.strictEqual(typeof res.response, "string");
    assert.ok(res.response.length > 0);
    assert.strictEqual(res.requiresConfirmation, false);
  });

  await itAsync("Recognizes 'help_or_guidance' in English", async () => {
    const res = await processSellerMessage({
      message: "How does SheCook assistant work and how can you help me in my kitchen?",
      language: "en",
    });
    assert.strictEqual(res.intent, "help_or_guidance");
    assert.strictEqual(res.language, "en");
    assert.ok(res.response.toLowerCase().includes("help") || res.response.toLowerCase().includes("assist"));
  });

  await itAsync("Recognizes 'add_dish' in Gujarati with extracted entities", async () => {
    const res = await processSellerMessage({
      message: "મારા મેનુમાં નવી ગુજરાતી થાળી 150 રૂપિયામાં ઉમેરો",
      language: "gu",
    });
    assert.strictEqual(res.intent, "add_dish");
    assert.strictEqual(res.language, "gu");
    assert.ok(
      res.entities.dishName?.toLowerCase().includes("ગુજરાતી થાળી") ||
      res.entities.dishName?.toLowerCase().includes("gujarati thali")
    );
    assert.strictEqual(res.entities.price, 150);
  });

  await itAsync("Recognizes 'change_dish_price' in Marathi with extracted price", async () => {
    const res = await processSellerMessage({
      message: "माझ्या वडा पाव ची किंमत 30 रुपये करा",
      language: "mr",
      sellerContext: {
        dishes: [{ id: "dish-1", name: "वडा पाव", price: 20, isAvailable: true }],
      },
    });
    assert.strictEqual(res.intent, "change_dish_price");
    assert.strictEqual(res.language, "mr");
    assert.strictEqual(res.entities.price, 30);
    assert.strictEqual(res.requiresConfirmation, true);
    assert.strictEqual(res.confirmationAction?.actionType, "CHANGE_DISH_PRICE");
  });

  await itAsync("Recognizes 'change_dish_availability' in Hinglish (Sold out)", async () => {
    const res = await processSellerMessage({
      message: "Biryani ko sold out mark kar do",
      language: "hi",
      sellerContext: {
        dishes: [{ id: "dish-2", name: "Biryani", price: 220, isAvailable: true }],
      },
    });
    assert.strictEqual(res.intent, "change_dish_availability");
    assert.strictEqual(res.entities.isAvailable, false);
    assert.strictEqual(res.requiresConfirmation, true);
    assert.strictEqual(res.confirmationAction?.actionType, "CHANGE_DISH_AVAILABILITY");
  });

  await itAsync("Recognizes 'view_seller_availability' in Hindi", async () => {
    const res = await processSellerMessage({
      message: "क्या मेरी रसोई अभी खुली है या बंद?",
      language: "hi",
      sellerContext: {
        isAvailable: true,
      },
    });
    assert.strictEqual(res.intent, "view_seller_availability");
    assert.strictEqual(res.requiresConfirmation, false);
    assert.ok(res.response.length > 0);
  });

  await itAsync("Recognizes 'change_seller_availability' in Marathi (Kitchen band kara)", async () => {
    const res = await processSellerMessage({
      message: "आजचे काम संपले आहे, किचन बंद करा",
      language: "mr",
      sellerContext: {
        isAvailable: true,
      },
    });
    assert.strictEqual(res.intent, "change_seller_availability");
    assert.strictEqual(res.entities.isAvailable, false);
    assert.strictEqual(res.requiresConfirmation, true);
    assert.strictEqual(res.confirmationAction?.actionType, "CHANGE_SELLER_AVAILABILITY");
  });

  await itAsync("Recognizes 'read_new_orders' in English with live context count", async () => {
    const res = await processSellerMessage({
      message: "Do I have any new orders waiting for me?",
      language: "en",
      sellerContext: {
        pendingOrdersCount: 3,
      },
    });
    assert.strictEqual(res.intent, "read_new_orders");
    assert.strictEqual(res.requiresConfirmation, false);
    assert.ok(res.response.includes("3") || res.response.toLowerCase().includes("three"));
  });

  await itAsync("Recognizes 'read_order_details' in Hindi with extracted orderNumber", async () => {
    const res = await processSellerMessage({
      message: "ऑर्डर नंबर SC-1002 की क्या जानकारी है?",
      language: "hi",
    });
    assert.strictEqual(res.intent, "read_order_details");
    assert.strictEqual(res.entities.orderNumber, "SC-1002");
  });

  await itAsync("Recognizes 'explain_order_status' in English", async () => {
    const res = await processSellerMessage({
      message: "What does the 'preparing' order status mean?",
      language: "en",
    });
    assert.strictEqual(res.intent, "explain_order_status");
    assert.strictEqual(res.requiresConfirmation, false);
  });

  await itAsync("Classifies gibberish / out-of-domain queries as 'unsupported_or_unclear'", async () => {
    const res = await processSellerMessage({
      message: "Quantum superposition theory orbital decay trajectory",
      language: "en",
    });
    assert.strictEqual(res.intent, "unsupported_or_unclear");
    assert.strictEqual(res.requiresConfirmation, false);
  });

  // -------------------------------------------------------------------------
  // 4. Multi-turn Conversation & Missing Field Collection
  // -------------------------------------------------------------------------
  console.log("\n[4] Multi-turn Conversation & Missing Field Collection");

  await itAsync("Collects missing fields across turns (Dish Name -> Price -> Confirmation)", async () => {
    // Turn 1: Seller gives only dish name
    const turn1 = await processSellerMessage({
      message: "I want to add a new dish called Paneer Butter Masala",
      language: "en",
    });
    assert.strictEqual(turn1.intent, "add_dish");
    assert.strictEqual(turn1.requiresConfirmation, false);
    assert.ok(turn1.missingFields.includes("price"));

    // Turn 2: Seller provides missing price and portion size
    const turn2 = await processSellerMessage({
      message: "The price is 180 rupees and portion is 1 bowl, category is Curry",
      language: "en",
      conversationHistory: [
        { sender: "seller", text: "I want to add a new dish called Paneer Butter Masala" },
        { sender: "assistant", text: turn1.response },
      ],
    });

    assert.strictEqual(turn2.intent, "add_dish");
    assert.strictEqual(turn2.entities.price, 180);
    assert.strictEqual(turn2.requiresConfirmation, true);
    assert.ok(turn2.confirmationAction);
    assert.strictEqual(turn2.confirmationAction.actionType, "ADD_DISH");
  });

  // -------------------------------------------------------------------------
  // 5. Authenticated HTTP API Route (POST /api/seller/assistant/chat)
  // -------------------------------------------------------------------------
  console.log("\n[5] Authenticated HTTP API Route POST /api/seller/assistant/chat");

  await connectDB();

  // Find or create a test seller and test customer
  let testSellerUser = await User.findOne({ role: "seller" });
  let testSeller = await Seller.findOne();

  if (!testSellerUser || !testSeller) {
    testSellerUser = await User.create({
      name: "Chef Test Task5",
      email: `test_seller_task5_${Date.now()}@shecook.test`,
      passwordHash: "dummyhash123",
      role: "seller",
      isEmailVerified: true,
    });
    testSeller = await Seller.create({
      userId: testSellerUser._id,
      displayName: "Chef Radha Kitchen",
      bio: "Authentic homemade meals",
      cuisineTypes: ["North Indian", "Gujarati"],
      isAvailable: true,
      serviceAreas: ["Mumbai"],
    });
  }

  // Ensure test seller has at least 1 dish
  let testDish = await Dish.findOne({ sellerId: testSeller._id });
  if (!testDish) {
    testDish = await Dish.create({
      sellerId: testSeller._id,
      name: "Special Pav Bhaji",
      description: "Buttery pav with spiced bhaji",
      price: 140,
      currency: "INR",
      portionSize: "2 Pav + Bhaji",
      category: "Snacks",
      imageUrl: "https://example.com/pavbhaji.jpg",
      isAvailable: true,
      isActive: true,
    });
  }

  let testCustomerUser = await User.findOne({ role: "customer" });
  if (!testCustomerUser) {
    testCustomerUser = await User.create({
      name: "Customer Test Task5",
      email: `test_customer_task5_${Date.now()}@shecook.test`,
      passwordHash: "dummyhash123",
      role: "customer",
      isEmailVerified: true,
    });
  }

  const sellerToken = await createSessionToken({
    userId: testSellerUser._id.toString(),
    email: testSellerUser.email,
    name: testSellerUser.name,
    role: "seller",
  });

  const customerToken = await createSessionToken({
    userId: testCustomerUser._id.toString(),
    email: testCustomerUser.email,
    name: testCustomerUser.name,
    role: "customer",
  });

  const { POST: chatRoute } = await import(
    "../src/app/api/seller/assistant/chat/route.ts"
  );

  await itAsync("Rejects unauthenticated request with 401 UNAUTHORIZED", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Hello" }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 401);
  });

  await itAsync("Rejects customer role request with 403 FORBIDDEN", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${customerToken}`,
      },
      body: JSON.stringify({ message: "Hello" }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 403);
  });

  await itAsync("Rejects empty message with 400 MESSAGE_REQUIRED", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: JSON.stringify({ message: "   " }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.error.code, "MESSAGE_REQUIRED");
  });

  await itAsync("Rejects overly long message (>2000 chars) with 400 MESSAGE_TOO_LONG", async () => {
    const longMsg = "a".repeat(2005);
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: JSON.stringify({ message: longMsg }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.error.code, "MESSAGE_TOO_LONG");
  });

  await itAsync("Processes authenticated seller chat and injects real DB menu context", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: JSON.stringify({
        message: "मेरे मेन्यू में कौन से व्यंजन हैं?",
        language: "hi",
      }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.ok(json.data.intent, "Missing intent in response");
    assert.strictEqual(json.data.language, "hi");
    assert.strictEqual(typeof json.data.response, "string");
    // Ensure API response never leaks server API keys or raw credentials
    const jsonStr = JSON.stringify(json);
    assert.ok(!jsonStr.includes("gsk_"), "Security violation: Groq API key found in response!");
  });

  console.log("\n=======================================================");
  console.log(`Summary: ${passedCount} / ${totalCount} tests passed successfully!`);
  console.log("=======================================================\n");
}

runTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Test suite failed:", err);
    process.exit(1);
  });

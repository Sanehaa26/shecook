/**
 * SheCook — Stage 5, Task 9: Multilingual Spoken Responses and Guided Seller Assistance Test Suite
 *
 * Tests:
 * 1. Same-Language Responses:
 *    - English -> English
 *    - Hindi -> Hindi (Devanagari \u0900-\u097F)
 *    - Marathi -> Marathi (Devanagari \u0900-\u097F)
 *    - Gujarati -> Gujarati (\u0A80-\u0AFF)
 *    - No abrupt defaulting to English on actions or errors
 * 2. Guided Seller Assistance (Strictly grounded in real SheCook Dashboard):
 *    - How to add a dish (Menu Dishes -> "+ Add New Dish" button)
 *    - How to update dish price (Menu Dishes -> Pencil/Edit icon)
 *    - How to turn kitchen on/off (Header banner Kitchen Status toggle switch)
 *    - How to view new orders (Orders & Fulfillment -> "Pending" tab)
 *    - Understanding order status lifecycle (Pending -> Confirmed -> Preparing -> Ready -> Out for Delivery -> Delivered)
 * 3. Friendly Conversational Behavior & Etiquette:
 *    - Warm greetings (Namaste, Kem cho, Good morning) addressing the chef
 *    - Gratitude handling (Dhanyawad, Shukriya, Thank you) with polite welcome
 *    - Patient repetition & clarification
 * 4. Spoken Responses & Speech Synthesis Helpers:
 *    - Text sanitization: strips markdown (*, _, #, [ ]), emojis, URLs for clean TTS
 *    - Device voice matching (hi-IN, mr-IN, gu-IN, en-IN)
 *    - Graceful fallback when vernacular voice is absent on device
 *    - Localized welcome greetings for all 4 languages
 * 5. Localized Safe Action Execution Messages:
 *    - formatLocalizedMessage for ADD_DISH, CHANGE_DISH_PRICE, CHANGE_SELLER_AVAILABILITY, UPDATE_ORDER_STATUS across EN, HI, MR, GU
 *    - Localized action cancellation messages across all 4 languages
 *    - Real MongoDB execution verifying localized confirmation in Hindi and Gujarati
 * 6. Error & Missing Information Fallbacks:
 *    - Localized apology for corrupt/unclear input
 *    - Gentle missing field collection in seller's language
 */

import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectDB } from "../src/lib/mongodb.ts";
import { User } from "../src/models/User.ts";
import { Seller } from "../src/models/Seller.ts";
import { Dish } from "../src/models/Dish.ts";
import { Order } from "../src/models/Order.ts";
import { PendingAction } from "../src/models/PendingAction.ts";
import {
  processSellerMessage,
  validateAndSanitizeAssistantOutput,
} from "../src/services/voiceAssistantService.ts";
import {
  formatLocalizedMessage,
  createPendingAction,
  confirmAndExecuteAction,
  cancelPendingAction,
} from "../src/services/actionExecutionService.ts";
import {
  sanitizeTextForSpeech,
  findBestDeviceVoice,
  getWelcomeText,
} from "../src/components/seller/VoiceAssistantModal.tsx";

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
    await new Promise((r) => setTimeout(r, 600)); // Rate limit spacing for Groq API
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
  console.log("\n=========================================================================");
  console.log("SheCook — Stage 5, Task 9: Multilingual Spoken Responses & Guided Help");
  console.log("=========================================================================\n");

  await connectDB();

  // -------------------------------------------------------------------------
  // Setup Test Fixtures: Verified Seller with Dishes & Order
  // -------------------------------------------------------------------------
  const testEmail = `chef.task9.${Date.now()}@example.com`;
  const testUser = await User.create({
    name: "Sunita Ben",
    email: testEmail,
    role: "seller",
    passwordHash: "dummy-hash-for-test",
  });

  const testSeller = await Seller.create({
    userId: testUser._id,
    displayName: "Sunita's Gujarati Rasoi",
    description: "Authentic homemade Gujarati thali and snacks",
    cuisineTypes: ["Gujarati", "Kathiyawadi"],
    publicLocation: "Navrangpura, Ahmedabad",
    isAvailable: true,
  });

  const testDish = await Dish.create({
    sellerId: testSeller._id,
    name: "Gujarati Thali",
    price: 150,
    category: "Thali",
    portionSize: "1 plate",
    description: "Authentic Gujarati Thali with rotli, dal, bhat and shaak",
    imageUrl: "",
    isAvailable: true,
    isActive: true,
  });

  const sellerContext = {
    sellerName: testSeller.displayName,
    dishes: [
      {
        id: testDish._id.toString(),
        name: testDish.name,
        price: testDish.price,
        isAvailable: testDish.isAvailable,
        category: testDish.category,
      },
    ],
    isAvailable: testSeller.isAvailable,
    pendingOrdersCount: 1,
    recentOrders: [
      {
        orderNumber: "ORD-9901",
        orderStatus: "pending",
        totalAmount: 150,
        paymentStatus: "pending",
        paymentMethod: "cod",
        items: [{ name: "Gujarati Thali", quantity: 1 }],
        customerName: "Ramesh Bhai",
      },
    ],
  };

  try {
    // =========================================================================
    // SECTION 1: Speech Synthesis Helpers & Sanitization
    // =========================================================================
    console.log("--- Section 1: Speech Synthesis Helpers & Sanitization ---");

    it("sanitizeTextForSpeech strips markdown formatting characters (*, _, #, `)", () => {
      const raw = "Your dish **Gujarati Thali** has been updated to *₹180* with `#special` recipe!";
      const cleaned = sanitizeTextForSpeech(raw);
      assert.ok(!cleaned.includes("**"));
      assert.ok(!cleaned.includes("*"));
      assert.ok(!cleaned.includes("#"));
      assert.ok(!cleaned.includes("`"));
      assert.ok(cleaned.includes("Gujarati Thali"));
      assert.ok(cleaned.includes("180"));
    });

    it("sanitizeTextForSpeech strips emojis (🙏, 🍳, ✅, ❌, 🎉)", () => {
      const raw = "Namaste Chef! 🙏 Your kitchen is now Open! 🍳✅ Ready for orders! 🎉";
      const cleaned = sanitizeTextForSpeech(raw);
      assert.ok(!cleaned.includes("🙏"));
      assert.ok(!cleaned.includes("🍳"));
      assert.ok(!cleaned.includes("✅"));
      assert.ok(!cleaned.includes("🎉"));
      assert.ok(cleaned.includes("Namaste Chef"));
      assert.ok(cleaned.includes("Your kitchen is now Open"));
    });

    it("sanitizeTextForSpeech extracts readable text from markdown links", () => {
      const raw = "Please review your [Menu Dishes](/seller/dashboard) section.";
      const cleaned = sanitizeTextForSpeech(raw);
      assert.ok(!cleaned.includes("/seller/dashboard"));
      assert.ok(cleaned.includes("Menu Dishes"));
    });

    it("sanitizeTextForSpeech handles empty or whitespace input safely", () => {
      assert.equal(sanitizeTextForSpeech(""), "");
      assert.equal(sanitizeTextForSpeech("   "), "");
    });

    // =========================================================================
    // SECTION 2: Device Voice Selection & Missing Voice Fallback
    // =========================================================================
    console.log("\n--- Section 2: Device Voice Selection & Missing Voice Fallback ---");

    const mockVoices = [
      { name: "Google हिन्दी", lang: "hi-IN", default: false, localService: true, voiceURI: "hi-in-1" },
      { name: "Google Marathi", lang: "mr-IN", default: false, localService: true, voiceURI: "mr-in-1" },
      { name: "Google Gujarati", lang: "gu-IN", default: false, localService: true, voiceURI: "gu-in-1" },
      { name: "Microsoft Heera - English (India)", lang: "en-IN", default: true, localService: true, voiceURI: "en-in-1" },
      { name: "Google US English", lang: "en-US", default: false, localService: true, voiceURI: "en-us-1" },
    ];

    it("findBestDeviceVoice matches exact Hindi voice (hi-IN)", () => {
      const match = findBestDeviceVoice(mockVoices, "hi");
      assert.ok(match.voice);
      assert.equal(match.voice.lang, "hi-IN");
      assert.equal(match.isExactMatch, true);
    });

    it("findBestDeviceVoice matches exact Marathi voice (mr-IN)", () => {
      const match = findBestDeviceVoice(mockVoices, "mr");
      assert.ok(match.voice);
      assert.equal(match.voice.lang, "mr-IN");
      assert.equal(match.isExactMatch, true);
    });

    it("findBestDeviceVoice matches exact Gujarati voice (gu-IN)", () => {
      const match = findBestDeviceVoice(mockVoices, "gu");
      assert.ok(match.voice);
      assert.equal(match.voice.lang, "gu-IN");
      assert.equal(match.isExactMatch, true);
    });

    it("findBestDeviceVoice matches Indian English voice (en-IN) for English/auto", () => {
      const match = findBestDeviceVoice(mockVoices, "en");
      assert.ok(match.voice);
      assert.equal(match.voice.lang, "en-IN");
    });

    it("findBestDeviceVoice detects missing vernacular voice cleanly without throwing", () => {
      // Mock system without Gujarati voice (common on Linux/US Windows setups)
      const voicesWithoutGujarati = mockVoices.filter((v) => !v.lang.startsWith("gu"));
      const match = findBestDeviceVoice(voicesWithoutGujarati, "gu");
      assert.equal(match.voice, null);
      assert.equal(match.isExactMatch, false);
      assert.equal(match.language, "gu");
    });

    it("findBestDeviceVoice handles empty device voices gracefully", () => {
      const match = findBestDeviceVoice([], "hi");
      assert.equal(match.voice, null);
      assert.equal(match.isExactMatch, false);
    });

    // =========================================================================
    // SECTION 3: Localized Welcome Greetings
    // =========================================================================
    console.log("\n--- Section 3: Localized Welcome Greetings ---");

    it("getWelcomeText returns warm English greeting", () => {
      const text = getWelcomeText("en", "Sunita");
      assert.ok(text.includes("Namaste Sunita"));
      assert.ok(text.includes("Hands-Free Kitchen Assistant"));
    });

    it("getWelcomeText returns warm Hindi greeting in Devanagari", () => {
      const text = getWelcomeText("hi", "सुनीता जी");
      assert.ok(text.includes("नमस्ते सुनीता जी"));
      assert.ok(/[\u0900-\u097F]/.test(text));
    });

    it("getWelcomeText returns warm Marathi greeting in Devanagari", () => {
      const text = getWelcomeText("mr", "सुनीता ताई");
      assert.ok(text.includes("सुनीता ताई"));
      assert.ok(/[\u0900-\u097F]/.test(text));
      assert.ok(text.includes("शेकूक हँड्स-फ्री किचन साथी"));
    });

    it("getWelcomeText returns warm Gujarati greeting in Gujarati script", () => {
      const text = getWelcomeText("gu", "સુનિતા બેન");
      assert.ok(text.includes("સુનિતા બેન"));
      assert.ok(/[\u0A80-\u0AFF]/.test(text));
      assert.ok(text.includes("શેકુક હેન્ડ્સ-ફ્રી કિચન સાથી"));
    });

    // =========================================================================
    // SECTION 4: Guided Seller Assistance (Real Dashboard Grounding)
    // =========================================================================
    console.log("\n--- Section 4: Guided Seller Assistance (Real Dashboard Grounding) ---");

    await itAsync("Explains how to add a dish grounded in real dashboard (+ Add New Dish button)", async () => {
      const res = await processSellerMessage({
        message: "How do I add a new dish to my menu?",
        language: "en",
        sellerContext,
      });

      assert.equal(res.intent, "help_or_guidance");
      assert.equal(res.language, "en");
      assert.ok(res.response.length > 20);
      const lower = res.response.toLowerCase();
      // Must refer to real dashboard button / menu dishes
      const mentionsRealFeature =
        lower.includes("add new dish") ||
        lower.includes("menu dishes") ||
        lower.includes("add dish") ||
        lower.includes("dashboard");
      assert.ok(mentionsRealFeature, `Response should mention real dashboard add dish feature: ${res.response}`);
    });

    await itAsync("Explains how to update dish price grounded in real dashboard (Pencil / Edit icon)", async () => {
      const res = await processSellerMessage({
        message: "How can I change or update the price of my dishes?",
        language: "en",
        sellerContext,
      });

      assert.ok(["help_or_guidance", "change_dish_price"].includes(res.intent));
      assert.equal(res.language, "en");
      const lower = res.response.toLowerCase();
      const mentionsRealEdit =
        lower.includes("edit") ||
        lower.includes("pencil") ||
        lower.includes("menu") ||
        lower.includes("dashboard") ||
        lower.includes("price");
      assert.ok(mentionsRealEdit, `Response should mention real edit / price feature: ${res.response}`);
    });

    await itAsync("Explains how to turn kitchen on or off (Kitchen Status toggle in header banner)", async () => {
      const res = await processSellerMessage({
        message: "How do I turn my kitchen on or off on the website?",
        language: "en",
        sellerContext,
      });

      assert.ok(["help_or_guidance", "view_seller_availability", "change_seller_availability"].includes(res.intent));
      assert.equal(res.language, "en");
      const lower = res.response.toLowerCase();
      const mentionsToggle =
        lower.includes("toggle") ||
        lower.includes("switch") ||
        lower.includes("kitchen status") ||
        lower.includes("banner") ||
        lower.includes("header") ||
        lower.includes("dashboard") ||
        lower.includes("open") ||
        lower.includes("closed");
      assert.ok(mentionsToggle, `Response should explain real kitchen status toggle: ${res.response}`);
    });

    await itAsync("Explains how to view new orders (Orders & Fulfillment / Pending tab)", async () => {
      const res = await processSellerMessage({
        message: "Where can I view my new incoming orders on the dashboard?",
        language: "en",
        sellerContext,
      });

      assert.ok(["help_or_guidance", "read_new_orders"].includes(res.intent));
      const lower = res.response.toLowerCase();
      const mentionsOrders =
        lower.includes("order") ||
        lower.includes("pending") ||
        lower.includes("fulfillment") ||
        lower.includes("dashboard");
      assert.ok(mentionsOrders, `Response should explain real orders section: ${res.response}`);
    });

    await itAsync("Explains order status lifecycle accurately (explain_order_status)", async () => {
      const res = await processSellerMessage({
        message: "What is the difference between preparing and ready order status?",
        language: "en",
        sellerContext,
      });

      assert.equal(res.intent, "explain_order_status");
      const lower = res.response.toLowerCase();
      assert.ok(lower.includes("preparing") || lower.includes("cook"));
      assert.ok(lower.includes("ready") || lower.includes("packed") || lower.includes("pickup"));
    });

    // =========================================================================
    // SECTION 5: Multilingual Guidance & Script Preservation (HI, MR, GU)
    // =========================================================================
    console.log("\n--- Section 5: Multilingual Guidance & Script Preservation ---");

    await itAsync("Provides guided help in Hindi when requested in Hindi", async () => {
      const res = await processSellerMessage({
        message: "नया व्यंजन मेन्यू में कैसे जोड़ें?",
        language: "hi",
        sellerContext,
      });

      assert.equal(res.intent, "help_or_guidance");
      assert.equal(res.language, "hi");
      assert.ok(/[\u0900-\u097F]/.test(res.response), "Hindi response must contain Devanagari script");
      assert.ok(res.response.length > 15);
    });

    await itAsync("Provides guided help in Marathi when requested in Marathi", async () => {
      const res = await processSellerMessage({
        message: "किचन बंद किंवा चालू कसे करायचे?",
        language: "mr",
        sellerContext,
      });

      assert.ok(["help_or_guidance", "change_seller_availability", "view_seller_availability"].includes(res.intent));
      assert.equal(res.language, "mr");
      assert.ok(/[\u0900-\u097F]/.test(res.response), "Marathi response must contain Devanagari script");
    });

    await itAsync("Provides guided help in Gujarati when requested in Gujarati script", async () => {
      const res = await processSellerMessage({
        message: "મારી નવી ઓર્ડર ક્યાં જોવા મળશે?",
        language: "gu",
        sellerContext,
      });

      assert.ok(["help_or_guidance", "read_new_orders"].includes(res.intent));
      assert.equal(res.language, "gu");
      assert.ok(/[\u0A80-\u0AFF]/.test(res.response), "Gujarati response must contain Gujarati script");
    });

    // =========================================================================
    // SECTION 6: Conversational Behavior: Greetings, Gratitude & Repetition
    // =========================================================================
    console.log("\n--- Section 6: Conversational Behavior & Etiquette ---");

    await itAsync("Responds warmly and respectfully to Hindi greeting 'Namaste'", async () => {
      const res = await processSellerMessage({
        message: "नमस्ते!",
        language: "hi",
        sellerContext,
      });

      assert.equal(res.intent, "general_conversation");
      assert.equal(res.language, "hi");
      assert.ok(/[\u0900-\u097F]/.test(res.response));
      assert.ok(!res.requiresConfirmation);
    });

    await itAsync("Responds politely to gratitude in Hindi 'Dhanyawad' without switching to English", async () => {
      const res = await processSellerMessage({
        message: "धन्यवाद आपकी मदद के लिए!",
        language: "hi",
        sellerContext,
      });

      assert.equal(res.intent, "general_conversation");
      assert.equal(res.language, "hi");
      assert.ok(/[\u0900-\u097F]/.test(res.response));
      const lower = res.response.toLowerCase();
      // Must not abruptly switch to purely English
      assert.ok(!lower.startsWith("you are welcome in english"));
    });

    await itAsync("Responds warmly to Gujarati greeting 'Kem cho'", async () => {
      const res = await processSellerMessage({
        message: "કેમ છો? આજે રસોડામાં શું મદદ કરી શકો?",
        language: "gu",
        sellerContext,
      });

      assert.ok(["general_conversation", "help_or_guidance"].includes(res.intent));
      assert.equal(res.language, "gu");
      assert.ok(/[\u0A80-\u0AFF]/.test(res.response));
    });

    await itAsync("Handles patient repetition when seller asks for simpler explanation", async () => {
      const conversationHistory = [
        { sender: "seller", text: "How do I turn off my kitchen?", language: "en" },
        { sender: "assistant", text: "You can toggle the switch in the top header banner.", language: "en" },
      ];

      const res = await processSellerMessage({
        message: "I did not understand. Can you explain that more simply?",
        language: "en",
        conversationHistory,
        sellerContext,
      });

      assert.ok(["help_or_guidance", "change_seller_availability"].includes(res.intent));
      assert.equal(res.language, "en");
      assert.ok(res.response.length > 15);
    });

    // =========================================================================
    // SECTION 7: Localized Safe Action Messages & Execution
    // =========================================================================
    console.log("\n--- Section 7: Localized Safe Action Messages & Execution ---");

    it("formatLocalizedMessage formats ADD_DISH across all 4 languages", () => {
      const result = { dish: { name: "Dhokla", price: 80 } };
      const en = formatLocalizedMessage("ADD_DISH", result, "en");
      const hi = formatLocalizedMessage("ADD_DISH", result, "hi");
      const mr = formatLocalizedMessage("ADD_DISH", result, "mr");
      const gu = formatLocalizedMessage("ADD_DISH", result, "gu");

      assert.ok(en.includes('"Dhokla"') && en.includes("₹80"));
      assert.ok(hi.includes("Dhokla") && hi.includes("₹80") && /[\u0900-\u097F]/.test(hi));
      assert.ok(mr.includes("Dhokla") && mr.includes("₹80") && /[\u0900-\u097F]/.test(mr));
      assert.ok(gu.includes("Dhokla") && gu.includes("₹80") && /[\u0A80-\u0AFF]/.test(gu));
    });

    it("formatLocalizedMessage formats CHANGE_DISH_PRICE across all 4 languages", () => {
      const result = { dish: { name: "Thepla", price: 70 }, previousPrice: 60 };
      const en = formatLocalizedMessage("CHANGE_DISH_PRICE", result, "en");
      const hi = formatLocalizedMessage("CHANGE_DISH_PRICE", result, "hi");
      const mr = formatLocalizedMessage("CHANGE_DISH_PRICE", result, "mr");
      const gu = formatLocalizedMessage("CHANGE_DISH_PRICE", result, "gu");

      assert.ok(en.includes('"Thepla"') && en.includes("₹70"));
      assert.ok(hi.includes("Thepla") && hi.includes("₹70") && /[\u0900-\u097F]/.test(hi));
      assert.ok(mr.includes("Thepla") && mr.includes("₹70") && /[\u0900-\u097F]/.test(mr));
      assert.ok(gu.includes("Thepla") && gu.includes("₹70") && /[\u0A80-\u0AFF]/.test(gu));
    });

    it("formatLocalizedMessage formats CHANGE_SELLER_AVAILABILITY across all 4 languages", () => {
      const openResult = { isAvailable: true };
      const closedResult = { isAvailable: false };

      const enOpen = formatLocalizedMessage("CHANGE_SELLER_AVAILABILITY", openResult, "en");
      const hiClosed = formatLocalizedMessage("CHANGE_SELLER_AVAILABILITY", closedResult, "hi");
      const mrOpen = formatLocalizedMessage("CHANGE_SELLER_AVAILABILITY", openResult, "mr");
      const guClosed = formatLocalizedMessage("CHANGE_SELLER_AVAILABILITY", closedResult, "gu");

      assert.ok(enOpen.includes("OPEN"));
      assert.ok(hiClosed.includes("बंद") && /[\u0900-\u097F]/.test(hiClosed));
      assert.ok(mrOpen.includes("सुरू") && /[\u0900-\u097F]/.test(mrOpen));
      assert.ok(guClosed.includes("બંધ") && /[\u0A80-\u0AFF]/.test(guClosed));
    });

    it("formatLocalizedMessage formats UPDATE_ORDER_STATUS across all 4 languages", () => {
      const result = { orderNumber: "ORD-9901", orderStatus: "preparing" };
      const en = formatLocalizedMessage("UPDATE_ORDER_STATUS", result, "en");
      const hi = formatLocalizedMessage("UPDATE_ORDER_STATUS", result, "hi");
      const mr = formatLocalizedMessage("UPDATE_ORDER_STATUS", result, "mr");
      const gu = formatLocalizedMessage("UPDATE_ORDER_STATUS", result, "gu");

      assert.ok(en.includes("ORD-9901") && (en.includes("PREPARING") || en.includes("preparing")));
      assert.ok(hi.includes("ORD-9901") && /[\u0900-\u097F]/.test(hi));
      assert.ok(mr.includes("ORD-9901") && /[\u0900-\u097F]/.test(mr));
      assert.ok(gu.includes("ORD-9901") && /[\u0A80-\u0AFF]/.test(gu));
    });

    await itAsync("confirmAndExecuteAction returns native Hindi confirmation message when language is 'hi'", async () => {
      const pending = await createPendingAction({
        sellerId: testSeller._id.toString(),
        userId: testUser._id.toString(),
        actionType: "CHANGE_DISH_PRICE",
        title: "Update Dish Price",
        description: "Update price of Gujarati Thali to ₹175",
        parameters: {
          dishId: testDish._id.toString(),
          price: 175,
        },
      });

      const executed = await confirmAndExecuteAction({
        actionId: pending.actionId,
        sellerId: testSeller._id.toString(),
        language: "hi",
      });

      assert.equal(executed.success, true);
      assert.ok(/[\u0900-\u097F]/.test(executed.message), "Confirmation message must be in Hindi Devanagari");
      assert.ok(executed.message.includes("175"));

      // Verify in DB
      const updatedDish = await Dish.findById(testDish._id);
      assert.equal(updatedDish.price, 175);
    });

    await itAsync("cancelPendingAction returns native Gujarati cancellation message when language is 'gu'", async () => {
      const pending = await createPendingAction({
        sellerId: testSeller._id.toString(),
        userId: testUser._id.toString(),
        actionType: "CHANGE_SELLER_AVAILABILITY",
        title: "Toggle Kitchen Status",
        description: "Close kitchen for new orders",
        parameters: { isAvailable: false },
      });

      const cancelled = await cancelPendingAction({
        actionId: pending.actionId,
        sellerId: testSeller._id.toString(),
        language: "gu",
      });

      assert.equal(cancelled.success, true);
      assert.ok(/[\u0A80-\u0AFF]/.test(cancelled.message), "Cancellation message must be in Gujarati script");

      const dbDoc = await PendingAction.findById(pending._id);
      assert.equal(dbDoc.status, "cancelled");
    });

    // =========================================================================
    // SECTION 8: Error Responses & Localized Fallbacks
    // =========================================================================
    console.log("\n--- Section 8: Error Responses & Fallback Sanitization ---");

    it("validateAndSanitizeAssistantOutput returns localized fallback apology when rawJson is null", () => {
      const hiFallback = validateAndSanitizeAssistantOutput(null, "asdf", "hi");
      assert.equal(hiFallback.intent, "unsupported_or_unclear");
      assert.equal(hiFallback.language, "hi");
      assert.ok(/[\u0900-\u097F]/.test(hiFallback.response));

      const mrFallback = validateAndSanitizeAssistantOutput(null, "asdf", "mr");
      assert.equal(mrFallback.language, "mr");
      assert.ok(/[\u0900-\u097F]/.test(mrFallback.response));

      const guFallback = validateAndSanitizeAssistantOutput(null, "asdf", "gu");
      assert.equal(guFallback.language, "gu");
      assert.ok(/[\u0A80-\u0AFF]/.test(guFallback.response));

      const enFallback = validateAndSanitizeAssistantOutput(null, "asdf", "en");
      assert.equal(enFallback.language, "en");
      assert.ok(enFallback.response.includes("sorry"));
    });

    it("validateAndSanitizeAssistantOutput returns localized default response when model gives empty string", () => {
      const rawEmpty = { intent: "general_conversation", language: "hi", response: "" };
      const sanitized = validateAndSanitizeAssistantOutput(rawEmpty, "hello", "hi");
      assert.equal(sanitized.language, "hi");
      assert.ok(/[\u0900-\u097F]/.test(sanitized.response));
      assert.ok(sanitized.response.includes("अनुरोध"));
    });
  } finally {
    // Clean up test fixtures
    await PendingAction.deleteMany({ sellerId: testSeller._id });
    await Order.deleteMany({ sellerId: testSeller._id });
    await Dish.deleteMany({ sellerId: testSeller._id });
    await Seller.deleteOne({ _id: testSeller._id });
    await User.deleteOne({ _id: testUser._id });
    await mongoose.disconnect();
  }

  console.log("\n=========================================================================");
  console.log(`SheCook — Stage 5, Task 9 Tests Complete: ${passedCount} / ${totalCount} Passed`);
  console.log("=========================================================================\n");
}

runTestSuite().catch((err) => {
  console.error("Test Suite Fatal Error:", err);
  process.exit(1);
});

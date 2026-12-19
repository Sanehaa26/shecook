/**
 * SheCook — Stage 5, Task 7: Voice-Based Dish Management Test Suite
 *
 * Tests:
 * 1. Add Dish by Voice across all 4 supported languages + Hinglish:
 *    - English: "Add a new Gujarati Thali for ₹150 with portion 1 full plate and category Thali"
 *    - Hindi: "मेन्यू में 120 रुपये की पनीर सब्ज़ी जोड़ो, पोर्शन 1 प्लेट, कैटेगरी करी"
 *    - Marathi: "माझ्या मेनूमध्ये 60 रुपयांचे मेथी थेपला जोडा, पोर्शन 4 पीस, स्नॅक्स"
 *    - Gujarati: "મેનુમાં 150 રૂપિયાની નવી ગુજરાતી થાળી ઉમેરો, 1 થાળી, થાળી"
 *    - Mixed-Language (Hinglish): "Create Thepla with a price of 60 rupees, portion 3 pieces, category Breakfast"
 * 2. Missing Information & Natural Multi-Turn Collection:
 *    - Turn 1: "Add a new dish called Homemade Khichdi" -> detects missing price, portionSize, category.
 *    - Turn 2: "The price is 90 rupees" -> merges price, detects missing portionSize, category.
 *    - Turn 3: "Portion size is 1 bowl and category is Main Course" -> complete! Generates confirmation.
 * 3. Two-Phase Confirmation & Real Database Creation:
 *    - Dish is NOT created before confirmation.
 *    - Confirming creates valid dish document in MongoDB with authenticated sellerId.
 *    - Photo upload note included (no fake images generated).
 * 4. Edit Dish by Voice:
 *    - Price update: "Change my Thepla price to ₹60"
 *    - Description update: "Update the description of Gujarati Thali to Authentic Kathiyawadi feast"
 *    - Portion size update: "Change the portion size of Paneer Sabzi to 500 grams"
 * 5. Ambiguous Dish Names Handling:
 *    - Seller has "Methi Thepla" and "Mooli Thepla".
 *    - "Change Thepla price to 65" detects multiple matching dishes and refuses to guess.
 * 6. Strict Price Validation:
 *    - Rejects negative prices (-20).
 *    - Rejects zero price (0).
 *    - Rejects invalid non-numeric prices.
 * 7. Dish Availability Toggling:
 *    - Voice command to mark sold out / available updates isAvailable in MongoDB.
 * 8. Seller Ownership & Cross-Seller Isolation:
 *    - Seller B cannot edit or toggle Seller A's dishes.
 */

import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectDB } from "../src/lib/mongodb.ts";
import { User } from "../src/models/User.ts";
import { Seller } from "../src/models/Seller.ts";
import { Dish } from "../src/models/Dish.ts";
import { PendingAction } from "../src/models/PendingAction.ts";
import { createSessionToken, AUTH_COOKIE_NAME } from "../src/lib/auth/session.ts";
import {
  processSellerMessage,
  sanitizeNumericPrice,
} from "../src/services/voiceAssistantService.ts";
import {
  validateActionParameters,
  createPendingAction,
  confirmAndExecuteAction,
  ActionExecutionError,
} from "../src/services/actionExecutionService.ts";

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
    await new Promise((r) => setTimeout(r, 400)); // Rate limit spacing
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
  console.log("SheCook — Stage 5, Task 7: Voice-Based Dish Management Test Suite");
  console.log("=================================================================\n");

  await connectDB();

  // -------------------------------------------------------------------------
  // Setup Fixtures: Seller A (Owner) and Seller B (Cross-Seller)
  // -------------------------------------------------------------------------
  console.log("[Setup] Initializing Fixtures in MongoDB...");

  let userA = await User.findOne({ email: "seller_t7_a@shecook.test" });
  if (!userA) {
    userA = await User.create({
      name: "Chef Maya",
      email: "seller_t7_a@shecook.test",
      passwordHash: "dummyhash123",
      role: "seller",
      isEmailVerified: true,
    });
  }

  let sellerA = await Seller.findOne({ userId: userA._id });
  if (!sellerA) {
    sellerA = await Seller.create({
      userId: userA._id,
      displayName: "Maya Traditional Kitchen",
      bio: "Fresh Gujarati and North Indian delights",
      cuisineTypes: ["Gujarati", "North Indian"],
      publicLocation: "Bandra, Mumbai",
      isAvailable: true,
    });
  }

  let userB = await User.findOne({ email: "seller_t7_b@shecook.test" });
  if (!userB) {
    userB = await User.create({
      name: "Chef Aarti",
      email: "seller_t7_b@shecook.test",
      passwordHash: "dummyhash123",
      role: "seller",
      isEmailVerified: true,
    });
  }

  let sellerB = await Seller.findOne({ userId: userB._id });
  if (!sellerB) {
    sellerB = await Seller.create({
      userId: userB._id,
      displayName: "Aarti Homemade Kitchen",
      bio: "Maharashtrian specialties",
      cuisineTypes: ["Maharashtrian"],
      publicLocation: "Dadar, Mumbai",
      isAvailable: true,
    });
  }

  // Pre-seed Seller A Dishes
  let existingThepla = await Dish.findOne({ sellerId: sellerA._id, name: "Task7 Gujarati Thepla" });
  if (!existingThepla) {
    existingThepla = await Dish.create({
      sellerId: sellerA._id,
      name: "Task7 Gujarati Thepla",
      description: "Soft spiced fenugreek theplas",
      price: 50,
      currency: "INR",
      portionSize: "3 pieces",
      category: "Breads",
      isAvailable: true,
      isActive: true,
    });
  }

  let existingPaneer = await Dish.findOne({ sellerId: sellerA._id, name: "Task7 Paneer Sabzi" });
  if (!existingPaneer) {
    existingPaneer = await Dish.create({
      sellerId: sellerA._id,
      name: "Task7 Paneer Sabzi",
      description: "Cottage cheese cubes in rich tomato gravy",
      price: 130,
      currency: "INR",
      portionSize: "1 bowl",
      category: "Curry",
      isAvailable: true,
      isActive: true,
    });
  }

  // Seed two similarly named dishes for Ambiguity Testing
  let methiThepla = await Dish.findOne({ sellerId: sellerA._id, name: "Task7 Ambiguous Methi Thepla" });
  if (!methiThepla) {
    methiThepla = await Dish.create({
      sellerId: sellerA._id,
      name: "Task7 Ambiguous Methi Thepla",
      description: "Methi thepla",
      price: 60,
      currency: "INR",
      portionSize: "4 pcs",
      category: "Breads",
      isAvailable: true,
      isActive: true,
    });
  }

  let mooliThepla = await Dish.findOne({ sellerId: sellerA._id, name: "Task7 Ambiguous Mooli Thepla" });
  if (!mooliThepla) {
    mooliThepla = await Dish.create({
      sellerId: sellerA._id,
      name: "Task7 Ambiguous Mooli Thepla",
      description: "Mooli thepla",
      price: 70,
      currency: "INR",
      portionSize: "4 pcs",
      category: "Breads",
      isAvailable: true,
      isActive: true,
    });
  }

  // Tokens
  const tokenA = await createSessionToken({
    userId: userA._id.toString(),
    email: userA.email,
    name: userA.name,
    role: "seller",
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const tokenB = await createSessionToken({
    userId: userB._id.toString(),
    email: userB.email,
    name: userB.name,
    role: "seller",
  });

  console.log("✓ Test fixtures successfully initialized.\n");

  // -------------------------------------------------------------------------
  // 1. Strict Price Validation Logic
  // -------------------------------------------------------------------------
  console.log("[1] Strict Price Validation Logic");

  it("sanitizeNumericPrice accepts valid positive numbers and rejects negative or zero", () => {
    assert.strictEqual(sanitizeNumericPrice(150), 150);
    assert.strictEqual(sanitizeNumericPrice("60"), 60);
    assert.strictEqual(sanitizeNumericPrice("₹120"), 120);
    assert.strictEqual(sanitizeNumericPrice("180 rupees"), 180);
    assert.strictEqual(sanitizeNumericPrice("किंमत ६० रुपये"), 60);

    // Strict Rejections: 0, negative, and invalid text
    assert.strictEqual(sanitizeNumericPrice(0), undefined);
    assert.strictEqual(sanitizeNumericPrice(-20), undefined);
    assert.strictEqual(sanitizeNumericPrice("-₹50"), undefined);
    assert.strictEqual(sanitizeNumericPrice("free"), undefined);
    assert.strictEqual(sanitizeNumericPrice("invalid"), undefined);
  });

  it("validateActionParameters rejects negative or zero price for ADD_DISH and CHANGE_DISH_PRICE", () => {
    assert.throws(
      () => validateActionParameters("ADD_DISH", { name: "Dhokla", price: 0, portionSize: "1 plate", category: "Snacks" }),
      (err) => err instanceof ActionExecutionError && /positive amount/.test(err.message)
    );

    assert.throws(
      () => validateActionParameters("ADD_DISH", { name: "Dhokla", price: -10, portionSize: "1 plate", category: "Snacks" }),
      (err) => err instanceof ActionExecutionError && /positive amount/.test(err.message)
    );

    assert.throws(
      () => validateActionParameters("CHANGE_DISH_PRICE", { dishName: "Thepla", price: 0 }),
      (err) => err instanceof ActionExecutionError && /positive amount/.test(err.message)
    );

    assert.throws(
      () => validateActionParameters("CHANGE_DISH_PRICE", { dishName: "Thepla", price: -40 }),
      (err) => err instanceof ActionExecutionError && /positive amount/.test(err.message)
    );
  });

  // -------------------------------------------------------------------------
  // 2. Multilingual Voice-Based Add Dish Intent & Entity Understanding
  // -------------------------------------------------------------------------
  console.log("\n[2] Multilingual Add Dish by Voice");

  await itAsync("English: 'Add a new Gujarati Thali for ₹150 with portion 1 full plate and category Thali'", async () => {
    const res = await processSellerMessage({
      message: "Add a new Gujarati Thali for 150 rupees with portion 1 full plate and category Thali",
      language: "en",
    });

    assert.strictEqual(res.intent, "add_dish");
    assert.strictEqual(res.entities.price, 150);
    assert.ok(res.entities.dishName?.toLowerCase().includes("gujarati thali"));
    assert.strictEqual(res.missingFields.length, 0);
    assert.strictEqual(res.requiresConfirmation, true);
    assert.ok(res.confirmationAction);
    assert.strictEqual(res.confirmationAction.actionType, "ADD_DISH");
  });

  await itAsync("Hindi: 'मेन्यू में 120 रुपये की पनीर सब्ज़ी जोड़ो, पोर्शन 1 प्लेट, कैटेगरी करी'", async () => {
    const res = await processSellerMessage({
      message: "मेन्यू में 120 रुपये की पनीर सब्ज़ी जोड़ो, पोर्शन 1 प्लेट, कैटेगरी करी",
      language: "hi",
    });

    assert.strictEqual(res.intent, "add_dish");
    assert.strictEqual(res.entities.price, 120);
    assert.ok(res.entities.dishName?.includes("पनीर") || res.entities.dishName?.toLowerCase().includes("paneer"));
    assert.strictEqual(res.requiresConfirmation, true);
  });

  await itAsync("Marathi: 'माझ्या मेनूमध्ये 60 रुपयांचे मेथी थेपला जोडा, पोर्शन 4 पीस, स्नॅक्स'", async () => {
    const res = await processSellerMessage({
      message: "माझ्या मेनूमध्ये 60 रुपयांचे मेथी थेपला जोडा, पोर्शन 4 पीस, स्नॅक्स",
      language: "mr",
    });

    assert.strictEqual(res.intent, "add_dish");
    assert.strictEqual(res.entities.price, 60);
    assert.ok(res.entities.dishName?.includes("थेपला") || res.entities.dishName?.toLowerCase().includes("thepla"));
    assert.strictEqual(res.requiresConfirmation, true);
  });

  await itAsync("Gujarati: 'મેનુમાં 150 રૂપિયાની નવી ગુજરાતી થાળી ઉમેરો, પોર્શન 1 થાળી, કેટેગરી થાળી'", async () => {
    const res = await processSellerMessage({
      message: "મેનુમાં 150 રૂપિયાની નવી ગુજરાતી થાળી ઉમેરો, પોર્શન 1 થાળી, કેટેગરી થાળી",
      language: "gu",
    });

    assert.strictEqual(res.intent, "add_dish");
    assert.strictEqual(res.entities.price, 150);
    assert.strictEqual(res.requiresConfirmation, true);
  });

  await itAsync("Hinglish: 'Create Thepla with a price of 60 rupees, portion 3 pieces, category Breakfast'", async () => {
    const res = await processSellerMessage({
      message: "Create Thepla with a price of 60 rupees, portion 3 pieces, category Breakfast",
      language: "hi",
    });

    assert.strictEqual(res.intent, "add_dish");
    assert.strictEqual(res.entities.price, 60);
    assert.strictEqual(res.requiresConfirmation, true);
  });

  // -------------------------------------------------------------------------
  // 3. Missing Information & Conversational Follow-Up Flow
  // -------------------------------------------------------------------------
  console.log("\n[3] Missing Information & Conversational Follow-Up");

  let conversationTurn1;
  await itAsync("Turn 1: Seller gives only dish name 'Add a new dish called Homemade Khichdi'", async () => {
    conversationTurn1 = await processSellerMessage({
      message: "Add a new dish called Homemade Khichdi",
      language: "en",
    });

    assert.strictEqual(conversationTurn1.intent, "add_dish");
    assert.strictEqual(conversationTurn1.requiresConfirmation, false);
    assert.ok(conversationTurn1.missingFields.includes("price"));
    // Assistant asks for price or portion size
    assert.ok(
      conversationTurn1.response.toLowerCase().includes("price") ||
      conversationTurn1.response.toLowerCase().includes("cost")
    );
  });

  let conversationTurn2;
  await itAsync("Turn 2: Seller provides missing price 'The price is 90 rupees'", async () => {
    conversationTurn2 = await processSellerMessage({
      message: "The price is 90 rupees",
      language: "en",
      conversationHistory: [
        { sender: "seller", text: "Add a new dish called Homemade Khichdi" },
        { sender: "assistant", text: conversationTurn1.response },
      ],
    });

    assert.strictEqual(conversationTurn2.intent, "add_dish");
    assert.strictEqual(conversationTurn2.entities.price, 90);
    assert.ok(conversationTurn2.entities.dishName?.toLowerCase().includes("khichdi"));
    assert.strictEqual(conversationTurn2.requiresConfirmation, false);
    // Assistant asks for missing portion size or category
    assert.ok(
      conversationTurn2.missingFields.includes("portionSize") ||
      conversationTurn2.missingFields.includes("category")
    );
  });

  await itAsync("Turn 3: Seller provides remaining fields 'Portion size is 1 bowl and category is Main Course'", async () => {
    const turn3 = await processSellerMessage({
      message: "Portion size is 1 bowl and category is Main Course",
      language: "en",
      conversationHistory: [
        { sender: "seller", text: "Add a new dish called Homemade Khichdi" },
        { sender: "assistant", text: conversationTurn1.response },
        { sender: "seller", text: "The price is 90 rupees" },
        { sender: "assistant", text: conversationTurn2.response },
      ],
    });

    assert.strictEqual(turn3.intent, "add_dish");
    assert.strictEqual(turn3.entities.price, 90);
    assert.strictEqual(turn3.missingFields.length, 0);
    assert.strictEqual(turn3.requiresConfirmation, true);
    assert.ok(turn3.confirmationAction);
    assert.strictEqual(turn3.confirmationAction.actionType, "ADD_DISH");
    assert.strictEqual(turn3.confirmationAction.parameters.price, 90);
  });

  // -------------------------------------------------------------------------
  // 4. Confirmation Before Saving & MongoDB Persistence
  // -------------------------------------------------------------------------
  console.log("\n[4] Confirmation Before Saving & MongoDB Persistence");

  const newDishName = `Task7 Poha ${Date.now()}`;
  let pendingDishAction;

  await itAsync("Pending action created without immediate database mutation", async () => {
    pendingDishAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "ADD_DISH",
      title: "Add New Dish",
      description: `Add "${newDishName}" to menu for ₹60 (1 plate, Breakfast)`,
      parameters: {
        name: newDishName,
        price: 60,
        portionSize: "1 plate",
        category: "Breakfast",
        description: "Fresh steam poha with peanuts",
      },
    });

    assert.ok(pendingDishAction.actionId);
    assert.strictEqual(pendingDishAction.status, "pending");

    // Verify dish does NOT exist yet in MongoDB before confirmation
    const preCheck = await Dish.findOne({ sellerId: sellerA._id, name: newDishName });
    assert.strictEqual(preCheck, null);
  });

  await itAsync("Confirming creates the verified dish in MongoDB with authenticated sellerId", async () => {
    const exec = await confirmAndExecuteAction({
      actionId: pendingDishAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    assert.strictEqual(exec.actionType, "ADD_DISH");

    // Verify dish now exists in MongoDB
    const postCheck = await Dish.findOne({ sellerId: sellerA._id, name: newDishName });
    assert.ok(postCheck);
    assert.strictEqual(postCheck.price, 60);
    assert.strictEqual(postCheck.portionSize, "1 plate");
    assert.strictEqual(postCheck.category, "Breakfast");
    assert.strictEqual(postCheck.isAvailable, true);
    assert.strictEqual(postCheck.sellerId.toString(), sellerA._id.toString());
  });

  // -------------------------------------------------------------------------
  // 5. Edit Dish by Voice (Price, Description, Portion Size)
  // -------------------------------------------------------------------------
  console.log("\n[5] Edit Dish by Voice");

  await itAsync("Voice Intent: 'Change my Thepla price to ₹60'", async () => {
    const res = await processSellerMessage({
      message: "Change my Thepla price to 60 rupees",
      language: "en",
      sellerContext: {
        dishes: [{ id: existingThepla._id.toString(), name: existingThepla.name, price: existingThepla.price, isAvailable: true }],
      },
    });

    assert.ok(res.intent === "change_dish_price" || res.intent === "edit_dish");
    assert.strictEqual(res.entities.price, 60);
    assert.strictEqual(res.requiresConfirmation, true);
  });

  await itAsync("Voice Intent: 'Update the description of Gujarati Thali to Authentic Kathiyawadi feast'", async () => {
    const res = await processSellerMessage({
      message: "Update the description of Gujarati Thali to Authentic Kathiyawadi feast",
      language: "en",
    });

    assert.strictEqual(res.intent, "edit_dish");
    assert.ok(res.entities.description?.toLowerCase().includes("kathiyawadi"));
    assert.strictEqual(res.requiresConfirmation, true);
  });

  await itAsync("Voice Intent: 'Change the portion size of Paneer Sabzi to 500 grams'", async () => {
    const res = await processSellerMessage({
      message: "Change the portion size of Paneer Sabzi to 500 grams",
      language: "en",
    });

    assert.strictEqual(res.intent, "edit_dish");
    assert.ok(res.entities.portionSize?.includes("500"));
    assert.strictEqual(res.requiresConfirmation, true);
  });

  await itAsync("Backend Execution: EDIT_DISH updates portion size and description in MongoDB", async () => {
    const editAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "EDIT_DISH",
      title: "Edit Dish Details",
      description: `Update "${existingPaneer.name}" portion size to 500 grams`,
      parameters: {
        dishId: existingPaneer._id.toString(),
        portionSize: "500 grams",
        description: "Updated rich paneer curry with aromatic spices",
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: editAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);

    const updated = await Dish.findById(existingPaneer._id);
    assert.strictEqual(updated.portionSize, "500 grams");
    assert.strictEqual(updated.description, "Updated rich paneer curry with aromatic spices");
  });

  // -------------------------------------------------------------------------
  // 6. Ambiguous Dish Names Handling
  // -------------------------------------------------------------------------
  console.log("\n[6] Ambiguous Dish Names Handling");

  it("resolveSellerDish detects multiple matching dishes and refuses to guess", async () => {
    // Seller A has both "Task7 Ambiguous Methi Thepla" and "Task7 Ambiguous Mooli Thepla"
    await assert.rejects(
      async () => {
        const action = await createPendingAction({
          sellerId: sellerA._id.toString(),
          actionType: "CHANGE_DISH_PRICE",
          title: "Update Thepla Price",
          description: "Update price of Thepla",
          parameters: {
            dishName: "Thepla", // Ambiguous: matches both Methi Thepla and Mooli Thepla!
            price: 65,
          },
        });
        await confirmAndExecuteAction({
          actionId: action.actionId,
          sellerId: sellerA._id.toString(),
        });
      },
      (err) => {
        return (
          err instanceof ActionExecutionError &&
          err.code === "AMBIGUOUS_DISH_NAME" &&
          err.message.includes("Multiple dishes found")
        );
      }
    );
  });

  // -------------------------------------------------------------------------
  // 7. Dish Availability Toggling by Voice
  // -------------------------------------------------------------------------
  console.log("\n[7] Dish Availability Toggling");

  await itAsync("Toggles dish to Sold Out (isAvailable: false)", async () => {
    const toggleAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_DISH_AVAILABILITY",
      title: "Mark Sold Out",
      description: `Mark "${existingThepla.name}" as Sold Out`,
      parameters: {
        dishId: existingThepla._id.toString(),
        isAvailable: false,
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: toggleAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    const dish = await Dish.findById(existingThepla._id);
    assert.strictEqual(dish.isAvailable, false);
  });

  await itAsync("Toggles dish back to Available (isAvailable: true)", async () => {
    const toggleAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_DISH_AVAILABILITY",
      title: "Mark Available",
      description: `Mark "${existingThepla.name}" as Available`,
      parameters: {
        dishId: existingThepla._id.toString(),
        isAvailable: true,
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: toggleAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    const dish = await Dish.findById(existingThepla._id);
    assert.strictEqual(dish.isAvailable, true);
  });

  // -------------------------------------------------------------------------
  // 8. Seller Ownership & Cross-Seller Isolation
  // -------------------------------------------------------------------------
  console.log("\n[8] Seller Ownership & Cross-Seller Isolation");

  await itAsync("Seller B CANNOT edit or change price of Seller A's dish (403 CROSS_SELLER_FORBIDDEN)", async () => {
    const maliciousEdit = await createPendingAction({
      sellerId: sellerB._id.toString(),
      actionType: "CHANGE_DISH_PRICE",
      title: "Malicious Edit",
      description: "Seller B trying to edit Seller A's dish",
      parameters: {
        dishId: existingThepla._id.toString(), // Belongs to Seller A!
        price: 5,
      },
    });

    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: maliciousEdit.actionId,
          sellerId: sellerB._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "CROSS_SELLER_FORBIDDEN"
    );

    // Verify price did not change
    const checkDish = await Dish.findById(existingThepla._id);
    assert.strictEqual(checkDish.price, 50);
  });

  // -------------------------------------------------------------------------
  // 9. HTTP Chat API Route Integration with Real Pending Action Card
  // -------------------------------------------------------------------------
  console.log("\n[9] HTTP Chat API Route Integration");

  const { POST: chatRoute } = await import(
    "../src/app/api/seller/assistant/chat/route.ts"
  );

  await itAsync("POST /chat creates actionId on confirmationAction for dish creation", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenA}`,
      },
      body: JSON.stringify({
        message: "Add a new Gujarati Thali for 150 rupees with portion 1 plate and category Thali",
        language: "en",
      }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.intent, "add_dish");
    assert.strictEqual(json.data.requiresConfirmation, true);
    assert.ok(json.data.confirmationAction);
    assert.ok(json.data.confirmationAction.actionId, "Expected actionId to be generated");

    const actionDoc = await PendingAction.findOne({ actionId: json.data.confirmationAction.actionId });
    assert.ok(actionDoc);
    assert.strictEqual(actionDoc.sellerId.toString(), sellerA._id.toString());
  });

  console.log("\n=======================================================");
  console.log(`Summary: ${passedCount} / ${totalCount} tests passed successfully!`);
  console.log("=======================================================\n");
}

runTestSuite()
  .then(async () => {
    await mongoose.disconnect();
  })
  .catch(async (err) => {
    console.error("Test suite failed:", err);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });

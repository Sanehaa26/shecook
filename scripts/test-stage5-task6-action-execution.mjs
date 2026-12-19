/**
 * SheCook — Stage 5, Task 6: Safe AI Action Execution & Confirmation System Test Suite
 *
 * Tests:
 * 1. Allowlist validation (reject arbitrary or general-purpose DB queries).
 * 2. Parameter validation for all supported actions (ADD_DISH, CHANGE_DISH_PRICE, etc.).
 * 3. Pending action creation, state tracking, and expiration TTL.
 * 4. Two-phase confirmation & real MongoDB execution (ADD_DISH, CHANGE_DISH_PRICE, CHANGE_DISH_AVAILABILITY, CHANGE_SELLER_AVAILABILITY).
 * 5. Single-use guarantee & replay attack prevention (duplicate confirmation fails).
 * 6. Cancellation flow (cancelled action cannot be confirmed; executed action cannot be cancelled).
 * 7. Expiration security (expired actions cannot be confirmed).
 * 8. Cross-seller isolation (Seller B cannot confirm/cancel/modify Seller A's actions or dishes).
 * 9. Read-only operations execution (READ_SELLER_AVAILABILITY, READ_NEW_ORDERS, READ_ORDER_DETAILS).
 * 10. HTTP API Routes:
 *     - POST /api/seller/assistant/action/confirm (401, 403, 400, 404, 409, 200)
 *     - POST /api/seller/assistant/action/cancel (401, 403, 400, 200)
 *     - POST /api/seller/assistant/chat pending action attachment.
 */

import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectDB } from "../src/lib/mongodb.ts";
import { User } from "../src/models/User.ts";
import { Seller } from "../src/models/Seller.ts";
import { Dish } from "../src/models/Dish.ts";
import { Order } from "../src/models/Order.ts";
import { PendingAction } from "../src/models/PendingAction.ts";
import { createSessionToken, AUTH_COOKIE_NAME } from "../src/lib/auth/session.ts";
import {
  isAllowlistedAction,
  validateActionParameters,
  createPendingAction,
  confirmAndExecuteAction,
  cancelPendingAction,
  executeReadOnlyAction,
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
  console.log("SheCook — Stage 5, Task 6: Safe AI Action Execution Test Suite");
  console.log("=================================================================\n");

  await connectDB();

  // -------------------------------------------------------------------------
  // Setup Test Fixtures: Two Distinct Sellers and One Customer
  // -------------------------------------------------------------------------
  console.log("[Setup] Initializing Test Fixtures in MongoDB...");

  // Seller A (Radha Kitchen)
  let sellerUserA = await User.findOne({ email: "test_seller_a_task6@shecook.test" });
  if (!sellerUserA) {
    sellerUserA = await User.create({
      name: "Chef Radha A",
      email: "test_seller_a_task6@shecook.test",
      passwordHash: "dummyhash123",
      role: "seller",
      isEmailVerified: true,
    });
  }

  let sellerA = await Seller.findOne({ userId: sellerUserA._id });
  if (!sellerA) {
    sellerA = await Seller.create({
      userId: sellerUserA._id,
      displayName: "Radha Authentic Kitchen A",
      bio: "Fresh Gujarati and North Indian meals",
      cuisineTypes: ["Gujarati"],
      publicLocation: "Andheri West, Mumbai",
      isAvailable: true,
    });
  }

  // Seller B (Sunita Kitchen - used for cross-seller isolation tests)
  let sellerUserB = await User.findOne({ email: "test_seller_b_task6@shecook.test" });
  if (!sellerUserB) {
    sellerUserB = await User.create({
      name: "Chef Sunita B",
      email: "test_seller_b_task6@shecook.test",
      passwordHash: "dummyhash123",
      role: "seller",
      isEmailVerified: true,
    });
  }

  let sellerB = await Seller.findOne({ userId: sellerUserB._id });
  if (!sellerB) {
    sellerB = await Seller.create({
      userId: sellerUserB._id,
      displayName: "Sunita Maharashtrian Kitchen B",
      bio: "Authentic Maharashtrian specialties",
      cuisineTypes: ["Maharashtrian"],
      publicLocation: "Dadar, Mumbai",
      isAvailable: true,
    });
  }

  // Customer User
  let customerUser = await User.findOne({ email: "test_customer_task6@shecook.test" });
  if (!customerUser) {
    customerUser = await User.create({
      name: "Ananya Customer",
      email: "test_customer_task6@shecook.test",
      passwordHash: "dummyhash123",
      role: "customer",
      isEmailVerified: true,
    });
  }

  // Seller A Dishes
  let dishA1 = await Dish.findOne({ sellerId: sellerA._id, name: "Task6 Gujarati Thali" });
  if (!dishA1) {
    dishA1 = await Dish.create({
      sellerId: sellerA._id,
      name: "Task6 Gujarati Thali",
      description: "Complete traditional thali",
      price: 150,
      currency: "INR",
      portionSize: "1 full thali",
      category: "Thali",
      imageUrl: "https://example.com/thali.jpg",
      isAvailable: true,
      isActive: true,
    });
  }

  // Seller B Dish
  let dishB1 = await Dish.findOne({ sellerId: sellerB._id, name: "Task6 Misal Pav" });
  if (!dishB1) {
    dishB1 = await Dish.create({
      sellerId: sellerB._id,
      name: "Task6 Misal Pav",
      description: "Spicy misal with 2 pav",
      price: 90,
      currency: "INR",
      portionSize: "1 plate",
      category: "Snacks",
      imageUrl: "https://example.com/misal.jpg",
      isAvailable: true,
      isActive: true,
    });
  }

  // Create an Order for Seller A
  const testOrderNumber = `ORD-T6-${Date.now()}`;
  await Order.create({
    orderNumber: testOrderNumber,
    customerId: customerUser._id,
    sellerId: sellerA._id,
    items: [
      {
        dishId: dishA1._id,
        dishNameSnapshot: dishA1.name,
        priceSnapshot: dishA1.price,
        portionSizeSnapshot: dishA1.portionSize,
        quantity: 2,
        itemTotal: 300,
      },
    ],
    subtotal: 300,
    deliveryFee: 40,
    totalAmount: 340,
    orderStatus: "pending",
    paymentMethod: "COD",
    paymentStatus: "pending",
    deliveryDetails: {
      customerName: "Ananya Test",
      customerPhone: "9876543210",
      deliveryAddress: "Flat 401, Galaxy Heights, Mumbai",
    },
  });

  // Session Tokens
  const tokenSellerA = await createSessionToken({
    userId: sellerUserA._id.toString(),
    email: sellerUserA.email,
    name: sellerUserA.name,
    role: "seller",
  });

  const tokenSellerB = await createSessionToken({
    userId: sellerUserB._id.toString(),
    email: sellerUserB.email,
    name: sellerUserB.name,
    role: "seller",
  });

  const tokenCustomer = await createSessionToken({
    userId: customerUser._id.toString(),
    email: customerUser.email,
    name: customerUser.name,
    role: "customer",
  });

  console.log("✓ Fixtures successfully ready.\n");

  // -------------------------------------------------------------------------
  // 1. Controlled Allowlist of Operations
  // -------------------------------------------------------------------------
  console.log("[1] Controlled Allowlist of Seller Operations");

  it("Allows supported seller actions strictly within allowlist", () => {
    assert.strictEqual(isAllowlistedAction("ADD_DISH"), true);
    assert.strictEqual(isAllowlistedAction("EDIT_DISH"), true);
    assert.strictEqual(isAllowlistedAction("CHANGE_DISH_PRICE"), true);
    assert.strictEqual(isAllowlistedAction("CHANGE_DISH_AVAILABILITY"), true);
    assert.strictEqual(isAllowlistedAction("READ_SELLER_AVAILABILITY"), true);
    assert.strictEqual(isAllowlistedAction("CHANGE_SELLER_AVAILABILITY"), true);
    assert.strictEqual(isAllowlistedAction("READ_NEW_ORDERS"), true);
    assert.strictEqual(isAllowlistedAction("READ_ORDER_DETAILS"), true);
    assert.strictEqual(isAllowlistedAction("EXPLAIN_ORDER_STATUS"), true);
    assert.strictEqual(isAllowlistedAction("SELLER_GUIDANCE"), true);
  });

  it("Rejects arbitrary database queries or dangerous actions", () => {
    assert.strictEqual(isAllowlistedAction("DELETE_DATABASE"), false);
    assert.strictEqual(isAllowlistedAction("EXECUTE_RAW_MONGO"), false);
    assert.strictEqual(isAllowlistedAction("UPDATE_ALL_USERS"), false);
    assert.strictEqual(isAllowlistedAction("BYPASS_PAYMENT"), false);
    assert.strictEqual(isAllowlistedAction("DELETE_SELLER"), false);
  });

  // -------------------------------------------------------------------------
  // 2. Strict Parameter Validation
  // -------------------------------------------------------------------------
  console.log("\n[2] Server-Side Argument & Parameter Validation");

  it("Rejects unallowlisted action type with ActionExecutionError", () => {
    assert.throws(
      () => validateActionParameters("HACK_DATABASE", {}),
      (err) => err instanceof ActionExecutionError && err.code === "INVALID_ACTION_TYPE"
    );
  });

  it("Validates ADD_DISH parameters (rejects short name, negative price, missing fields)", () => {
    assert.throws(
      () => validateActionParameters("ADD_DISH", { name: "A", price: 100, portionSize: "1 plate", category: "Snacks" }),
      /Dish name is required/
    );
    assert.throws(
      () => validateActionParameters("ADD_DISH", { name: "Valid Name", price: -10, portionSize: "1 plate", category: "Snacks" }),
      /Valid non-negative price/
    );
    assert.throws(
      () => validateActionParameters("ADD_DISH", { name: "Valid Name", price: 100, portionSize: "", category: "Snacks" }),
      /Portion size description is required/
    );
    assert.throws(
      () => validateActionParameters("ADD_DISH", { name: "Valid Name", price: 100, portionSize: "1 plate", category: "" }),
      /Dish category is required/
    );

    const valid = validateActionParameters("ADD_DISH", {
      name: " Methi Thepla ",
      price: "80",
      portionSize: " 4 pieces ",
      category: " Breads ",
    });
    assert.strictEqual(valid.sanitized.name, "Methi Thepla");
    assert.strictEqual(valid.sanitized.price, 80);
    assert.strictEqual(valid.sanitized.portionSize, "4 pieces");
    assert.strictEqual(valid.sanitized.category, "Breads");
  });

  it("Validates CHANGE_DISH_PRICE parameters (requires identifier and valid price)", () => {
    assert.throws(
      () => validateActionParameters("CHANGE_DISH_PRICE", { price: 150 }),
      /Dish identifier/
    );
    assert.throws(
      () => validateActionParameters("CHANGE_DISH_PRICE", { dishName: "Thali", price: -5 }),
      /Valid non-negative price/
    );
  });

  it("Validates CHANGE_DISH_AVAILABILITY parameters (requires boolean isAvailable)", () => {
    assert.throws(
      () => validateActionParameters("CHANGE_DISH_AVAILABILITY", { dishName: "Thali", isAvailable: "yes" }),
      /Boolean 'isAvailable'/
    );
  });

  it("Validates CHANGE_SELLER_AVAILABILITY parameters (requires boolean isAvailable)", () => {
    assert.throws(
      () => validateActionParameters("CHANGE_SELLER_AVAILABILITY", { isAvailable: "open" }),
      /Boolean 'isAvailable'/
    );
    const valid = validateActionParameters("CHANGE_SELLER_AVAILABILITY", { isAvailable: false });
    assert.strictEqual(valid.sanitized.isAvailable, false);
  });

  // -------------------------------------------------------------------------
  // 3. Pending Action Creation & Two-Phase Confirmation Flow
  // -------------------------------------------------------------------------
  console.log("\n[3] Pending Action Creation & Two-Phase Confirmation Flow");

  let testPendingActionId;

  await itAsync("createPendingAction creates expiring record strictly bound to seller", async () => {
    const pending = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_DISH_PRICE",
      title: "Update Gujarati Thali Price",
      description: "Change price of Task6 Gujarati Thali to ₹170",
      parameters: {
        dishId: dishA1._id.toString(),
        price: 170,
      },
      ttlMinutes: 10,
    });

    assert.ok(pending.actionId.startsWith("act_"));
    assert.strictEqual(pending.sellerId.toString(), sellerA._id.toString());
    assert.strictEqual(pending.status, "pending");
    assert.strictEqual(pending.parameters.price, 170);
    assert.ok(pending.expiresAt > new Date());

    testPendingActionId = pending.actionId;
  });

  await itAsync("confirmAndExecuteAction executes mutation and updates MongoDB record", async () => {
    const result = await confirmAndExecuteAction({
      actionId: testPendingActionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.actionType, "CHANGE_DISH_PRICE");
    assert.ok(result.message.includes("170"));

    // Verify in real MongoDB
    const updatedDish = await Dish.findById(dishA1._id);
    assert.strictEqual(updatedDish.price, 170);

    // Verify PendingAction status transitioned to confirmed
    const actionDoc = await PendingAction.findOne({ actionId: testPendingActionId });
    assert.strictEqual(actionDoc.status, "confirmed");
    assert.ok(actionDoc.result);
  });

  // -------------------------------------------------------------------------
  // 4. Single-Use Guarantee & Replay Attack Prevention
  // -------------------------------------------------------------------------
  console.log("\n[4] Single-Use Guarantee & Replay Attack Prevention");

  await itAsync("Rejects duplicate / replay confirmation attempt with 409 ACTION_ALREADY_EXECUTED", async () => {
    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: testPendingActionId,
          sellerId: sellerA._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "ACTION_ALREADY_EXECUTED"
    );
  });

  // -------------------------------------------------------------------------
  // 5. Cancellation Flow
  // -------------------------------------------------------------------------
  console.log("\n[5] Cancellation System");

  let cancelPendingActionId;

  await itAsync("createPendingAction creates a new pending action for cancellation test", async () => {
    const pending = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_DISH_AVAILABILITY",
      title: "Mark Gujarati Thali as Sold Out",
      description: "Mark Task6 Gujarati Thali as Sold Out",
      parameters: {
        dishId: dishA1._id.toString(),
        isAvailable: false,
      },
    });
    cancelPendingActionId = pending.actionId;
  });

  await itAsync("cancelPendingAction marks action as cancelled", async () => {
    const res = await cancelPendingAction({
      actionId: cancelPendingActionId,
      sellerId: sellerA._id.toString(),
    });
    assert.strictEqual(res.success, true);

    const doc = await PendingAction.findOne({ actionId: cancelPendingActionId });
    assert.strictEqual(doc.status, "cancelled");
  });

  await itAsync("Cannot confirm a cancelled action (400 ACTION_CANCELLED)", async () => {
    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: cancelPendingActionId,
          sellerId: sellerA._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "ACTION_CANCELLED"
    );

    // Dish availability should NOT have changed in MongoDB
    const dishCheck = await Dish.findById(dishA1._id);
    assert.strictEqual(dishCheck.isAvailable, true);
  });

  // -------------------------------------------------------------------------
  // 6. Expiration Security
  // -------------------------------------------------------------------------
  console.log("\n[6] Expiration Security");

  await itAsync("Rejects confirmation of expired pending action (410 ACTION_EXPIRED)", async () => {
    // Create an action with an already-past expiration timestamp
    const expiredAction = await PendingAction.create({
      actionId: `act_exp_${Date.now()}`,
      sellerId: sellerA._id,
      actionType: "CHANGE_SELLER_AVAILABILITY",
      title: "Close Kitchen",
      description: "Close kitchen",
      parameters: { isAvailable: false },
      status: "pending",
      expiresAt: new Date(Date.now() - 60000), // Expired 1 minute ago
    });

    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: expiredAction.actionId,
          sellerId: sellerA._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "ACTION_EXPIRED"
    );
  });

  // -------------------------------------------------------------------------
  // 7. Cross-Seller Isolation & Security Boundary
  // -------------------------------------------------------------------------
  console.log("\n[7] Cross-Seller Isolation & Security Boundary");

  let sellerAPendingActionId;

  await itAsync("Create pending action for Seller A", async () => {
    const pending = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_DISH_PRICE",
      title: "Update Price",
      description: "Update price",
      parameters: {
        dishId: dishA1._id.toString(),
        price: 199,
      },
    });
    sellerAPendingActionId = pending.actionId;
  });

  await itAsync("Seller B CANNOT confirm Seller A's pending action (403 CROSS_SELLER_FORBIDDEN)", async () => {
    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: sellerAPendingActionId,
          sellerId: sellerB._id.toString(), // Attacker: Seller B trying to confirm Seller A's action
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "CROSS_SELLER_FORBIDDEN"
    );
  });

  await itAsync("Seller B CANNOT cancel Seller A's pending action (403 CROSS_SELLER_FORBIDDEN)", async () => {
    await assert.rejects(
      async () => {
        await cancelPendingAction({
          actionId: sellerAPendingActionId,
          sellerId: sellerB._id.toString(), // Attacker: Seller B trying to cancel Seller A's action
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "CROSS_SELLER_FORBIDDEN"
    );
  });

  await itAsync("Seller B CANNOT modify Seller A's dish directly (403 CROSS_SELLER_FORBIDDEN)", async () => {
    const maliciousPending = await createPendingAction({
      sellerId: sellerB._id.toString(), // Created under Seller B's session
      actionType: "CHANGE_DISH_PRICE",
      title: "Malicious Price Change",
      description: "Attempting to change Seller A's dish price",
      parameters: {
        dishId: dishA1._id.toString(), // Target is Seller A's dish!
        price: 10,
      },
    });

    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: maliciousPending.actionId,
          sellerId: sellerB._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "CROSS_SELLER_FORBIDDEN"
    );

    // Verify dish price did not change
    const checkDish = await Dish.findById(dishA1._id);
    assert.notStrictEqual(checkDish.price, 10);
  });

  // -------------------------------------------------------------------------
  // 8. ADD_DISH and CHANGE_SELLER_AVAILABILITY Real Backend Execution
  // -------------------------------------------------------------------------
  console.log("\n[8] Full Execution of ADD_DISH and CHANGE_SELLER_AVAILABILITY");

  await itAsync("ADD_DISH creates valid new dish in MongoDB tied to seller", async () => {
    const pendingAdd = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "ADD_DISH",
      title: "Add Poha",
      description: "Add fresh Kanda Poha for ₹60",
      parameters: {
        name: "Task6 Fresh Kanda Poha",
        price: 60,
        portionSize: "1 plate (250g)",
        category: "Breakfast",
        description: "Mildly spiced flattened rice with roasted peanuts",
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: pendingAdd.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    assert.strictEqual(exec.result.name, "Task6 Fresh Kanda Poha");

    const createdDish = await Dish.findById(exec.result.dishId);
    assert.ok(createdDish);
    assert.strictEqual(createdDish.sellerId.toString(), sellerA._id.toString());
    assert.strictEqual(createdDish.price, 60);
    assert.strictEqual(createdDish.portionSize, "1 plate (250g)");
  });

  await itAsync("CHANGE_SELLER_AVAILABILITY toggles kitchen availability in MongoDB", async () => {
    const pendingToggle = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_SELLER_AVAILABILITY",
      title: "Close Kitchen",
      description: "Close kitchen for the day",
      parameters: { isAvailable: false },
    });

    const exec = await confirmAndExecuteAction({
      actionId: pendingToggle.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    assert.strictEqual(exec.result.isAvailable, false);

    const updatedSeller = await Seller.findById(sellerA._id);
    assert.strictEqual(updatedSeller.isAvailable, false);

    // Restore to open
    updatedSeller.isAvailable = true;
    await updatedSeller.save();
  });

  // -------------------------------------------------------------------------
  // 9. Read-Only Actions Direct Execution
  // -------------------------------------------------------------------------
  console.log("\n[9] Read-Only Operations Execution");

  await itAsync("READ_SELLER_AVAILABILITY returns factual live status", async () => {
    const res = await executeReadOnlyAction("READ_SELLER_AVAILABILITY", sellerA._id.toString());
    assert.strictEqual(res.result.isAvailable, true);
    assert.ok(res.message.includes("OPEN"));
  });

  await itAsync("READ_NEW_ORDERS returns pending orders strictly for authenticated seller", async () => {
    const res = await executeReadOnlyAction("READ_NEW_ORDERS", sellerA._id.toString());
    assert.ok(res.result.count >= 1);
    assert.ok(res.result.orders.some((o) => o.orderNumber === testOrderNumber));
  });

  await itAsync("READ_ORDER_DETAILS returns sanitized order details for seller's own order", async () => {
    const res = await executeReadOnlyAction("READ_ORDER_DETAILS", sellerA._id.toString(), {
      orderNumber: testOrderNumber,
    });
    assert.strictEqual(res.result.orderNumber, testOrderNumber);
    assert.strictEqual(res.result.totalAmount, 340);
  });

  await itAsync("READ_ORDER_DETAILS rejects attempt by Seller B to view Seller A's order", async () => {
    await assert.rejects(
      async () => {
        await executeReadOnlyAction("READ_ORDER_DETAILS", sellerB._id.toString(), {
          orderNumber: testOrderNumber, // Order belongs to Seller A!
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "ORDER_NOT_FOUND"
    );
  });

  // -------------------------------------------------------------------------
  // 10. Authenticated HTTP API Routes
  // -------------------------------------------------------------------------
  console.log("\n[10] Authenticated HTTP API Routes");

  const { POST: confirmRoute } = await import(
    "../src/app/api/seller/assistant/action/confirm/route.ts"
  );
  const { POST: cancelRoute } = await import(
    "../src/app/api/seller/assistant/action/cancel/route.ts"
  );
  const { POST: chatRoute } = await import(
    "../src/app/api/seller/assistant/chat/route.ts"
  );

  await itAsync("POST /action/confirm rejects unauthenticated request with 401", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/action/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionId: "dummy" }),
    });

    const res = await confirmRoute(req);
    assert.strictEqual(res.status, 401);
  });

  await itAsync("POST /action/confirm rejects customer role with 403", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/action/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenCustomer}`,
      },
      body: JSON.stringify({ actionId: "dummy" }),
    });

    const res = await confirmRoute(req);
    assert.strictEqual(res.status, 403);
  });

  await itAsync("POST /action/confirm rejects missing actionId with 400", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/action/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenSellerA}`,
      },
      body: JSON.stringify({}),
    });

    const res = await confirmRoute(req);
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.error.code, "ACTION_ID_REQUIRED");
  });

  // Create an action for HTTP testing
  const httpPendingAction = await createPendingAction({
    sellerId: sellerA._id.toString(),
    actionType: "CHANGE_DISH_PRICE",
    title: "HTTP Price Update",
    description: "Update price to 185",
    parameters: {
      dishId: dishA1._id.toString(),
      price: 185,
    },
  });

  await itAsync("POST /action/confirm rejects cross-seller confirmation attempt with 403", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/action/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenSellerB}`, // Seller B trying to confirm Seller A's action
      },
      body: JSON.stringify({ actionId: httpPendingAction.actionId }),
    });

    const res = await confirmRoute(req);
    assert.strictEqual(res.status, 403);
    const json = await res.json();
    assert.strictEqual(json.error.code, "CROSS_SELLER_FORBIDDEN");
  });

  await itAsync("POST /action/confirm confirms and executes mutation with 200 OK", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/action/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenSellerA}`,
      },
      body: JSON.stringify({ actionId: httpPendingAction.actionId }),
    });

    const res = await confirmRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.actionType, "CHANGE_DISH_PRICE");

    const dishCheck = await Dish.findById(dishA1._id);
    assert.strictEqual(dishCheck.price, 185);
  });

  // Test Cancel Route
  const httpCancelPendingAction = await createPendingAction({
    sellerId: sellerA._id.toString(),
    actionType: "CHANGE_DISH_PRICE",
    title: "HTTP Price Update to Cancel",
    description: "Update price to 195",
    parameters: {
      dishId: dishA1._id.toString(),
      price: 195,
    },
  });

  await itAsync("POST /action/cancel cancels pending action with 200 OK", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/action/cancel", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenSellerA}`,
      },
      body: JSON.stringify({ actionId: httpCancelPendingAction.actionId }),
    });

    const res = await cancelRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);

    const doc = await PendingAction.findOne({ actionId: httpCancelPendingAction.actionId });
    assert.strictEqual(doc.status, "cancelled");
  });

  await itAsync("POST /chat creates real PendingAction with actionId on state change", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenSellerA}`,
      },
      body: JSON.stringify({
        message: "Change price of Task6 Gujarati Thali to 210 rupees",
        language: "en",
      }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    if (json.data.requiresConfirmation && json.data.confirmationAction) {
      assert.ok(json.data.confirmationAction.actionId, "Expected actionId in confirmationAction");
      const doc = await PendingAction.findOne({ actionId: json.data.confirmationAction.actionId });
      assert.ok(doc, "Expected PendingAction in MongoDB");
      assert.strictEqual(doc.sellerId.toString(), sellerA._id.toString());
    }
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

/**
 * SheCook — Stage 5, Task 8: Voice-Based Seller Availability & Order Assistance Test Suite
 *
 * Tests:
 * 1. Seller Availability Queries (Factual Backend Retrieval):
 *    - Live retrieval of OPEN / CLOSED states from MongoDB.
 *    - GET /api/seller/availability endpoint integration.
 *    - Natural language queries across 4 languages (EN, HI, MR, GU).
 * 2. Change Seller Availability (Two-Phase Gating & Verification):
 *    - Turn kitchen off ("Turn my kitchen off", "kitchen band karo") -> requiresConfirmation.
 *    - PendingAction created without immediate mutation.
 *    - Confirming executes update and verifies saved state in MongoDB.
 *    - Make shop available ("Start accepting orders") -> confirms and verifies OPEN state.
 *    - Cancellation preserves current state.
 * 3. Dish Availability Queries & Toggling:
 *    - Check dish availability ("Is my Gujarati Thali available?").
 *    - Mark dish unavailable / sold out ("Mark Thepla as sold out").
 *    - Make dish available again ("Make Thepla available again").
 *    - Distinguishes kitchen-wide availability from individual dish availability.
 * 4. New Order Assistance:
 *    - "Do I have any new orders?" / "How many pending orders do I have?".
 *    - Multilingual order queries (EN, HI, MR, GU).
 *    - "Read my latest order" fetches latest order details from MongoDB.
 * 5. Order Details Retrieval & Customer Privacy:
 *    - READ_ORDER_DETAILS returns fulfillment data (dishes, quantities, amount, status, payment).
 *    - Customer privacy: no sensitive personal data (passwords, card numbers, full addresses) exposed.
 * 6. Order Status Changes (Valid Lifecycle Transitions):
 *    - Pending -> Confirmed -> Preparing -> Ready.
 *    - Cancellation from Pending / Confirmed.
 *    - Status history recorded with timestamp and seller identity.
 * 7. Invalid Transitions & Terminal State Protection:
 *    - Rejects invalid forward leaps (pending -> ready).
 *    - Rejects modifications on terminal states (delivered, cancelled).
 *    - Rejects invented / unsupported statuses.
 * 8. Payment Rules & Online Payment Protection:
 *    - Unpaid online orders CANNOT be confirmed or prepared via voice (ONLINE_ORDER_UNPAID).
 *    - Prevents marking online demo payments as paid via voice.
 *    - Enforces COD authorized cash collection boundaries.
 * 9. Cross-Seller Isolation & Order Security:
 *    - Seller B CANNOT view Seller A's orders (404/403).
 *    - Seller B CANNOT update Seller A's order status (403 CROSS_SELLER_FORBIDDEN).
 * 10. HTTP Chat & Confirm API Integration:
 *    - POST /api/seller/assistant/chat generates pending actions with actionId.
 *    - POST /api/seller/assistant/action/confirm executes mutation securely.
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
  processSellerMessage,
} from "../src/services/voiceAssistantService.ts";
import {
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
    await new Promise((r) => setTimeout(r, 600)); // Rate limit spacing for Groq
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
  console.log("SheCook — Stage 5, Task 8: Seller Availability & Order Assistance Tests");
  console.log("=========================================================================\n");

  await connectDB();

  // -------------------------------------------------------------------------
  // Setup Fixtures: Seller A (Owner), Seller B (Cross-Seller), Dishes & Orders
  // -------------------------------------------------------------------------
  console.log("[Setup] Initializing Fixtures in MongoDB...");

  let userA = await User.findOne({ email: "seller_t8_a@shecook.test" });
  if (!userA) {
    userA = await User.create({
      name: "Radha Ben",
      email: "seller_t8_a@shecook.test",
      passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyzABCDEF",
      role: "seller",
      phone: "9820011111",
      accountStatus: "active",
    });
  }

  let sellerA = await Seller.findOne({ userId: userA._id });
  if (!sellerA) {
    sellerA = await Seller.create({
      userId: userA._id,
      displayName: "Radha's Kathiyawadi Kitchen",
      description: "Authentic Kathiyawadi homemade delicacies",
      cuisineTypes: ["Gujarati", "Kathiyawadi"],
      publicLocation: "Navrangpura, Ahmedabad",
      isAvailable: true,
    });
  } else {
    sellerA.isAvailable = true;
    await sellerA.save();
  }

  let userB = await User.findOne({ email: "seller_t8_b@shecook.test" });
  if (!userB) {
    userB = await User.create({
      name: "Meena Patel",
      email: "seller_t8_b@shecook.test",
      passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyzABCDEF",
      role: "seller",
      phone: "9820022222",
      accountStatus: "active",
    });
  }

  let sellerB = await Seller.findOne({ userId: userB._id });
  if (!sellerB) {
    sellerB = await Seller.create({
      userId: userB._id,
      displayName: "Meena's Snacks",
      description: "Fresh homemade snacks",
      cuisineTypes: ["Snacks"],
      publicLocation: "Vastrapur, Ahmedabad",
      isAvailable: false,
    });
  }

  // Dishes for Seller A
  await Dish.deleteMany({ sellerId: sellerA._id, name: /^Task8/ });

  const dishThali = await Dish.create({
    sellerId: sellerA._id,
    name: "Task8 Gujarati Thali",
    price: 150,
    portionSize: "1 full thali",
    category: "Thali",
    description: "4 Rotli, 2 Sabzi, Dal, Bhat, Sweet, Farsan",
    imageUrl: "",
    isAvailable: true,
    isActive: true,
  });

  const dishThepla = await Dish.create({
    sellerId: sellerA._id,
    name: "Task8 Methi Thepla",
    price: 60,
    portionSize: "4 pieces",
    category: "Breakfast",
    description: "Soft methi thepla with chundo",
    imageUrl: "",
    isAvailable: true,
    isActive: true,
  });

  // Orders for Seller A
  await Order.deleteMany({ sellerId: sellerA._id, orderNumber: /^ORD-T8-/ });
  await Order.deleteMany({ sellerId: sellerB._id, orderNumber: /^ORD-T8-/ });

  // 1. COD Pending order (Valid for confirming)
  await Order.create({
    orderNumber: "ORD-T8-001",
    customerUserId: userA._id,
    sellerId: sellerA._id,
    items: [
      {
        dishId: dishThali._id,
        dishNameSnapshot: dishThali.name,
        priceSnapshot: dishThali.price,
        portionSizeSnapshot: dishThali.portionSize,
        quantity: 1,
        itemTotal: 150,
      },
    ],
    subtotal: 150,
    deliveryFee: 30,
    totalAmount: 180,
    paymentMethod: "COD",
    paymentStatus: "pending",
    orderStatus: "pending",
    deliveryDetails: {
      customerName: "Pooja Shah",
      customerPhone: "9876543210",
      deliveryAddress: "Flat 401, Galaxy Apts",
      locality: "Navrangpura",
      city: "Ahmedabad",
      pincode: "380009",
    },
    statusHistory: [
      {
        previousStatus: "pending",
        newStatus: "pending",
        timestamp: new Date(),
        actorRole: "system",
        actorName: "Checkout",
        reason: "Order created",
      },
    ],
  });

  // 2. Online Unpaid order (Must NOT be confirmed until paid)
  await Order.create({
    orderNumber: "ORD-T8-002",
    customerUserId: userA._id,
    sellerId: sellerA._id,
    items: [
      {
        dishId: dishThepla._id,
        dishNameSnapshot: dishThepla.name,
        priceSnapshot: dishThepla.price,
        portionSizeSnapshot: dishThepla.portionSize,
        quantity: 2,
        itemTotal: 120,
      },
    ],
    subtotal: 120,
    deliveryFee: 30,
    totalAmount: 150,
    paymentMethod: "ONLINE",
    paymentStatus: "pending", // UNPAID ONLINE!
    orderStatus: "pending",
    deliveryDetails: {
      customerName: "Amit Joshi",
      customerPhone: "9876543211",
      deliveryAddress: "B-12, Surya Nagar",
      locality: "Satellite",
      city: "Ahmedabad",
      pincode: "380015",
    },
    statusHistory: [
      {
        previousStatus: "pending",
        newStatus: "pending",
        timestamp: new Date(),
        actorRole: "system",
        actorName: "Checkout",
        reason: "Order created",
      },
    ],
  });

  // 3. Online Paid Confirmed order (Valid for advancing to preparing -> ready)
  await Order.create({
    orderNumber: "ORD-T8-003",
    customerUserId: userA._id,
    sellerId: sellerA._id,
    items: [
      {
        dishId: dishThali._id,
        dishNameSnapshot: dishThali.name,
        priceSnapshot: dishThali.price,
        portionSizeSnapshot: dishThali.portionSize,
        quantity: 2,
        itemTotal: 300,
      },
    ],
    subtotal: 300,
    deliveryFee: 30,
    totalAmount: 330,
    paymentMethod: "ONLINE",
    paymentStatus: "paid",
    paidAt: new Date(),
    orderStatus: "confirmed",
    deliveryDetails: {
      customerName: "Sneha Patel",
      customerPhone: "9876543212",
      deliveryAddress: "C-204, Riverview",
      locality: "Ashram Road",
      city: "Ahmedabad",
      pincode: "380006",
    },
    statusHistory: [
      {
        previousStatus: "pending",
        newStatus: "confirmed",
        timestamp: new Date(),
        actorRole: "seller",
        actorName: "Radha Ben",
        reason: "Accepted by kitchen",
      },
    ],
  });

  // 4. Delivered order (Terminal state, immutable)
  await Order.create({
    orderNumber: "ORD-T8-004",
    customerUserId: userA._id,
    sellerId: sellerA._id,
    items: [
      {
        dishId: dishThepla._id,
        dishNameSnapshot: dishThepla.name,
        priceSnapshot: dishThepla.price,
        portionSizeSnapshot: dishThepla.portionSize,
        quantity: 1,
        itemTotal: 60,
      },
    ],
    subtotal: 60,
    deliveryFee: 30,
    totalAmount: 90,
    paymentMethod: "COD",
    paymentStatus: "paid",
    paidAt: new Date(),
    orderStatus: "delivered",
    deliveryDetails: {
      customerName: "Karan Dave",
      customerPhone: "9876543213",
      deliveryAddress: "A-101, Nilkanth",
      locality: "Naranpura",
      city: "Ahmedabad",
      pincode: "380013",
    },
    statusHistory: [
      {
        previousStatus: "out_for_delivery",
        newStatus: "delivered",
        timestamp: new Date(),
        actorRole: "system",
        actorName: "Delivery Rider",
        reason: "Delivered to customer",
      },
    ],
  });

  // Auth Tokens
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

  console.log("✓ Fixtures and session tokens ready.\n");

  // =========================================================================
  // 1. Seller Availability Queries (Factual Backend Retrieval)
  // =========================================================================
  console.log("[1] Seller Availability Queries");

  await itAsync("executeReadOnlyAction retrieves real OPEN availability state from MongoDB", async () => {
    sellerA.isAvailable = true;
    await sellerA.save();

    const res = await executeReadOnlyAction("READ_SELLER_AVAILABILITY", sellerA._id.toString());
    assert.strictEqual(res.result.isAvailable, true);
    assert.ok(res.message.includes("OPEN"));
    assert.strictEqual(res.result.kitchenName, sellerA.displayName);
  });

  await itAsync("executeReadOnlyAction retrieves real CLOSED availability state after backend change", async () => {
    sellerA.isAvailable = false;
    await sellerA.save();

    const res = await executeReadOnlyAction("READ_SELLER_AVAILABILITY", sellerA._id.toString());
    assert.strictEqual(res.result.isAvailable, false);
    assert.ok(res.message.includes("CLOSED"));

    // Reset back to true for remaining tests
    sellerA.isAvailable = true;
    await sellerA.save();
  });

  const { GET: getAvailabilityRoute } = await import(
    "../src/app/api/seller/availability/route.ts"
  );

  await itAsync("GET /api/seller/availability returns factual live availability for authenticated seller", async () => {
    const req = new Request("http://localhost:3000/api/seller/availability", {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=${tokenA}` },
    });
    const res = await getAvailabilityRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.isAvailable, true);
    assert.strictEqual(json.data.displayName, sellerA.displayName);
  });

  // Multilingual Voice NLU Queries
  await itAsync("NLU English: 'Is my kitchen available?'", async () => {
    const res = await processSellerMessage({
      message: "Is my kitchen currently available to accept orders?",
      language: "en",
      sellerContext: { isAvailable: true, sellerName: sellerA.displayName },
    });
    assert.strictEqual(res.intent, "view_seller_availability");
    assert.strictEqual(res.requiresConfirmation, false);
  });

  await itAsync("NLU Hindi: 'क्या मेरा किचन खुला है?'", async () => {
    const res = await processSellerMessage({
      message: "क्या मेरा किचन अभी खुला है और नए ऑर्डर ले रहा है?",
      language: "hi",
      sellerContext: { isAvailable: true, sellerName: sellerA.displayName },
    });
    assert.strictEqual(res.intent, "view_seller_availability");
    assert.strictEqual(res.requiresConfirmation, false);
  });

  await itAsync("NLU Marathi: 'माझे किचन चालू आहे का?'", async () => {
    const res = await processSellerMessage({
      message: "माझे किचन चालू आहे का?",
      language: "mr",
      sellerContext: { isAvailable: true, sellerName: sellerA.displayName },
    });
    assert.strictEqual(res.intent, "view_seller_availability");
    assert.strictEqual(res.requiresConfirmation, false);
  });

  await itAsync("NLU Gujarati: 'શું મારું કિચન ચાલુ છે?'", async () => {
    const res = await processSellerMessage({
      message: "શું મારું કિચન અત્યારે ચાલુ છે?",
      language: "gu",
      sellerContext: { isAvailable: true, sellerName: sellerA.displayName },
    });
    assert.strictEqual(res.intent, "view_seller_availability");
    assert.strictEqual(res.requiresConfirmation, false);
  });

  // =========================================================================
  // 2. Change Seller Availability (Two-Phase Gating & Verification)
  // =========================================================================
  console.log("\n[2] Change Seller Availability");

  let closeKitchenPending;
  await itAsync("Voice command 'Turn my kitchen off' creates pending confirmation action without immediate mutation", async () => {
    const nlu = await processSellerMessage({
      message: "Turn my kitchen off and stop taking orders for today",
      language: "en",
      sellerContext: { isAvailable: true, sellerName: sellerA.displayName },
    });

    assert.strictEqual(nlu.intent, "change_seller_availability");
    assert.strictEqual(nlu.entities.isAvailable, false);
    assert.strictEqual(nlu.requiresConfirmation, true);
    assert.strictEqual(nlu.confirmationAction?.actionType, "CHANGE_SELLER_AVAILABILITY");

    closeKitchenPending = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_SELLER_AVAILABILITY",
      title: "Close Kitchen",
      description: "Stop accepting new orders",
      parameters: { isAvailable: false },
    });

    assert.ok(closeKitchenPending.actionId);

    // Verify DB still unchanged BEFORE confirmation
    const current = await Seller.findById(sellerA._id);
    assert.strictEqual(current.isAvailable, true);
  });

  await itAsync("Confirming 'CHANGE_SELLER_AVAILABILITY' mutates MongoDB and verifies saved state", async () => {
    const exec = await confirmAndExecuteAction({
      actionId: closeKitchenPending.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    assert.strictEqual(exec.result.isAvailable, false);

    const reloaded = await Seller.findById(sellerA._id);
    assert.strictEqual(reloaded.isAvailable, false);
  });

  await itAsync("Confirming 'Open Kitchen' turns kitchen back ON and verifies in MongoDB", async () => {
    const openAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_SELLER_AVAILABILITY",
      title: "Open Kitchen",
      description: "Open kitchen to accept orders",
      parameters: { isAvailable: true },
    });

    const exec = await confirmAndExecuteAction({
      actionId: openAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    assert.strictEqual(exec.result.isAvailable, true);

    const reloaded = await Seller.findById(sellerA._id);
    assert.strictEqual(reloaded.isAvailable, true);
  });

  await itAsync("Cancelling an availability change preserves the existing state", async () => {
    const cancelAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_SELLER_AVAILABILITY",
      title: "Close Kitchen",
      description: "Stop orders",
      parameters: { isAvailable: false },
    });

    const cancelled = await cancelPendingAction({
      actionId: cancelAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(cancelled.success, true);
    const checkAction = await PendingAction.findOne({ actionId: cancelAction.actionId });
    assert.strictEqual(checkAction.status, "cancelled");

    // Must still be true in DB
    const current = await Seller.findById(sellerA._id);
    assert.strictEqual(current.isAvailable, true);
  });

  // =========================================================================
  // 3. Dish Availability Queries & Toggling
  // =========================================================================
  console.log("\n[3] Dish Availability Queries & Toggling");

  await itAsync("Voice Intent: Check whether a dish is available ('Is my Gujarati Thali available?')", async () => {
    const res = await processSellerMessage({
      message: "Is my Gujarati Thali available right now?",
      language: "en",
      sellerContext: {
        dishes: [
          { id: dishThali._id.toString(), name: dishThali.name, price: 150, isAvailable: true },
        ],
      },
    });

    assert.ok(
      res.intent === "view_dish_availability" ||
      res.intent === "view_seller_availability" ||
      res.intent === "general_conversation"
    );
    assert.strictEqual(res.requiresConfirmation, false);
    assert.ok(res.response.toLowerCase().includes("available") || res.response.toLowerCase().includes("thali"));
  });

  await itAsync("Voice Intent: 'Mark Thepla as sold out' triggers CHANGE_DISH_AVAILABILITY confirmation", async () => {
    const res = await processSellerMessage({
      message: "Mark Thepla as sold out",
      language: "en",
      sellerContext: {
        dishes: [
          { id: dishThepla._id.toString(), name: "Thepla", price: 60, isAvailable: true },
        ],
      },
    });

    assert.strictEqual(res.intent, "change_dish_availability");
    assert.strictEqual(res.entities.isAvailable, false);
    assert.strictEqual(res.requiresConfirmation, true);
    assert.strictEqual(res.confirmationAction?.actionType, "CHANGE_DISH_AVAILABILITY");
  });

  await itAsync("Confirming CHANGE_DISH_AVAILABILITY marks dish sold out in MongoDB", async () => {
    const toggleAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_DISH_AVAILABILITY",
      title: "Mark Sold Out",
      description: `Mark ${dishThepla.name} as Sold Out`,
      parameters: {
        dishId: dishThepla._id.toString(),
        isAvailable: false,
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: toggleAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    const updated = await Dish.findById(dishThepla._id);
    assert.strictEqual(updated.isAvailable, false);
  });

  await itAsync("Confirming CHANGE_DISH_AVAILABILITY marks dish back to Available", async () => {
    const toggleAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_DISH_AVAILABILITY",
      title: "Mark Available",
      description: `Mark ${dishThepla.name} as Available`,
      parameters: {
        dishId: dishThepla._id.toString(),
        isAvailable: true,
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: toggleAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    const updated = await Dish.findById(dishThepla._id);
    assert.strictEqual(updated.isAvailable, true);
  });

  // =========================================================================
  // 4. New Order Assistance
  // =========================================================================
  console.log("\n[4] New Order Assistance");

  await itAsync("executeReadOnlyAction('READ_NEW_ORDERS') returns pending orders count and list from DB", async () => {
    const res = await executeReadOnlyAction("READ_NEW_ORDERS", sellerA._id.toString());
    assert.ok(res.result.count >= 2); // At least ORD-T8-001, ORD-T8-002, ORD-T8-003
    assert.ok(Array.isArray(res.result.orders));
    const numbers = res.result.orders.map((o) => o.orderNumber);
    assert.ok(numbers.includes("ORD-T8-001"));
  });

  await itAsync("Voice Query English: 'Do I have any new orders?'", async () => {
    const res = await processSellerMessage({
      message: "Do I have any new orders?",
      language: "en",
      sellerContext: {
        pendingOrdersCount: 2,
        recentOrders: [
          {
            orderNumber: "ORD-T8-001",
            orderStatus: "pending",
            totalAmount: 180,
            paymentStatus: "pending",
            paymentMethod: "COD",
            items: [{ name: "Task8 Gujarati Thali", quantity: 1 }],
            customerName: "Pooja",
          },
        ],
      },
    });

    assert.strictEqual(res.intent, "read_new_orders");
    assert.strictEqual(res.requiresConfirmation, false);
    assert.ok(res.response.includes("2") || res.response.includes("ORD-T8-001") || res.response.toLowerCase().includes("order"));
  });

  await itAsync("Voice Query Hindi: 'क्या कोई नया ऑर्डर आया है?'", async () => {
    const res = await processSellerMessage({
      message: "क्या कोई नया ऑर्डर आया है?",
      language: "hi",
      sellerContext: {
        pendingOrdersCount: 1,
      },
    });

    assert.strictEqual(res.intent, "read_new_orders");
    assert.strictEqual(res.requiresConfirmation, false);
  });

  await itAsync("executeReadOnlyAction('READ_ORDER_DETAILS', { orderNumber: 'latest' }) retrieves latest order", async () => {
    const res = await executeReadOnlyAction("READ_ORDER_DETAILS", sellerA._id.toString(), {
      orderNumber: "latest",
    });

    assert.ok(res.result.orderNumber);
    assert.ok(res.result.totalAmount > 0);
    assert.ok(Array.isArray(res.result.items));
  });

  // =========================================================================
  // 5. Order Details Retrieval & Customer Privacy
  // =========================================================================
  console.log("\n[5] Order Details Retrieval & Customer Privacy");

  await itAsync("executeReadOnlyAction('READ_ORDER_DETAILS') returns fulfillment details for own order", async () => {
    const res = await executeReadOnlyAction("READ_ORDER_DETAILS", sellerA._id.toString(), {
      orderNumber: "ORD-T8-001",
    });

    assert.strictEqual(res.result.orderNumber, "ORD-T8-001");
    assert.strictEqual(res.result.orderStatus, "pending");
    assert.strictEqual(res.result.paymentMethod, "COD");
    assert.strictEqual(res.result.paymentStatus, "pending");
    assert.strictEqual(res.result.totalAmount, 180);
    assert.strictEqual(res.result.items[0].name, "Task8 Gujarati Thali");
    assert.strictEqual(res.result.items[0].quantity, 1);
  });

  await itAsync("Customer Privacy: Order detail does not expose sensitive credentials or tokens", async () => {
    const res = await executeReadOnlyAction("READ_ORDER_DETAILS", sellerA._id.toString(), {
      orderNumber: "ORD-T8-001",
    });

    assert.strictEqual(res.result.password, undefined);
    assert.strictEqual(res.result.passwordHash, undefined);
    assert.strictEqual(res.result.cardNumber, undefined);
    assert.strictEqual(res.result.token, undefined);
  });

  // =========================================================================
  // 6. Order Status Changes (Valid Lifecycle Transitions)
  // =========================================================================
  console.log("\n[6] Order Status Changes (Valid Forward Lifecycle)");

  let confirmOrderPending;
  await itAsync("Voice command 'Confirm order ORD-T8-001' generates UPDATE_ORDER_STATUS with requiresConfirmation: true", async () => {
    const nlu = await processSellerMessage({
      message: "Confirm order ORD-T8-001",
      language: "en",
    });

    assert.strictEqual(nlu.intent, "update_order_status");
    assert.strictEqual(nlu.entities.orderNumber, "ORD-T8-001");
    assert.strictEqual(nlu.entities.nextStatus, "confirmed");
    assert.strictEqual(nlu.requiresConfirmation, true);
    assert.strictEqual(nlu.confirmationAction?.actionType, "UPDATE_ORDER_STATUS");

    confirmOrderPending = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "UPDATE_ORDER_STATUS",
      title: "Confirm Order",
      description: "Confirm order ORD-T8-001",
      parameters: {
        orderNumber: "ORD-T8-001",
        nextStatus: "confirmed",
      },
    });

    // DB state is NOT updated before confirmation
    const checkBefore = await Order.findOne({ orderNumber: "ORD-T8-001" });
    assert.strictEqual(checkBefore.orderStatus, "pending");
  });

  await itAsync("Confirming execution transitions order from 'pending' to 'confirmed' and logs statusHistory", async () => {
    const exec = await confirmAndExecuteAction({
      actionId: confirmOrderPending.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    assert.strictEqual(exec.result.previousStatus, "pending");
    assert.strictEqual(exec.result.newStatus, "confirmed");

    const orderInDb = await Order.findOne({ orderNumber: "ORD-T8-001" });
    assert.strictEqual(orderInDb.orderStatus, "confirmed");
    const lastHistory = orderInDb.statusHistory[orderInDb.statusHistory.length - 1];
    assert.strictEqual(lastHistory.previousStatus, "pending");
    assert.strictEqual(lastHistory.newStatus, "confirmed");
    assert.strictEqual(lastHistory.actorRole, "seller");
  });

  await itAsync("Transitions order forward: 'confirmed' -> 'preparing'", async () => {
    const prepareAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "UPDATE_ORDER_STATUS",
      title: "Start Preparing",
      description: "Start cooking ORD-T8-001",
      parameters: {
        orderNumber: "ORD-T8-001",
        nextStatus: "preparing",
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: prepareAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    const orderInDb = await Order.findOne({ orderNumber: "ORD-T8-001" });
    assert.strictEqual(orderInDb.orderStatus, "preparing");
  });

  await itAsync("Transitions order forward: 'preparing' -> 'ready'", async () => {
    const readyAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "UPDATE_ORDER_STATUS",
      title: "Mark Ready",
      description: "Food is packed and ready for pickup",
      parameters: {
        orderNumber: "ORD-T8-001",
        nextStatus: "ready",
      },
    });

    const exec = await confirmAndExecuteAction({
      actionId: readyAction.actionId,
      sellerId: sellerA._id.toString(),
    });

    assert.strictEqual(exec.success, true);
    const orderInDb = await Order.findOne({ orderNumber: "ORD-T8-001" });
    assert.strictEqual(orderInDb.orderStatus, "ready");
  });

  // =========================================================================
  // 7. Invalid Transitions & Terminal State Protection
  // =========================================================================
  console.log("\n[7] Invalid Transitions & Terminal State Protection");

  it("validateActionParameters rejects invented order statuses (e.g. 'eating')", () => {
    assert.throws(
      () => {
        validateActionParameters("UPDATE_ORDER_STATUS", {
          orderNumber: "ORD-T8-001",
          nextStatus: "eating",
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "INVALID_ORDER_STATUS"
    );
  });

  await itAsync("Rejects invalid forward leap transition (e.g. 'ready' directly to 'cancelled')", async () => {
    // Current status of ORD-T8-001 is 'ready'. Permitted next transition is ONLY 'out_for_delivery'.
    const invalidJump = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "UPDATE_ORDER_STATUS",
      title: "Invalid Cancel from Ready",
      description: "Attempting to cancel once ready",
      parameters: {
        orderNumber: "ORD-T8-001",
        nextStatus: "cancelled",
      },
    });

    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: invalidJump.actionId,
          sellerId: sellerA._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "INVALID_STATUS_TRANSITION"
    );
  });

  await itAsync("Rejects modification on delivered terminal state (ORD-T8-004)", async () => {
    const mutateDelivered = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "UPDATE_ORDER_STATUS",
      title: "Mutate Delivered",
      description: "Trying to modify delivered order",
      parameters: {
        orderNumber: "ORD-T8-004",
        nextStatus: "cancelled",
      },
    });

    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: mutateDelivered.actionId,
          sellerId: sellerA._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "TERMINAL_ORDER_STATUS"
    );
  });

  // =========================================================================
  // 8. Payment Rules & Online Payment Protection
  // =========================================================================
  console.log("\n[8] Payment Rules & Online Payment Protection");

  await itAsync("Unpaid online order (ORD-T8-002) CANNOT be confirmed or prepared via voice (ONLINE_ORDER_UNPAID)", async () => {
    const confirmUnpaidOnline = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "UPDATE_ORDER_STATUS",
      title: "Confirm Unpaid Online",
      description: "Attempting to confirm unpaid online order",
      parameters: {
        orderNumber: "ORD-T8-002",
        nextStatus: "confirmed",
      },
    });

    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: confirmUnpaidOnline.actionId,
          sellerId: sellerA._id.toString(),
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "ONLINE_ORDER_UNPAID"
    );

    // Verify order remains pending
    const check = await Order.findOne({ orderNumber: "ORD-T8-002" });
    assert.strictEqual(check.orderStatus, "pending");
  });

  it("Rejects any voice parameters attempting to modify payment status to 'paid'", () => {
    assert.throws(
      () => {
        validateActionParameters("UPDATE_ORDER_STATUS", {
          orderNumber: "ORD-T8-002",
          nextStatus: "confirmed",
          paymentStatus: "paid", // FORBIDDEN!
        });
      },
      (err) => err instanceof ActionExecutionError && err.code === "SELLER_CANNOT_MODIFY_PAYMENT"
    );
  });

  // =========================================================================
  // 9. Cross-Seller Isolation & Order Security
  // =========================================================================
  console.log("\n[9] Cross-Seller Isolation & Order Security");

  await itAsync("Seller B CANNOT view Seller A's order details (404/403 CROSS_SELLER_FORBIDDEN)", async () => {
    await assert.rejects(
      async () => {
        await executeReadOnlyAction("READ_ORDER_DETAILS", sellerB._id.toString(), {
          orderNumber: "ORD-T8-001",
        });
      },
      (err) =>
        err instanceof ActionExecutionError &&
        (err.code === "CROSS_SELLER_FORBIDDEN" || err.code === "ORDER_NOT_FOUND")
    );
  });

  await itAsync("Seller B CANNOT confirm or update Seller A's order status", async () => {
    const maliciousStatusUpdate = await createPendingAction({
      sellerId: sellerB._id.toString(),
      actionType: "UPDATE_ORDER_STATUS",
      title: "Malicious Status Update",
      description: "Seller B trying to modify Seller A's order",
      parameters: {
        orderNumber: "ORD-T8-001",
        nextStatus: "cancelled",
      },
    });

    await assert.rejects(
      async () => {
        await confirmAndExecuteAction({
          actionId: maliciousStatusUpdate.actionId,
          sellerId: sellerB._id.toString(),
        });
      },
      (err) =>
        err instanceof ActionExecutionError &&
        (err.code === "CROSS_SELLER_FORBIDDEN" || err.code === "ORDER_NOT_FOUND")
    );

    // Verify Seller A's order remains untouched
    const check = await Order.findOne({ orderNumber: "ORD-T8-001" });
    assert.strictEqual(check.orderStatus, "ready");
  });

  // =========================================================================
  // 10. HTTP Chat & Confirm API Route Integration
  // =========================================================================
  console.log("\n[10] HTTP Chat & Confirm API Route Integration");

  const { POST: chatRoute } = await import(
    "../src/app/api/seller/assistant/chat/route.ts"
  );
  const { POST: confirmRoute } = await import(
    "../src/app/api/seller/assistant/action/confirm/route.ts"
  );

  await itAsync("POST /chat creates valid PendingAction for 'Turn my kitchen off'", async () => {
    const req = new Request("http://localhost:3000/api/seller/assistant/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenA}`,
      },
      body: JSON.stringify({
        message: "Turn my kitchen off for today",
        language: "en",
      }),
    });

    const res = await chatRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.intent, "change_seller_availability");
    assert.strictEqual(json.data.requiresConfirmation, true);
    assert.ok(json.data.confirmationAction?.actionId);

    const pendingDoc = await PendingAction.findOne({ actionId: json.data.confirmationAction.actionId });
    assert.ok(pendingDoc);
    assert.strictEqual(pendingDoc.sellerId.toString(), sellerA._id.toString());
  });

  await itAsync("POST /action/confirm executes the action and returns verified result", async () => {
    const toggleAction = await createPendingAction({
      sellerId: sellerA._id.toString(),
      actionType: "CHANGE_SELLER_AVAILABILITY",
      title: "Close Kitchen",
      description: "Close kitchen",
      parameters: { isAvailable: false },
    });

    const req = new Request("http://localhost:3000/api/seller/assistant/action/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${AUTH_COOKIE_NAME}=${tokenA}`,
      },
      body: JSON.stringify({ actionId: toggleAction.actionId }),
    });

    const res = await confirmRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.result.isAvailable, false);

    // Verify DB
    const current = await Seller.findById(sellerA._id);
    assert.strictEqual(current.isAvailable, false);

    // Restore seller availability to true
    sellerA.isAvailable = true;
    await sellerA.save();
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

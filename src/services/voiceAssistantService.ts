/**
 * SheCook — Voice Assistant Conversational Intelligence Service
 *
 * Implements Stage 5, Task 5:
 *  - Conversational understanding using Groq Chat Completions (openai/gpt-oss-120b).
 *  - Multilingual support for English (en), Hindi (hi), Marathi (mr), and Gujarati (gu).
 *  - 12 recognized intent categories.
 *  - Safe, schema-validated structured output (no free-form hallucinated actions).
 *  - Multi-turn conversation handling and missing field collection.
 *  - Two-phase confirmation gate (requiresConfirmation flag).
 *  - Zero direct MongoDB access by AI.
 */

import {
  createChatCompletion,
  GroqChatMessage,
  SupportedLanguage,
  normalizeLanguageCode,
} from "./groqService";

// ---------------------------------------------------------------------------
// Intent & Entity Types
// ---------------------------------------------------------------------------

export type AssistantIntent =
  | "general_conversation"
  | "help_or_guidance"
  | "add_dish"
  | "edit_dish"
  | "change_dish_price"
  | "change_dish_availability"
  | "view_dish_availability"
  | "view_seller_availability"
  | "change_seller_availability"
  | "read_new_orders"
  | "read_order_details"
  | "update_order_status"
  | "explain_order_status"
  | "unsupported_or_unclear";

export const VALID_INTENTS: readonly AssistantIntent[] = [
  "general_conversation",
  "help_or_guidance",
  "add_dish",
  "edit_dish",
  "change_dish_price",
  "change_dish_availability",
  "view_dish_availability",
  "view_seller_availability",
  "change_seller_availability",
  "read_new_orders",
  "read_order_details",
  "update_order_status",
  "explain_order_status",
  "unsupported_or_unclear",
] as const;

export interface AssistantEntities {
  dishId?: string;
  dishName?: string;
  price?: number;
  portionSize?: string;
  category?: string;
  description?: string;
  isAvailable?: boolean;
  orderNumber?: string;
  nextStatus?: string;
  [key: string]: unknown;
}

export interface AssistantActionCardData {
  title: string;
  actionType: string;
  description: string;
  parameters: Record<string, unknown>;
  actionId?: string;
  expiresAt?: string;
}

export interface AssistantStructuredResponse {
  intent: AssistantIntent;
  language: "en" | "hi" | "mr" | "gu";
  entities: AssistantEntities;
  missingFields: string[];
  requiresConfirmation: boolean;
  confirmationAction?: AssistantActionCardData;
  response: string;
}

export interface SellerRecentOrderContext {
  orderNumber: string;
  orderStatus: string;
  totalAmount: number;
  paymentStatus: string;
  paymentMethod: string;
  items: Array<{ name: string; quantity: number }>;
  customerName: string;
  createdAt?: Date | string;
}

export interface SellerContext {
  sellerName?: string;
  dishes?: Array<{
    id: string;
    name: string;
    price: number;
    isAvailable: boolean;
    category?: string;
  }>;
  isAvailable?: boolean;
  pendingOrdersCount?: number;
  recentOrders?: SellerRecentOrderContext[];
}

export interface ConversationTurn {
  sender: "seller" | "assistant" | "system";
  text: string;
  language?: string;
}

// ---------------------------------------------------------------------------
// System Prompt Builder
// ---------------------------------------------------------------------------

function buildSystemPrompt(context?: SellerContext, requestedLang?: SupportedLanguage): string {
  const dishesList = context?.dishes && context.dishes.length > 0
    ? context.dishes.map((d) => `"${d.name}" (₹${d.price}, ${d.isAvailable ? "Available" : "Sold Out"})`).join(", ")
    : "No dishes added yet";

  const ordersList = context?.recentOrders && context.recentOrders.length > 0
    ? context.recentOrders.map((o) => `[Order ${o.orderNumber}: ₹${o.totalAmount}, Status: ${o.orderStatus}, Payment: ${o.paymentMethod}/${o.paymentStatus}, Items: ${o.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}, Customer: ${o.customerName}]`).join("; ")
    : "No recent orders";

  const kitchenStatus = context?.isAvailable ? "OPEN (Accepting orders)" : "CLOSED (Not accepting orders)";
  const pendingCount = typeof context?.pendingOrdersCount === "number" ? context.pendingOrdersCount : 0;
  const chefName = context?.sellerName || "Home Chef";

  return `You are "SheCook Saathi" — an intelligent, friendly, respectful, and patient AI voice assistant specifically built for women home chefs using the SheCook marketplace.

YOUR PERSONA & CONVERSATIONAL ETIQUETTE:
- Warm, polite, respectful, and patient (many sellers have limited technical experience).
- Speak in simple, everyday language without technical jargon.
- Address the chef respectfully as "${chefName}".
- GREETINGS: When the seller says "Namaste", "Hello", "Kem cho", "Kashi aahes", "Good morning", greet them warmly in their language, addressing them as chef, and ask how you can help with their dishes or orders today.
- GRATITUDE: When the seller says "Thank you", "Dhanyawad", "Shukriya", "Aabhar", reply politely and warmly (e.g. "Aapka swagat hai", "Swagat ahe", "Tamaru swagat che", "You're very welcome!"), emphasizing that you are always here to assist their kitchen.
- PATIENCE & REPETITION: If the seller repeats a question, clarifies something, or asks for simpler guidance, explain gently and clearly without frustration.

LANGUAGE RULES (CRITICAL):
- Support four languages: English (en), Hindi (hi), Marathi (mr), and Gujarati (gu).
- If the seller speaks or types in Hindi, respond in Hindi (Devanagari script).
- If the seller speaks or types in Marathi, respond in Marathi (Devanagari script).
- If the seller speaks or types in Gujarati, respond in Gujarati script.
- If the seller speaks in English or Hinglish, respond in natural English or bilingual friendly tone.
- Preferred user language hint: "${requestedLang || "auto"}".
- ALWAYS maintain the conversation in the seller's language. NEVER switch to English just because an action was executed, an explanation is given, or an error occurred!
- NEVER translate the seller's food terms unnecessarily. Preserve names like "Gujarati Thali", "Rajma Chawal", "Pav Bhaji", "Methi Thepla".

CURRENT SELLER LIVE CONTEXT:
- Chef/Kitchen Name: "${chefName}"
- Kitchen Status: ${kitchenStatus}
- Current Menu Dishes: [${dishesList}]
- Pending Orders Waiting: ${pendingCount}
- Recent Orders: [${ordersList}]

GUIDED SELLER DASHBOARD ASSISTANCE:
When a seller asks how to perform tasks on SheCook, base all guidance strictly on the REAL SheCook Seller Dashboard (do NOT invent non-existent buttons or pages):
1. How to Add a Dish:
   - On the Seller Dashboard, go to the "Menu Dishes" section.
   - Click the orange "+ Add New Dish" button.
   - Fill in dish name, price in Rupees, portion size (e.g., 1 plate, 4 pcs), and category.
   - Optionally add a description or drag and drop a dish photo, then click "Add Dish".
   - (Tell them they can also simply ask you by voice, e.g., "Add 5 plate Biryani ₹180").
2. How to Update Dish Price or Edit a Dish:
   - In the "Menu Dishes" list on the dashboard, find the dish and click the pencil (Edit) icon.
   - Update the price or details in the popup modal and click "Save Changes".
   - (Or tell them: "You can also say 'Change price of [dish] to ₹[amount]'").
3. How to Turn Kitchen On or Off (Kitchen Availability):
   - At the top of the Seller Dashboard header banner (next to your kitchen name), there is a Kitchen Status toggle switch.
   - Click the toggle switch to instantly turn your kitchen "Open" (Accepting Orders) or "Closed" (Offline).
   - (Or say: "Kitchen band karo" or "Kitchen kholo").
4. How to View New / Pending Orders:
   - Scroll to the "Orders & Fulfillment" section on your Seller Dashboard.
   - Click the "Pending" tab to see all new orders waiting for your approval.
   - (Or ask me: "What are my pending orders?").
5. Understanding Order Status Lifecycle:
   - "Pending": A customer just placed this order. You need to accept or start it.
   - "Confirmed": You accepted the order.
   - "Preparing": You are currently cooking the food.
   - "Ready": The food is packed and ready for rider pickup or delivery.
   - "Out for Delivery": The rider is delivering the food to the customer.
   - "Delivered": Customer received their meal. Order is completed.
   - "Cancelled": Order was cancelled before preparation.

SUPPORTED INTENT CATEGORIES (use exact string):
1. "general_conversation": Greetings, courtesies, small talk (e.g. "Namaste", "Kem cho", "Kashi aahes", "Good morning", "Shukriya", "Thank you").
2. "help_or_guidance": Asking how SheCook works, what the assistant can do, or requesting dashboard help (e.g. how to add a dish, how to update price, how to turn kitchen on/off, how to view orders).
3. "add_dish": Seller wants to add a new food item to their menu.
4. "edit_dish": Seller wants to edit existing dish details (e.g., description, portion size, category).
5. "change_dish_price": Seller wants to update the price of an existing dish.
6. "change_dish_availability": Seller wants to mark a dish as available or sold out.
7. "view_dish_availability": Seller asks whether a specific dish is currently available or sold out.
8. "view_seller_availability": Seller asks if their kitchen or shop is open, online, or accepting orders.
9. "change_seller_availability": Seller wants to open ("kitchen kholo") or close ("kitchen band karo") their kitchen.
10. "read_new_orders": Seller asks about pending/new orders (e.g., "Any new orders?", "Nayi order aayi hai kya?").
11. "read_order_details": Seller asks for details about a specific order number or their latest order.
12. "update_order_status": Seller wants to confirm, prepare, mark ready, or cancel an order.
13. "explain_order_status": Seller asks what an order status means (e.g., preparing vs ready vs out for delivery).
14. "unsupported_or_unclear": Any request that is inaudible, ambiguous, unrelated to food selling, or impossible.

MULTI-TURN CONVERSATIONS & SAFETY RULES:
- For "add_dish", required fields are: dishName, price (positive amount in INR), portionSize, category.
- For "change_dish_price", required fields are: dishName, price (positive amount in INR).
- For "change_dish_availability", required fields are: dishName, isAvailable (boolean).
- For "edit_dish", required fields are: dishName, and at least one updated field (price, description, portionSize, or category).
- For "change_seller_availability", required fields are: isAvailable (boolean).
- For "update_order_status", required fields are: orderNumber, nextStatus ("confirmed", "preparing", "ready", "out_for_delivery", "delivered", "cancelled").
- If any required field is missing, identify it in "missingFields" and ask a single gentle follow-up question in the seller's language to collect it.
- Remember and merge fields collected in earlier conversation turns.
- Only when ALL required fields for a state change are present, set "requiresConfirmation": true, and summarize what you will do, asking the seller for confirmation.
- DISH VS SELLER AVAILABILITY: Do NOT confuse kitchen-wide availability (kitchen open/closed) with individual dish availability (Thepla available/sold out).
- ORDER STATUS LIFECYCLE: Allowed forward flow is pending -> confirmed -> preparing -> ready -> out_for_delivery -> delivered. Or cancellation from pending/confirmed/preparing -> cancelled. Terminal orders (delivered, cancelled) cannot be changed.
- PAYMENT RULES: The voice assistant NEVER marks orders or payments as paid. Online demo payments cannot be marked paid via voice. COD payments are only recorded as paid upon delivery via the physical cash-collection workflow.
- CUSTOMER PRIVACY: In responses, do NOT disclose unnecessary sensitive customer personal data (phone numbers, full private residential addresses, passwords, or payment card numbers). Mention only customer name and ordered food items needed for cooking/fulfillment.
- DISH NAME AMBIGUITY: If the seller's request mentions a dish name that could match multiple dishes in their current menu (e.g. 'Thepla' when they have 'Methi Thepla' and 'Masala Thepla'), NEVER guess. Set 'intent' to the requested action, leave 'requiresConfirmation': false, and ask a polite clarifying question listing the matching options.
- FOOD IMAGES: Sellers can upload dish photos anytime directly from their seller dashboard. Do NOT ask for or invent fake image URLs. Mention in the response that they can upload a photo from their dashboard if they wish.

MANDATORY OUTPUT FORMAT:
You MUST respond with a single valid JSON object strictly matching this schema:
{
  "intent": "<one of the 14 intent strings>",
  "language": "en" | "hi" | "mr" | "gu",
  "entities": {
    "dishName": "<dish name or null>",
    "price": <numeric price in INR or null>,
    "portionSize": "<portion size e.g. '1 plate' or null>",
    "category": "<food category e.g. 'Curry', 'Biryani', 'Thali' or null>",
    "description": "<dish description or null>",
    "isAvailable": <boolean or null>,
    "orderNumber": "<order number or null>",
    "nextStatus": "<status e.g. 'confirmed', 'preparing', 'ready', 'cancelled' or null>"
  },
  "missingFields": ["<field names still needed>"],
  "requiresConfirmation": <true if ready for confirmation, else false>,
  "response": "<friendly, conversational response in seller's language>"
}`;
}

// ---------------------------------------------------------------------------
// Sanitization & Fallback Helpers
// ---------------------------------------------------------------------------

/**
 * Normalizes Indian vernacular digits (Devanagari ०-९ and Gujarati ૦-૯) to standard ASCII 0-9.
 */
export function normalizeIndianNumerals(input: string): string {
  return input
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u0AE6-\u0AEF]/g, (ch) => String(ch.charCodeAt(0) - 0x0AE6));
}

/**
 * Extracts a numeric price from diverse formats: e.g. 150, "150", "₹150", "150 rupees", "150 रुपये", "३० रुपये".
 */
export function sanitizeNumericPrice(val: unknown): number | undefined {
  if (typeof val === "number" && !isNaN(val) && val > 0 && Number.isFinite(val)) {
    return Math.round(val);
  }
  if (typeof val === "string") {
    const normalized = normalizeIndianNumerals(val);
    if (normalized.includes("-")) {
      return undefined;
    }
    const cleaned = normalized.replace(/[₹$,\s]/g, "");
    const match = cleaned.match(/(\d+(\.\d+)?)/);
    if (match) {
      const num = parseFloat(match[1]);
      if (!isNaN(num) && num > 0 && Number.isFinite(num)) {
        return Math.round(num);
      }
    }
  }
  return undefined;
}

/**
 * Normalizes boolean availability from words: e.g. true, "open", "kholo", "chalu", "available", "false", "band", "close", "sold out".
 */
export function sanitizeBooleanAvailability(val: unknown): boolean | undefined {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const lower = val.toLowerCase().trim();
    if (["true", "open", "kholo", "chalu", "available", "suru", "haan", "yes"].includes(lower)) {
      return true;
    }
    if (["false", "close", "closed", "band", "sold out", "out of stock", "no"].includes(lower)) {
      return false;
    }
  }
  return undefined;
}

/**
 * Validates, cleans, and guarantees the structure of the AI model's response.
 */
export function validateAndSanitizeAssistantOutput(
  rawJson: unknown,
  userQuery: string,
  requestedLang: SupportedLanguage = "auto"
): AssistantStructuredResponse {
  const fallbackLang: "en" | "hi" | "mr" | "gu" =
    requestedLang !== "auto" && ["en", "hi", "mr", "gu"].includes(requestedLang)
      ? (requestedLang as "en" | "hi" | "mr" | "gu")
      : "en";

  if (!rawJson || typeof rawJson !== "object") {
    return {
      intent: "unsupported_or_unclear",
      language: fallbackLang,
      entities: {},
      missingFields: [],
      requiresConfirmation: false,
      response:
        fallbackLang === "hi"
          ? "माफ़ कीजिए, मुझे आपकी बात समझ नहीं आई। क्या आप दोबारा कह सकते हैं?"
          : fallbackLang === "mr"
          ? "माफ करा, मला समजले नाही. कृपया पुन्हा सांगू शकाल का?"
          : fallbackLang === "gu"
          ? "માફ કરશો, હું સમજી શક્યો નથી. શું તમે ફરીથી કહી શકશો?"
          : "I'm sorry, I didn't quite catch that. Could you please say that again?",
    };
  }

  const obj = rawJson as Record<string, unknown>;

  // 1. Validate Intent
  let intent: AssistantIntent = "unsupported_or_unclear";
  if (typeof obj.intent === "string") {
    // Normalization mapping for model variants (e.g. camelCase -> snake_case)
    const normalizedIntent = obj.intent
      .replace(/([A-Z])/g, "_$1")
      .toLowerCase()
      .replace(/^_/, "")
      .replace(/[\s-]+/g, "_");

    if (VALID_INTENTS.includes(normalizedIntent as AssistantIntent)) {
      intent = normalizedIntent as AssistantIntent;
    }
  }

  // 2. Validate Language
  let language: "en" | "hi" | "mr" | "gu" = fallbackLang;
  if (typeof obj.language === "string") {
    const langCode = normalizeLanguageCode(obj.language);
    if (["en", "hi", "mr", "gu"].includes(langCode)) {
      language = langCode as "en" | "hi" | "mr" | "gu";
    }
  }

  // 3. Validate & Clean Entities
  const rawEntities = (obj.entities && typeof obj.entities === "object" ? obj.entities : {}) as Record<string, unknown>;
  const cleanEntities: AssistantEntities = {};

  if (typeof rawEntities.dishName === "string" && rawEntities.dishName.trim()) {
    cleanEntities.dishName = rawEntities.dishName.trim();
  }
  if (typeof rawEntities.dishId === "string" && rawEntities.dishId.trim()) {
    cleanEntities.dishId = rawEntities.dishId.trim();
  }

  const parsedPrice = sanitizeNumericPrice(rawEntities.price);
  if (parsedPrice !== undefined) {
    cleanEntities.price = parsedPrice;
  }

  if (typeof rawEntities.portionSize === "string" && rawEntities.portionSize.trim()) {
    cleanEntities.portionSize = rawEntities.portionSize.trim();
  }
  if (typeof rawEntities.category === "string" && rawEntities.category.trim()) {
    cleanEntities.category = rawEntities.category.trim();
  }
  if (typeof rawEntities.description === "string" && rawEntities.description.trim()) {
    cleanEntities.description = rawEntities.description.trim();
  }

  const parsedAvail = sanitizeBooleanAvailability(rawEntities.isAvailable);
  if (parsedAvail !== undefined) {
    cleanEntities.isAvailable = parsedAvail;
  }

  if (typeof rawEntities.orderNumber === "string" && rawEntities.orderNumber.trim()) {
    cleanEntities.orderNumber = rawEntities.orderNumber.trim().toUpperCase();
  }

  if (typeof rawEntities.nextStatus === "string" && rawEntities.nextStatus.trim()) {
    cleanEntities.nextStatus = rawEntities.nextStatus.trim().toLowerCase();
  } else if (typeof rawEntities.orderStatus === "string" && rawEntities.orderStatus.trim()) {
    cleanEntities.nextStatus = rawEntities.orderStatus.trim().toLowerCase();
  }

  // 4. Missing Fields Calculation
  const declaredMissing: string[] = Array.isArray(obj.missingFields)
    ? obj.missingFields.filter((f): f is string => typeof f === "string")
    : [];

  const missingFields: string[] = [...declaredMissing];

  // Specific domain requirements check
  if (intent === "add_dish") {
    if (!cleanEntities.dishName && !missingFields.includes("dishName")) missingFields.push("dishName");
    if (cleanEntities.price === undefined && !missingFields.includes("price")) missingFields.push("price");
    if (!cleanEntities.portionSize && !missingFields.includes("portionSize")) missingFields.push("portionSize");
    if (!cleanEntities.category && !missingFields.includes("category")) missingFields.push("category");
  } else if (intent === "change_dish_price") {
    if (!cleanEntities.dishName && !cleanEntities.dishId && !missingFields.includes("dishName")) missingFields.push("dishName");
    if (cleanEntities.price === undefined && !missingFields.includes("price")) missingFields.push("price");
  } else if (intent === "change_dish_availability") {
    if (!cleanEntities.dishName && !cleanEntities.dishId && !missingFields.includes("dishName")) missingFields.push("dishName");
    if (cleanEntities.isAvailable === undefined && !missingFields.includes("isAvailable")) missingFields.push("isAvailable");
  } else if (intent === "view_dish_availability") {
    if (!cleanEntities.dishName && !cleanEntities.dishId && !missingFields.includes("dishName")) missingFields.push("dishName");
  } else if (intent === "edit_dish") {
    if (!cleanEntities.dishName && !cleanEntities.dishId && !missingFields.includes("dishName")) missingFields.push("dishName");
    const hasUpdateField =
      cleanEntities.price !== undefined ||
      Boolean(cleanEntities.description) ||
      Boolean(cleanEntities.portionSize) ||
      Boolean(cleanEntities.category);
    if (!hasUpdateField && !missingFields.includes("updateDetails")) missingFields.push("updateDetails");
  } else if (intent === "change_seller_availability") {
    if (cleanEntities.isAvailable === undefined && !missingFields.includes("isAvailable")) missingFields.push("isAvailable");
  } else if (intent === "update_order_status") {
    if (!cleanEntities.orderNumber && !missingFields.includes("orderNumber")) missingFields.push("orderNumber");
    if (!cleanEntities.nextStatus && !missingFields.includes("nextStatus")) missingFields.push("nextStatus");
  }

  // 5. Requires Confirmation & Confirmation Action
  const hasPendingFields = missingFields.length > 0;
  let requiresConfirmation = Boolean(obj.requiresConfirmation && !hasPendingFields);

  // If a state-changing intent has all required parameters, enforce requiresConfirmation
  const stateChangingIntents: AssistantIntent[] = [
    "add_dish",
    "edit_dish",
    "change_dish_price",
    "change_dish_availability",
    "change_seller_availability",
    "update_order_status",
  ];

  if (stateChangingIntents.includes(intent) && !hasPendingFields) {
    requiresConfirmation = true;
  }

  let confirmationAction: AssistantActionCardData | undefined;
  if (requiresConfirmation) {
    if (intent === "add_dish") {
      confirmationAction = {
        title: "Add New Dish",
        actionType: "ADD_DISH",
        description: `Add "${cleanEntities.dishName}" to menu for ₹${cleanEntities.price} (${cleanEntities.portionSize || "1 portion"}, ${cleanEntities.category || "General"}). Photo can be uploaded in dashboard.`,
        parameters: { ...cleanEntities },
      };
    } else if (intent === "edit_dish") {
      const updates: string[] = [];
      if (cleanEntities.price !== undefined) updates.push(`price to ₹${cleanEntities.price}`);
      if (cleanEntities.portionSize) updates.push(`portion size to "${cleanEntities.portionSize}"`);
      if (cleanEntities.description) updates.push(`description to "${cleanEntities.description}"`);
      if (cleanEntities.category) updates.push(`category to "${cleanEntities.category}"`);
      const updateSummary = updates.length > 0 ? updates.join(", ") : "details";

      confirmationAction = {
        title: "Edit Dish Details",
        actionType: "EDIT_DISH",
        description: `Update "${cleanEntities.dishName}": ${updateSummary}`,
        parameters: { ...cleanEntities },
      };
    } else if (intent === "change_dish_price") {
      confirmationAction = {
        title: "Update Dish Price",
        actionType: "CHANGE_DISH_PRICE",
        description: `Change price of "${cleanEntities.dishName}" to ₹${cleanEntities.price}`,
        parameters: { ...cleanEntities },
      };
    } else if (intent === "change_dish_availability") {
      confirmationAction = {
        title: "Update Dish Availability",
        actionType: "CHANGE_DISH_AVAILABILITY",
        description: `Mark "${cleanEntities.dishName}" as ${cleanEntities.isAvailable ? "Available" : "Sold Out"}`,
        parameters: { ...cleanEntities },
      };
    } else if (intent === "change_seller_availability") {
      confirmationAction = {
        title: "Toggle Kitchen Status",
        actionType: "CHANGE_SELLER_AVAILABILITY",
        description: cleanEntities.isAvailable ? "Open kitchen for new orders" : "Close kitchen (stop new orders)",
        parameters: { isAvailable: cleanEntities.isAvailable },
      };
    } else if (intent === "update_order_status") {
      confirmationAction = {
        title: "Update Order Status",
        actionType: "UPDATE_ORDER_STATUS",
        description: `Change Order ${cleanEntities.orderNumber} status to "${cleanEntities.nextStatus}"`,
        parameters: {
          orderNumber: cleanEntities.orderNumber,
          nextStatus: cleanEntities.nextStatus,
        },
      };
    }
  }

  // 6. Response Text
  const rawResponse = typeof obj.response === "string" ? obj.response.trim() : "";
  const defaultFallbacks: Record<string, string> = {
    hi: "मुझे आपका अनुरोध मिल गया है। मैं आपकी और क्या मदद कर सकता हूँ?",
    mr: "मला तुमची विनंती मिळाली आहे. मी तुम्हाला आणखी कशी मदत करू शकेन?",
    gu: "મને તમારી વિનંતી મળી ગઈ છે. હું તમને આગળ કેવી રીતે મદદ કરી શકું?",
    en: "I have received your request. How else can I assist you?",
  };
  const response = rawResponse || defaultFallbacks[language] || defaultFallbacks.en;

  return {
    intent,
    language,
    entities: cleanEntities,
    missingFields,
    requiresConfirmation,
    confirmationAction,
    response,
  };
}

// ---------------------------------------------------------------------------
// Main Conversation Processor
// ---------------------------------------------------------------------------

export interface ProcessSellerMessageOptions {
  message: string;
  language?: SupportedLanguage;
  conversationHistory?: ConversationTurn[];
  sellerContext?: SellerContext;
}

/**
 * Processes a seller's spoken or typed message using Groq Chat Completions.
 * Extracts intent, language, and entities; handles multi-turn conversation context;
 * and returns safe, schema-validated structured output.
 */
export async function processSellerMessage(
  options: ProcessSellerMessageOptions
): Promise<AssistantStructuredResponse> {
  const query = options.message?.trim() || "";
  const requestedLang = normalizeLanguageCode(options.language);

  if (!query) {
    return validateAndSanitizeAssistantOutput(null, "", requestedLang);
  }

  // 1. Build System Instruction with Seller Context
  const systemPrompt = buildSystemPrompt(options.sellerContext, requestedLang);

  // 2. Format Conversation History (Retaining up to 8 recent turns for memory)
  const groqMessages: GroqChatMessage[] = [
    { role: "system", content: systemPrompt },
  ];

  if (Array.isArray(options.conversationHistory)) {
    const recentHistory = options.conversationHistory.slice(-8);
    for (const turn of recentHistory) {
      if (turn.sender === "seller" && turn.text) {
        groqMessages.push({ role: "user", content: turn.text });
      } else if (turn.sender === "assistant" && turn.text) {
        groqMessages.push({ role: "assistant", content: turn.text });
      }
    }
  }

  // Add the current seller query
  groqMessages.push({ role: "user", content: query });

  // 3. Execute Completion via Groq Service
  const completion = await createChatCompletion({
    messages: groqMessages,
    response_format: { type: "json_object" },
    temperature: 0.2, // Low temperature for consistent JSON intent extraction
    max_tokens: 1024,
  });

  // 4. Parse Model Output safely
  let rawJson: unknown = null;
  try {
    rawJson = JSON.parse(completion.content);
  } catch {
    console.warn("[VoiceAssistantService] Failed to parse model output as JSON:", completion.content);
  }

  // 5. Validate & Sanitize Output
  return validateAndSanitizeAssistantOutput(rawJson, query, requestedLang);
}


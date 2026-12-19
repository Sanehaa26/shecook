import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { connectDB } from "@/lib/mongodb";
import { Dish, IDish } from "@/models/Dish";
import { Order, IOrder } from "@/models/Order";
import { Seller, ISeller } from "@/models/Seller";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import {
  processSellerMessage,
  SellerContext,
  ConversationTurn,
} from "@/services/voiceAssistantService";
import {
  createPendingAction,
  executeReadOnlyAction,
  AllowlistedActionType,
  isAllowlistedAction,
} from "@/services/actionExecutionService";
import { normalizeLanguageCode, SupportedLanguage } from "@/services/groqService";

/**
 * POST /api/seller/assistant/chat
 *
 * Authenticated endpoint for seller voice assistant conversational processing.
 * Accepts:
 *  - message: string (required)
 *  - language: "en" | "hi" | "mr" | "gu" | "auto" (optional)
 *  - conversationHistory: ConversationTurn[] (optional)
 *
 * Loads live seller menu & order context, invokes Groq reasoning/chat model,
 * and returns safe structured output (intent, entities, missingFields, requiresConfirmation, response).
 */
export async function POST(request: NextRequest) {
  try {
    // 1. Role-based Authentication (Strict Seller Only)
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError(
        "Seller profile not found for this user account.",
        404,
        "SELLER_NOT_FOUND"
      );
    }

    // 2. Parse and Validate Request Payload
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError(
        "Invalid JSON request body.",
        400,
        "INVALID_REQUEST_BODY"
      );
    }

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) {
      return apiError(
        "Message string is required.",
        400,
        "MESSAGE_REQUIRED"
      );
    }

    if (message.length > 2000) {
      return apiError(
        "Message exceeds maximum allowed length of 2000 characters.",
        400,
        "MESSAGE_TOO_LONG"
      );
    }

    const language: SupportedLanguage = normalizeLanguageCode(body.language);

    // Validate conversation history format if supplied
    let conversationHistory: ConversationTurn[] | undefined;
    if (Array.isArray(body.conversationHistory)) {
      conversationHistory = body.conversationHistory
        .filter(
          (t: unknown): t is ConversationTurn =>
            typeof t === "object" &&
            t !== null &&
            typeof (t as ConversationTurn).text === "string" &&
            ["seller", "assistant", "system"].includes((t as ConversationTurn).sender)
        )
        .slice(-10); // Bound memory footprint
    }

    // 3. Connect to Database and Load Seller Context
    await connectDB();
    const sellerId = auth.context.seller.id;

    // Fetch active dishes for this seller to inject into system prompt
    const dishes = await Dish.find({ sellerId, isActive: true })
      .select("_id name price isAvailable category")
      .limit(30)
      .lean<Pick<IDish, "_id" | "name" | "price" | "isAvailable" | "category">[]>();

    // Count pending / active orders for this seller
    const pendingOrdersCount = await Order.countDocuments({
      sellerId,
      orderStatus: { $in: ["pending", "confirmed", "preparing"] },
    });

    // Fetch top 5 recent orders for seller context
    const recentOrders = await Order.find({ sellerId })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean<IOrder[]>();

    // Query seller fresh to ensure latest isAvailable state
    const currentSeller = await Seller.findById(sellerId).lean<ISeller | null>();

    const sellerContext: SellerContext = {
      sellerName: currentSeller?.displayName || auth.context.seller.displayName || "Home Chef",
      isAvailable: currentSeller ? Boolean(currentSeller.isAvailable) : (auth.context.seller.isAvailable ?? true),
      pendingOrdersCount,
      dishes: dishes.map((d) => ({
        id: d._id.toString(),
        name: d.name,
        price: d.price,
        isAvailable: d.isAvailable,
        category: d.category,
      })),
      recentOrders: recentOrders.map((o) => ({
        orderNumber: o.orderNumber,
        orderStatus: o.orderStatus,
        totalAmount: o.totalAmount,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        items: o.items.map((i) => ({
          name: i.dishNameSnapshot,
          quantity: i.quantity,
        })),
        customerName: o.deliveryDetails?.customerName || "Customer",
        createdAt: o.createdAt,
      })),
    };

    // 4. Process Conversation via Groq Chat Completions & Intent Extractor
    const result = await processSellerMessage({
      message,
      language,
      conversationHistory,
      sellerContext,
    });

    // 4b. For read_order_details with a specific orderNumber not in recentOrders, query live details
    if (result.intent === "read_order_details" && result.entities.orderNumber) {
      const orderNum = result.entities.orderNumber;
      const alreadyInRecent = recentOrders.some(
        (o) => o.orderNumber.toUpperCase() === orderNum.toUpperCase()
      );
      if (!alreadyInRecent) {
        try {
          const detail = await executeReadOnlyAction("READ_ORDER_DETAILS", sellerId, {
            orderNumber: orderNum,
          });
          result.response = `${result.response}\n\n${detail.message}`;
        } catch (detailErr: unknown) {
          if (detailErr instanceof Error) {
            result.response = detailErr.message;
          }
        }
      }
    }

    // 5. Two-Phase Confirmation Integration: Create Pending Action if required
    if (result.requiresConfirmation && result.confirmationAction) {
      const actionType = result.confirmationAction.actionType;
      if (isAllowlistedAction(actionType)) {
        try {
          const pending = await createPendingAction({
            sellerId,
            actionType: actionType as AllowlistedActionType,
            title: result.confirmationAction.title,
            description: result.confirmationAction.description,
            parameters: result.confirmationAction.parameters,
          });

          result.confirmationAction.actionId = pending.actionId;
          result.confirmationAction.expiresAt = pending.expiresAt.toISOString();
        } catch (err: unknown) {
          console.warn("[AssistantChat] Failed to generate pending action:", err);
        }
      }
    }

    // 6. Return Structured Response
    return apiSuccess(result);
  } catch (error: unknown) {
    console.error("POST /api/seller/assistant/chat error:", error);
    const errorMessage = error instanceof Error ? error.message : "Internal server error";
    return apiError(
      `Failed to process assistant request: ${errorMessage}`,
      500,
      "ASSISTANT_CHAT_ERROR"
    );
  }
}


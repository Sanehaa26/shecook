/**
 * SheCook — Safe AI Action Execution and Confirmation System
 *
 * Implements Stage 5, Task 6:
 *  - Strict allowlist of seller operations (no arbitrary DB access).
 *  - Comprehensive server-side argument validation.
 *  - Strict seller ownership verification (cross-seller isolation).
 *  - Two-phase confirmation system with single-use, expiring pending actions.
 *  - Atomic transitions preventing duplicate/replay execution.
 *  - Live MongoDB mutation execution only after explicit seller confirmation.
 *  - Real backend result reporting (never fabricate success).
 */

import crypto from "node:crypto";
import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { Dish, IDish } from "@/models/Dish";
import { Seller } from "@/models/Seller";
import { Order, IOrder, OrderStatus } from "@/models/Order";
import {
  PendingAction,
  IPendingAction,
  ALLOWLISTED_ACTIONS,
  AllowlistedActionType,
  PendingActionStatus,
} from "@/models/PendingAction";
import { isValidObjectId } from "@/lib/validation";

export type { AllowlistedActionType, PendingActionStatus };
export { ALLOWLISTED_ACTIONS };

// ---------------------------------------------------------------------------
// Error Class
// ---------------------------------------------------------------------------

export class ActionExecutionError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = "ACTION_EXECUTION_ERROR") {
    super(message);
    this.name = "ActionExecutionError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Action Definitions & Allowlist Checks
// ---------------------------------------------------------------------------

export const STATE_CHANGING_ACTIONS: readonly AllowlistedActionType[] = [
  "ADD_DISH",
  "EDIT_DISH",
  "CHANGE_DISH_PRICE",
  "CHANGE_DISH_AVAILABILITY",
  "CHANGE_SELLER_AVAILABILITY",
  "UPDATE_ORDER_STATUS",
] as const;

export const VALID_ORDER_STATUSES: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const;

export const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const READ_ONLY_ACTIONS: readonly AllowlistedActionType[] = [
  "READ_SELLER_AVAILABILITY",
  "READ_NEW_ORDERS",
  "READ_ORDER_DETAILS",
  "EXPLAIN_ORDER_STATUS",
  "SELLER_GUIDANCE",
] as const;

export function isAllowlistedAction(action: string): action is AllowlistedActionType {
  return (ALLOWLISTED_ACTIONS as readonly string[]).includes(action);
}

export function isStateChangingAction(action: string): boolean {
  return (STATE_CHANGING_ACTIONS as readonly string[]).includes(action);
}

// ---------------------------------------------------------------------------
// Helper: Escape Regex Special Characters
// ---------------------------------------------------------------------------

function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
}

// ---------------------------------------------------------------------------
// Parameter Validation
// ---------------------------------------------------------------------------

export interface ValidatedActionParameters {
  actionType: AllowlistedActionType;
  sanitized: Record<string, unknown>;
}

export function validateActionParameters(
  actionType: string,
  rawParams: unknown
): ValidatedActionParameters {
  if (!isAllowlistedAction(actionType)) {
    throw new ActionExecutionError(
      `Unsupported or unallowlisted action type '${actionType}'.`,
      400,
      "INVALID_ACTION_TYPE"
    );
  }

  const rawObj = (rawParams && typeof rawParams === "object" ? rawParams : {}) as Record<string, unknown>;
  const dishObj = (rawObj.dish && typeof rawObj.dish === "object" ? rawObj.dish : {}) as Record<string, unknown>;
  const params: Record<string, unknown> = { ...dishObj, ...rawObj };
  const sanitized: Record<string, unknown> = {};

  switch (actionType) {
    case "ADD_DISH": {
      const name = typeof params.name === "string" ? params.name.trim() : typeof params.dishName === "string" ? params.dishName.trim() : "";
      if (!name || name.length < 2) {
        throw new ActionExecutionError("Dish name is required and must be at least 2 characters.", 400, "VALIDATION_ERROR");
      }
      sanitized.name = name;

      const price = typeof params.price === "number" ? params.price : Number(params.price);
      if (isNaN(price) || price <= 0 || !Number.isFinite(price)) {
        throw new ActionExecutionError("Valid non-negative price is required (must be a positive amount greater than ₹0).", 400, "VALIDATION_ERROR");
      }
      sanitized.price = Math.round(price);

      const portionSize = typeof params.portionSize === "string" ? params.portionSize.trim() : "";
      if (!portionSize) {
        throw new ActionExecutionError("Portion size description is required (e.g., '1 plate').", 400, "VALIDATION_ERROR");
      }
      sanitized.portionSize = portionSize;

      const category = typeof params.category === "string" ? params.category.trim() : "";
      if (!category) {
        throw new ActionExecutionError("Dish category is required (e.g., 'Main Course', 'Thali').", 400, "VALIDATION_ERROR");
      }
      sanitized.category = category;

      if (typeof params.description === "string") {
        sanitized.description = params.description.trim();
      }

      if (typeof params.isAvailable === "boolean") {
        sanitized.isAvailable = params.isAvailable;
      } else {
        sanitized.isAvailable = true;
      }
      break;
    }

    case "CHANGE_DISH_PRICE": {
      const dishId = typeof params.dishId === "string" ? params.dishId.trim() : undefined;
      const dishName = typeof params.dishName === "string" ? params.dishName.trim() : typeof params.name === "string" ? params.name.trim() : undefined;

      if (!dishId && !dishName) {
        throw new ActionExecutionError("Dish identifier (dishId or dishName) is required.", 400, "VALIDATION_ERROR");
      }
      if (dishId) {
        if (!isValidObjectId(dishId)) {
          throw new ActionExecutionError("Invalid dishId format.", 400, "INVALID_ID");
        }
        sanitized.dishId = dishId;
      }
      if (dishName) {
        sanitized.dishName = dishName;
      }

      const price = typeof params.price === "number" ? params.price : Number(params.price);
      if (isNaN(price) || price <= 0 || !Number.isFinite(price)) {
        throw new ActionExecutionError("Valid non-negative price is required (must be a positive amount greater than ₹0).", 400, "VALIDATION_ERROR");
      }
      sanitized.price = Math.round(price);
      break;
    }

    case "CHANGE_DISH_AVAILABILITY": {
      const dishId = typeof params.dishId === "string" ? params.dishId.trim() : undefined;
      const dishName = typeof params.dishName === "string" ? params.dishName.trim() : typeof params.name === "string" ? params.name.trim() : undefined;

      if (!dishId && !dishName) {
        throw new ActionExecutionError("Dish identifier (dishId or dishName) is required.", 400, "VALIDATION_ERROR");
      }
      if (dishId) {
        if (!isValidObjectId(dishId)) {
          throw new ActionExecutionError("Invalid dishId format.", 400, "INVALID_ID");
        }
        sanitized.dishId = dishId;
      }
      if (dishName) {
        sanitized.dishName = dishName;
      }

      if (typeof params.isAvailable !== "boolean") {
        throw new ActionExecutionError("Boolean 'isAvailable' field is required.", 400, "VALIDATION_ERROR");
      }
      sanitized.isAvailable = params.isAvailable;
      break;
    }

    case "EDIT_DISH": {
      const dishId = typeof params.dishId === "string" ? params.dishId.trim() : undefined;
      const dishName = typeof params.dishName === "string" ? params.dishName.trim() : typeof params.name === "string" ? params.name.trim() : undefined;

      if (!dishId && !dishName) {
        throw new ActionExecutionError("Dish identifier is required to edit dish details.", 400, "VALIDATION_ERROR");
      }
      if (dishId) {
        if (!isValidObjectId(dishId)) {
          throw new ActionExecutionError("Invalid dishId format.", 400, "INVALID_ID");
        }
        sanitized.dishId = dishId;
      }
      if (dishName) {
        sanitized.dishName = dishName;
      }

      let hasFieldToUpdate = false;
      if (typeof params.description === "string") {
        sanitized.description = params.description.trim();
        hasFieldToUpdate = true;
      }
      if (typeof params.portionSize === "string" && params.portionSize.trim()) {
        sanitized.portionSize = params.portionSize.trim();
        hasFieldToUpdate = true;
      }
      if (typeof params.category === "string" && params.category.trim()) {
        sanitized.category = params.category.trim();
        hasFieldToUpdate = true;
      }
      if (params.price !== undefined) {
        const price = typeof params.price === "number" ? params.price : Number(params.price);
        if (isNaN(price) || price <= 0 || !Number.isFinite(price)) {
          throw new ActionExecutionError("Valid non-negative price is required (must be a positive amount greater than ₹0).", 400, "VALIDATION_ERROR");
        }
        sanitized.price = Math.round(price);
        hasFieldToUpdate = true;
      }

      if (!hasFieldToUpdate) {
        throw new ActionExecutionError("At least one valid field to update must be provided.", 400, "VALIDATION_ERROR");
      }
      break;
    }

    case "CHANGE_SELLER_AVAILABILITY": {
      if (typeof params.isAvailable !== "boolean") {
        throw new ActionExecutionError("Boolean 'isAvailable' field is required.", 400, "VALIDATION_ERROR");
      }
      sanitized.isAvailable = params.isAvailable;
      break;
    }

    case "UPDATE_ORDER_STATUS": {
      const orderNumber =
        typeof params.orderNumber === "string"
          ? params.orderNumber.trim()
          : typeof params.orderId === "string"
          ? params.orderId.trim()
          : "";
      if (!orderNumber) {
        throw new ActionExecutionError("Order number or ID is required.", 400, "VALIDATION_ERROR");
      }
      sanitized.orderNumber = orderNumber;

      const rawStatus =
        typeof params.nextStatus === "string"
          ? params.nextStatus.trim().toLowerCase()
          : typeof params.orderStatus === "string"
          ? params.orderStatus.trim().toLowerCase()
          : typeof params.status === "string"
          ? params.status.trim().toLowerCase()
          : "";

      if (!rawStatus) {
        throw new ActionExecutionError("Next order status is required.", 400, "VALIDATION_ERROR");
      }

      if (!VALID_ORDER_STATUSES.includes(rawStatus as OrderStatus)) {
        throw new ActionExecutionError(
          `Invalid order status '${rawStatus}'. Permitted statuses: ${VALID_ORDER_STATUSES.join(", ")}`,
          400,
          "INVALID_ORDER_STATUS"
        );
      }
      sanitized.nextStatus = rawStatus;

      // Online payment rule: reject any attempt to modify payment status via voice
      if (params.paymentStatus !== undefined || params.collectCash !== undefined) {
        throw new ActionExecutionError(
          "Payment status cannot be modified via voice assistant.",
          400,
          "SELLER_CANNOT_MODIFY_PAYMENT"
        );
      }

      if (typeof params.reason === "string") {
        sanitized.reason = params.reason.trim();
      }
      break;
    }

    case "READ_ORDER_DETAILS": {
      const orderNumber =
        typeof params.orderNumber === "string"
          ? params.orderNumber.trim()
          : typeof params.orderId === "string"
          ? params.orderId.trim()
          : "";
      if (!orderNumber) {
        throw new ActionExecutionError("Order number or ID is required.", 400, "VALIDATION_ERROR");
      }
      sanitized.orderNumber = orderNumber;
      break;
    }

    case "READ_SELLER_AVAILABILITY":
    case "READ_NEW_ORDERS":
    case "EXPLAIN_ORDER_STATUS":
    case "SELLER_GUIDANCE":
      // Read-only actions do not require arguments
      break;
  }

  return { actionType, sanitized };
}

// ---------------------------------------------------------------------------
// Pending Action Creation (Two-Phase Gating)
// ---------------------------------------------------------------------------

export interface CreatePendingActionOptions {
  sellerId: string;
  actionType: AllowlistedActionType;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
  ttlMinutes?: number;
}

export async function createPendingAction(
  options: CreatePendingActionOptions
): Promise<IPendingAction> {
  await connectDB();

  if (!isValidObjectId(options.sellerId)) {
    throw new ActionExecutionError("Invalid seller identity.", 400, "INVALID_SELLER_ID");
  }

  // Validate parameters against action allowlist
  const { sanitized } = validateActionParameters(options.actionType, options.parameters);

  const actionId = `act_${crypto.randomBytes(16).toString("hex")}`;
  const ttlMinutes = options.ttlMinutes ?? 10;
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

  const pending = new PendingAction({
    actionId,
    sellerId: new Types.ObjectId(options.sellerId),
    actionType: options.actionType,
    title: options.title,
    description: options.description,
    parameters: sanitized,
    status: "pending",
    expiresAt,
  });

  await pending.save();
  return pending;
}

// ---------------------------------------------------------------------------
// Confirmation & Execution Engine
// ---------------------------------------------------------------------------

export interface ConfirmAndExecuteOptions {
  actionId: string;
  sellerId: string; // Authenticated seller ID derived from session
  language?: string;
}

export interface ActionResult {
  success: boolean;
  actionId: string;
  actionType: AllowlistedActionType;
  message: string;
  result: Record<string, unknown>;
}

export async function confirmAndExecuteAction(
  options: ConfirmAndExecuteOptions
): Promise<ActionResult> {
  await connectDB();

  const { actionId, sellerId } = options;

  if (!actionId || typeof actionId !== "string") {
    throw new ActionExecutionError("Action ID is required.", 400, "ACTION_ID_REQUIRED");
  }

  if (!isValidObjectId(sellerId)) {
    throw new ActionExecutionError("Invalid authenticated seller session.", 401, "UNAUTHORIZED");
  }

  // 1. Fetch action record (by public actionId or _id)
  const action = await PendingAction.findOne({
    $or: [{ actionId }, ...(isValidObjectId(actionId) ? [{ _id: actionId }] : [])],
  });
  if (!action) {
    throw new ActionExecutionError("Pending action not found.", 404, "ACTION_NOT_FOUND");
  }

  // 2. Strict Ownership Check: Must belong to authenticated seller
  if (action.sellerId.toString() !== sellerId) {
    throw new ActionExecutionError(
      "You do not have permission to confirm or execute another seller's action.",
      403,
      "CROSS_SELLER_FORBIDDEN"
    );
  }

  // 3. Expiration Check
  if (new Date() > action.expiresAt || action.status === "expired") {
    if (action.status === "pending") {
      action.status = "expired";
      await action.save();
    }
    throw new ActionExecutionError(
      "This action confirmation has expired. Please initiate the request again.",
      410,
      "ACTION_EXPIRED"
    );
  }

  // 4. Status Guards
  if (action.status === "cancelled") {
    throw new ActionExecutionError("This action was previously cancelled.", 400, "ACTION_CANCELLED");
  }

  if (action.status === "confirmed") {
    throw new ActionExecutionError("This action has already been executed.", 409, "ACTION_ALREADY_EXECUTED");
  }

  if (action.status !== "pending") {
    throw new ActionExecutionError(`Cannot execute action with status '${action.status}'.`, 400, "INVALID_ACTION_STATE");
  }

  // 5. Atomic Lock: Transition from 'pending' -> 'confirmed' to guarantee single-use execution
  const lockedAction = await PendingAction.findOneAndUpdate(
    {
      actionId,
      sellerId: new Types.ObjectId(sellerId),
      status: "pending",
      expiresAt: { $gt: new Date() },
    },
    { $set: { status: "confirmed" } },
    { returnDocument: "after" }
  );

  if (!lockedAction) {
    throw new ActionExecutionError(
      "Action is no longer eligible for execution (already processed or expired).",
      409,
      "ACTION_LOCK_FAILED"
    );
  }

  // 6. Execute Specific Allowlisted Operation
  try {
    const execResult = await executeLiveBackendAction(
      lockedAction.actionType,
      lockedAction.parameters,
      sellerId,
      options.language
    );

    // Save success result
    lockedAction.result = execResult.result;
    await lockedAction.save();

    return {
      success: true,
      actionId: lockedAction.actionId,
      actionType: lockedAction.actionType,
      message: execResult.message,
      result: execResult.result,
    };
  } catch (err: unknown) {
    // If backend execution fails, record failure status and propagate real error
    lockedAction.status = "failed";
    lockedAction.errorMessage = err instanceof Error ? err.message : "Execution failed";
    await lockedAction.save();

    throw err;
  }
}

// ---------------------------------------------------------------------------
// Cancellation Engine
// ---------------------------------------------------------------------------

export async function cancelPendingAction(
  options: ConfirmAndExecuteOptions
): Promise<{ success: boolean; message: string; actionId: string }> {
  await connectDB();

  const { actionId, sellerId } = options;

  const action = await PendingAction.findOne({
    $or: [{ actionId }, ...(isValidObjectId(actionId) ? [{ _id: actionId }] : [])],
  });
  if (!action) {
    throw new ActionExecutionError("Pending action not found.", 404, "ACTION_NOT_FOUND");
  }

  if (action.sellerId.toString() !== sellerId) {
    throw new ActionExecutionError(
      "You do not have permission to cancel another seller's action.",
      403,
      "CROSS_SELLER_FORBIDDEN"
    );
  }

  if (action.status === "confirmed") {
    throw new ActionExecutionError("Action has already been executed and cannot be cancelled.", 400, "ACTION_ALREADY_EXECUTED");
  }

  action.status = "cancelled";
  await action.save();

  const lang = options.language || "en";
  const cancelMsg =
    lang === "hi"
      ? "कार्रवाई सफलतापूर्वक रद्द कर दी गई।"
      : lang === "mr"
      ? "कृती यशस्वीरित्या रद्द करण्यात आली."
      : lang === "gu"
      ? "ક્રિયા સફળતાપૂર્વક રદ કરવામાં આવી."
      : "Action successfully cancelled.";

  return {
    success: true,
    message: cancelMsg,
    actionId,
  };
}

// ---------------------------------------------------------------------------
// Localized Success Message Helper (Stage 5, Task 9)
// ---------------------------------------------------------------------------

export function formatLocalizedMessage(
  actionType: AllowlistedActionType,
  result: Record<string, unknown>,
  lang: string = "en"
): string {
  const normLang = ["hi", "mr", "gu"].includes(lang) ? lang : "en";
  const dishObj = (result.dish && typeof result.dish === "object" ? result.dish : {}) as Record<string, unknown>;
  const name = String(result.name || dishObj.name || result.dishName || "Dish");
  const price = result.price !== undefined ? result.price : dishObj.price !== undefined ? dishObj.price : result.newPrice;
  const newPrice = result.newPrice !== undefined ? result.newPrice : price;
  const oldPrice = result.oldPrice !== undefined ? result.oldPrice : result.previousPrice !== undefined ? result.previousPrice : price;
  const isAvail = Boolean(result.isAvailable !== undefined ? result.isAvailable : dishObj.isAvailable);
  const orderNum = String(result.orderNumber || "");
  const status = String(result.newStatus || result.orderStatus || "").toUpperCase();

  switch (actionType) {
    case "ADD_DISH": {
      if (normLang === "hi") return `"${name}" ₹${price} में आपके मेन्यू में सफलतापूर्वक जोड़ दी गई है।`;
      if (normLang === "mr") return `"${name}" ₹${price} मध्ये मेनूमध्ये यशस्वीरित्या जोडली गेली आहे.`;
      if (normLang === "gu") return `"${name}" ₹${price} માં તમારા મેનુમાં સફળતાપૂર્વક ઉમેરી દેવામાં આવી છે.`;
      return `Successfully added "${name}" to your menu for ₹${price}.`;
    }
    case "CHANGE_DISH_PRICE": {
      if (normLang === "hi") return `"${name}" की कीमत ₹${newPrice} अपडेट कर दी गई है।`;
      if (normLang === "mr") return `"${name}" ची किंमत ₹${newPrice} अपडेट केली गेली आहे.`;
      if (normLang === "gu") return `"${name}" ની કિંમત ₹${newPrice} અપડેટ કરવામાં આવી છે.`;
      return `Price for "${name}" updated from ₹${oldPrice} to ₹${newPrice}.`;
    }
    case "CHANGE_DISH_AVAILABILITY": {
      if (normLang === "hi") return `"${name}" अब ${isAvail ? "उपलब्ध (Available)" : "सोल्ड आउट (Sold Out)"} है।`;
      if (normLang === "mr") return `"${name}" आता ${isAvail ? "उपलब्ध" : "सोल्ड आऊट"} आहे.`;
      if (normLang === "gu") return `"${name}" હવે ${isAvail ? "ઉપલબ્ધ" : "સોલ્ડ આઉટ"} છે.`;
      const statusText = isAvail ? "Available" : "Sold Out";
      return `"${name}" is now marked as ${statusText}.`;
    }
    case "CHANGE_SELLER_AVAILABILITY": {
      if (normLang === "hi") return `आपका किचन अब ${isAvail ? "खुला है और नए ऑर्डर स्वीकार कर रहा है" : "बंद (ऑफलाइन) कर दिया गया है"}।`;
      if (normLang === "mr") return `तुमचे किचन आता ${isAvail ? "सुरू आहे आणि नवीन ऑर्डर्स घेत आहे" : "बंद (ऑफलाइन) केले आहे"}.`;
      if (normLang === "gu") return `તમારું કિચન હવે ${isAvail ? "ચાલુ છે અને નવા ઓર્ડર સ્વીકારી રહ્યું છે" : "બંધ (ઓફલાઇન) કરી દીધું છે"}.`;
      const statusText = isAvail ? "OPEN" : "CLOSED";
      return `Your kitchen is now ${statusText} for orders.`;
    }
    case "UPDATE_ORDER_STATUS": {
      if (normLang === "hi") return `ऑर्डर ${orderNum} का स्टेटस अब "${status}" हो गया है।`;
      if (normLang === "mr") return `ऑर्डर ${orderNum} चे स्टेटस आता "${status}" झाले आहे.`;
      if (normLang === "gu") return `ઓર્ડર ${orderNum} નું સ્ટેટસ હવે "${status}" થઈ ગયું છે.`;
      return `Order ${orderNum} status successfully updated to "${status}".`;
    }
    case "EDIT_DISH": {
      if (normLang === "hi") return `"${name}" के विवरण अपडेट कर दिए गए हैं।`;
      if (normLang === "mr") return `"${name}" चे तपशील अपडेट केले गेले आहेत.`;
      if (normLang === "gu") return `"${name}" ની વિગતો અપડેટ કરવામાં આવી છે.`;
      return `Updated details for "${name}".`;
    }
    default:
      return "Action executed successfully.";
  }
}

// ---------------------------------------------------------------------------
// Real Backend Operations Dispatcher (Direct Model & Service Integration)
// ---------------------------------------------------------------------------

async function executeLiveBackendAction(
  actionType: AllowlistedActionType,
  params: Record<string, unknown>,
  sellerId: string,
  language: string = "en"
): Promise<{ message: string; result: Record<string, unknown> }> {
  // 1. Verify seller profile is active
  const seller = await Seller.findById(sellerId);
  if (!seller) {
    throw new ActionExecutionError("Seller profile not found.", 404, "SELLER_NOT_FOUND");
  }

  switch (actionType) {
    case "ADD_DISH": {
      const newDish = new Dish({
        sellerId: seller._id, // Strictly bound to authenticated seller
        name: params.name,
        description: params.description || "",
        price: params.price,
        currency: "INR",
        portionSize: params.portionSize,
        category: params.category,
        imageUrl: "",
        isAvailable: params.isAvailable !== false,
        isActive: true,
      });

      await newDish.save();

      const result = {
        dishId: newDish._id.toString(),
        name: newDish.name,
        price: newDish.price,
        portionSize: newDish.portionSize,
        category: newDish.category,
        isAvailable: newDish.isAvailable,
      };

      return {
        message: formatLocalizedMessage("ADD_DISH", result, language),
        result,
      };
    }

    case "CHANGE_DISH_PRICE": {
      const dish = await resolveSellerDish(sellerId, params.dishId as string | undefined, params.dishName as string | undefined);
      const oldPrice = dish.price;
      dish.price = params.price as number;
      await dish.save();

      const result = {
        dishId: dish._id.toString(),
        name: dish.name,
        oldPrice,
        newPrice: dish.price,
      };

      return {
        message: formatLocalizedMessage("CHANGE_DISH_PRICE", result, language),
        result,
      };
    }

    case "CHANGE_DISH_AVAILABILITY": {
      const dish = await resolveSellerDish(sellerId, params.dishId as string | undefined, params.dishName as string | undefined);
      dish.isAvailable = params.isAvailable as boolean;
      await dish.save();

      const result = {
        dishId: dish._id.toString(),
        name: dish.name,
        isAvailable: dish.isAvailable,
      };

      return {
        message: formatLocalizedMessage("CHANGE_DISH_AVAILABILITY", result, language),
        result,
      };
    }

    case "EDIT_DISH": {
      const dish = await resolveSellerDish(sellerId, params.dishId as string | undefined, params.dishName as string | undefined);

      if (params.description !== undefined) {
        dish.description = String(params.description).trim();
      }
      if (params.portionSize !== undefined) {
        dish.portionSize = String(params.portionSize).trim();
      }
      if (params.category !== undefined) {
        dish.category = String(params.category).trim();
      }
      if (params.price !== undefined) {
        dish.price = params.price as number;
      }

      await dish.save();

      const result = {
        dishId: dish._id.toString(),
        name: dish.name,
        description: dish.description,
        price: dish.price,
        portionSize: dish.portionSize,
        category: dish.category,
      };

      return {
        message: formatLocalizedMessage("EDIT_DISH", result, language),
        result,
      };
    }

    case "CHANGE_SELLER_AVAILABILITY": {
      seller.isAvailable = params.isAvailable as boolean;
      await seller.save();

      // Verify the actual saved state in MongoDB
      const reloaded = await Seller.findById(seller._id);
      const isAvailable = Boolean(reloaded?.isAvailable);

      const result = {
        sellerId: seller._id.toString(),
        displayName: seller.displayName,
        isAvailable,
      };

      return {
        message: formatLocalizedMessage("CHANGE_SELLER_AVAILABILITY", result, language),
        result,
      };
    }

    case "UPDATE_ORDER_STATUS": {
      const orderNumber = String(params.orderNumber || "").trim();
      const nextStatus = String(params.nextStatus || "").trim().toLowerCase() as OrderStatus;

      // Query order strictly by sellerId to prevent cross-seller mutations
      const order = await Order.findOne({
        sellerId: new Types.ObjectId(sellerId),
        $or: [
          { orderNumber: orderNumber.toUpperCase() },
          { orderNumber },
          ...(isValidObjectId(orderNumber) ? [{ _id: new Types.ObjectId(orderNumber) }] : []),
        ],
      });

      if (!order) {
        // Cross-seller check: check if order exists for another kitchen
        const crossCheck = await Order.findOne({
          $or: [
            { orderNumber: orderNumber.toUpperCase() },
            { orderNumber },
            ...(isValidObjectId(orderNumber) ? [{ _id: new Types.ObjectId(orderNumber) }] : []),
          ],
        });
        if (crossCheck && crossCheck.sellerId.toString() !== sellerId) {
          throw new ActionExecutionError(
            "You do not have permission to modify another seller's order.",
            403,
            "CROSS_SELLER_FORBIDDEN"
          );
        }
        throw new ActionExecutionError(
          `Order "${orderNumber}" was not found among your kitchen orders.`,
          404,
          "ORDER_NOT_FOUND"
        );
      }

      // Check terminal state
      if (order.orderStatus === "delivered" || order.orderStatus === "cancelled") {
        throw new ActionExecutionError(
          `Cannot modify order in terminal state '${order.orderStatus}'.`,
          400,
          "TERMINAL_ORDER_STATUS"
        );
      }

      // Check permitted transition
      const allowedTransitions = ALLOWED_STATUS_TRANSITIONS[order.orderStatus] || [];
      if (!allowedTransitions.includes(nextStatus)) {
        throw new ActionExecutionError(
          `Invalid status transition from '${order.orderStatus}' to '${nextStatus}'. Permitted transitions: ${allowedTransitions.join(", ") || "none"}`,
          400,
          "INVALID_STATUS_TRANSITION"
        );
      }

      // Online payment check: online orders must be paid before being confirmed or prepared
      if (
        order.paymentMethod === "ONLINE" &&
        order.paymentStatus !== "paid" &&
        nextStatus !== "cancelled"
      ) {
        throw new ActionExecutionError(
          "Online orders must be paid before they can be confirmed or prepared.",
          400,
          "ONLINE_ORDER_UNPAID"
        );
      }

      const prevStatus = order.orderStatus;
      order.orderStatus = nextStatus;

      // For COD orders marked delivered, mark payment collected if requested
      if (order.paymentMethod === "COD" && nextStatus === "delivered" && (params.markPaid || params.isPaid)) {
        order.paymentStatus = "paid";
      }

      if (!order.statusHistory) {
        order.statusHistory = [];
      }
      order.statusHistory.push({
        previousStatus: prevStatus,
        newStatus: nextStatus,
        timestamp: new Date(),
        actorRole: "seller",
        actorName: seller.displayName || "Food Seller",
        reason: (params.reason as string) || `Voice assistant update to ${nextStatus}`,
      });

      await order.save();

      // Verify actual saved state in MongoDB
      const reloadedOrder = await Order.findById(order._id);
      const verifiedStatus = reloadedOrder?.orderStatus || nextStatus;

      const result = {
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        previousStatus: prevStatus,
        newStatus: verifiedStatus,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
      };

      return {
        message: formatLocalizedMessage("UPDATE_ORDER_STATUS", result, language),
        result,
      };
    }

    default:
      throw new ActionExecutionError(`Action '${actionType}' is not executable.`, 400, "UNSUPPORTED_ACTION");
  }
}

// ---------------------------------------------------------------------------
// Dish Resolver Helper (Guarantees Strict Seller Ownership)
// ---------------------------------------------------------------------------

async function resolveSellerDish(
  sellerId: string,
  dishId?: string,
  dishName?: string
): Promise<IDish> {
  // If dishId provided, check by ID first
  if (dishId) {
    if (!isValidObjectId(dishId)) {
      throw new ActionExecutionError("Invalid dish ID format.", 400, "INVALID_DISH_ID");
    }
    const dish = await Dish.findById(dishId);
    if (!dish || !dish.isActive) {
      throw new ActionExecutionError("Dish not found in menu.", 404, "DISH_NOT_FOUND");
    }
    // Strict seller ownership check
    if (dish.sellerId.toString() !== sellerId) {
      throw new ActionExecutionError(
        "You do not have permission to modify another seller's dish.",
        403,
        "CROSS_SELLER_FORBIDDEN"
      );
    }
    return dish;
  }

  // If dishName provided, match by name among seller's active dishes
  if (dishName) {
    // 1. Exact match (case-insensitive)
    const exactMatches = await Dish.find({
      sellerId: new Types.ObjectId(sellerId),
      name: { $regex: new RegExp(`^${escapeRegex(dishName)}$`, "i") },
      isActive: true,
    });

    if (exactMatches.length === 1) {
      return exactMatches[0];
    }

    if (exactMatches.length > 1) {
      const matchNames = exactMatches.map((d) => `"${d.name}"`).join(", ");
      throw new ActionExecutionError(
        `Multiple dishes found matching "${dishName}" (${matchNames}). Please specify the exact dish name.`,
        400,
        "AMBIGUOUS_DISH_NAME"
      );
    }

    // 2. Partial match fallback (e.g. "Thepla" matches "Methi Thepla")
    const partialMatches = await Dish.find({
      sellerId: new Types.ObjectId(sellerId),
      name: { $regex: new RegExp(escapeRegex(dishName), "i") },
      isActive: true,
    });

    if (partialMatches.length === 1) {
      return partialMatches[0];
    }

    if (partialMatches.length > 1) {
      const matchNames = partialMatches.map((d) => `"${d.name}"`).join(", ");
      throw new ActionExecutionError(
        `Multiple dishes found matching "${dishName}" (${matchNames}). Please specify which one you want to update.`,
        400,
        "AMBIGUOUS_DISH_NAME"
      );
    }

    throw new ActionExecutionError(
      `Could not find dish "${dishName}" in your menu.`,
      404,
      "DISH_NOT_FOUND"
    );
  }

  throw new ActionExecutionError("Neither dishId nor dishName provided.", 400, "MISSING_DISH_IDENTIFIER");
}

// ---------------------------------------------------------------------------
// Read-Only Action Execution (Direct, Safe Queries — No Confirmation Required)
// ---------------------------------------------------------------------------

export interface ReadOnlyActionResult {
  success: boolean;
  actionType: AllowlistedActionType;
  message: string;
  result: Record<string, unknown>;
  data: Record<string, unknown>;
}

export async function executeReadOnlyAction(
  actionType: AllowlistedActionType,
  sellerId: string,
  params: Record<string, unknown> = {}
): Promise<ReadOnlyActionResult> {
  await connectDB();

  const seller = await Seller.findById(sellerId);
  if (!seller) {
    throw new ActionExecutionError("Seller profile not found.", 404, "SELLER_NOT_FOUND");
  }

  switch (actionType) {
    case "READ_SELLER_AVAILABILITY": {
      const statusText = seller.isAvailable ? "OPEN" : "CLOSED";
      const payload = {
        isAvailable: seller.isAvailable,
        kitchenName: seller.displayName,
      };
      return {
        success: true,
        actionType,
        message: `Your kitchen "${seller.displayName}" is currently ${statusText}.`,
        result: payload,
        data: payload,
      };
    }

    case "READ_NEW_ORDERS": {
      const pendingOrders = await Order.find({
        sellerId: new Types.ObjectId(sellerId),
        orderStatus: { $in: ["pending", "confirmed", "preparing"] },
      })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean<IOrder[]>();

      const count = pendingOrders.length;
      const orderSummary = pendingOrders.map((o) => ({
        orderNumber: o.orderNumber,
        status: o.orderStatus,
        totalAmount: o.totalAmount,
        itemsCount: o.items.length,
        customerName: o.deliveryDetails?.customerName || "Customer",
        createdAt: o.createdAt,
      }));

      const payload = {
        count,
        orders: orderSummary,
      };

      return {
        success: true,
        actionType,
        message:
          count === 0
            ? "You currently have no pending orders waiting."
            : `You have ${count} active or pending order${count === 1 ? "" : "s"} waiting.`,
        result: payload,
        data: payload,
      };
    }

    case "READ_ORDER_DETAILS": {
      const queryStr = String(params.orderNumber || "").trim();
      if (!queryStr) {
        throw new ActionExecutionError("Please specify an order number.", 400, "ORDER_NUMBER_REQUIRED");
      }

      // Query strictly by sellerId to prevent cross-seller exposure
      let order: IOrder | null = null;
      if (queryStr.toLowerCase() === "latest" || queryStr.toLowerCase() === "recent") {
        order = await Order.findOne({ sellerId: new Types.ObjectId(sellerId) })
          .sort({ createdAt: -1 })
          .lean<IOrder | null>();
      } else {
        order = await Order.findOne({
          sellerId: new Types.ObjectId(sellerId),
          $or: [
            { orderNumber: queryStr.toUpperCase() },
            { orderNumber: queryStr },
            ...(isValidObjectId(queryStr) ? [{ _id: new Types.ObjectId(queryStr) }] : []),
          ],
        }).lean<IOrder | null>();
      }

      if (!order) {
        throw new ActionExecutionError(
          `Order "${queryStr}" was not found among your kitchen orders.`,
          404,
          "ORDER_NOT_FOUND"
        );
      }

      const payload = {
        id: order._id.toString(),
        orderNumber: order.orderNumber,
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        totalAmount: order.totalAmount,
        customerName: order.deliveryDetails?.customerName || "Customer",
        deliveryAddress: order.deliveryDetails?.deliveryAddress || "",
        items: order.items.map((i) => ({
          name: i.dishNameSnapshot,
          quantity: i.quantity,
          price: i.priceSnapshot,
          itemTotal: i.itemTotal,
        })),
      };

      return {
        success: true,
        actionType,
        message: `Details for order ${order.orderNumber}: Status is "${order.orderStatus.toUpperCase()}", total amount ₹${order.totalAmount}.`,
        result: payload,
        data: payload,
      };
    }

    case "EXPLAIN_ORDER_STATUS": {
      const payload = {
        statuses: {
          pending: "New order received, waiting for seller acceptance",
          confirmed: "Seller accepted the order",
          preparing: "Kitchen is preparing the food",
          ready: "Food is ready for delivery pickup",
          out_for_delivery: "Rider is delivering food to the customer",
          delivered: "Order has been safely delivered to customer",
          cancelled: "Order was cancelled",
        },
      };

      return {
        success: true,
        actionType,
        message: "Here is how SheCook order statuses work: 'Pending' means order received; 'Confirmed' means seller accepted; 'Preparing' means food is cooking; 'Ready' means packed for pickup; 'Out for Delivery' means driver dispatched; and 'Delivered' means completed.",
        result: payload,
        data: payload,
      };
    }

    case "SELLER_GUIDANCE": {
      const payload = {
        sampleCommands: [
          "Change dish price to ₹...",
          "Mark dish as sold out / available",
          "Open or close kitchen",
          "Check my new orders",
          "Add a new dish to menu",
        ],
      };

      return {
        success: true,
        actionType,
        message: "You can manage your home food business hands-free! Try saying 'Kitchen band karo', 'Change Pav Bhaji price to 160 rupees', 'Any new orders?', or 'Add new Gujarati Thali'.",
        result: payload,
        data: payload,
      };
    }

    default:
      throw new ActionExecutionError(`Action '${actionType}' is not supported.`, 400, "UNSUPPORTED_ACTION");
  }
}

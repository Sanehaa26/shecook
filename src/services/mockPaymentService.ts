import crypto from "crypto";
import { connectDB } from "@/lib/mongodb";
import { Order, PaymentStatus } from "@/models/Order";
import "@/models/Seller";
import { isValidObjectId } from "@/lib/validation";

export type SimulatedPaymentOutcome = "success" | "failure" | "cancel";
export type OnlinePaymentChannel = "UPI" | "CARD" | "NET_BANKING";

const VALID_ONLINE_CHANNELS: readonly OnlinePaymentChannel[] = ["UPI", "CARD", "NET_BANKING"];

export function normalizePaymentChannel(channel?: string | null): OnlinePaymentChannel | undefined {
  if (!channel || typeof channel !== "string") return undefined;
  const upper = channel.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (VALID_ONLINE_CHANNELS.includes(upper as OnlinePaymentChannel)) {
    return upper as OnlinePaymentChannel;
  }
  return undefined;
}

function getChannelLabel(channel?: OnlinePaymentChannel): string {
  switch (channel) {
    case "UPI":
      return "UPI";
    case "CARD":
      return "Card";
    case "NET_BANKING":
      return "Net Banking";
    default:
      return "online";
  }
}

export class PaymentSimulationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = "PAYMENT_SIMULATION_ERROR") {
    super(message);
    this.name = "PaymentSimulationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface ProcessOrderPaymentParams {
  orderIdentifier: string; // Mongo ID or orderNumber
  outcome: SimulatedPaymentOutcome;
  paymentChannel?: OnlinePaymentChannel;
  authenticatedUserId?: string | null;
  isAdmin?: boolean;
  guestToken?: string | null;
}

export interface ProcessGroupPaymentParams {
  checkoutGroupId: string;
  outcome: SimulatedPaymentOutcome;
  paymentChannel?: OnlinePaymentChannel;
  authenticatedUserId?: string | null;
  isAdmin?: boolean;
  guestToken?: string | null;
}

export interface FormattedSimulatedPayment {
  orderId: string;
  orderNumber: string;
  sellerName?: string;
  totalAmount: number;
  paymentMethod: "ONLINE";
  paymentStatus: PaymentStatus;
  orderStatus: string;
  paymentReference: string | null;
  paidAt: string | null;
  paymentFailureReason: string | null;
  isDemoPayment: boolean;
}

export interface PaymentSimulationResponse {
  success: boolean;
  outcome: SimulatedPaymentOutcome;
  message: string;
  orders: FormattedSimulatedPayment[];
  processedCount: number;
}

/**
 * Checks whether the simulated payment service is permitted to run.
 * Allowed in development and testing environments, or when explicitly enabled for academic demonstration.
 * Blocked in production deployments to prevent accidental simulation of real transactions.
 */
export function isPaymentSimulationAllowed(): boolean {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }
  // Allow if demo mode is explicitly enabled via environment variable
  return (
    process.env.ENABLE_DEMO_PAYMENTS === "true" ||
    process.env.NEXT_PUBLIC_DEMO_MODE === "true"
  );
}

/**
 * Generates an authoritative, clearly labeled demo payment reference.
 * Example format: DEMO-PAY-261105-A7B8C9 (or DEMO-UPI-..., DEMO-CARD-..., DEMO-NB-...)
 */
export function generateDemoPaymentReference(channel?: OnlinePaymentChannel): string {
  const dateStr = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const randomHex = crypto.randomBytes(3).toString("hex").toUpperCase();
  const prefix =
    channel === "UPI"
      ? "DEMO-UPI"
      : channel === "CARD"
      ? "DEMO-CARD"
      : channel === "NET_BANKING"
      ? "DEMO-NB"
      : "DEMO-PAY";
  return `${prefix}-${dateStr}-${randomHex}`;
}

/**
 * Verifies authorization for an order:
 * 1. Authenticated customer owns the order, OR
 * 2. Authenticated user is an admin, OR
 * 3. Guest tracking token matches the SHA-256 hash stored in MongoDB.
 */
function verifyOrderAuthorization(
  order: { customerId?: unknown; guestTokenHash?: string | null },
  authenticatedUserId?: string | null,
  isAdmin = false,
  guestToken?: string | null
): boolean {
  if (isAdmin) return true;

  if (authenticatedUserId && order.customerId) {
    if (order.customerId.toString() === authenticatedUserId) {
      return true;
    }
  }

  if (guestToken && order.guestTokenHash) {
    const hashed = crypto.createHash("sha256").update(guestToken.trim()).digest("hex");
    if (hashed === order.guestTokenHash) {
      return true;
    }
  }

  return false;
}

/**
 * Processes a simulated payment for a single order.
 */
export async function processSimulatedOrderPayment(
  params: ProcessOrderPaymentParams
): Promise<PaymentSimulationResponse> {
  // 1. Environment Guard: block simulation in production
  if (!isPaymentSimulationAllowed()) {
    throw new PaymentSimulationError(
      "Simulated online payments are disabled in the production environment.",
      403,
      "SIMULATION_DISABLED_IN_PRODUCTION"
    );
  }

  const { orderIdentifier, outcome, paymentChannel, authenticatedUserId, isAdmin, guestToken } = params;
  const channel = normalizePaymentChannel(paymentChannel);
  const channelLabel = getChannelLabel(channel);

  if (!["success", "failure", "cancel"].includes(outcome)) {
    throw new PaymentSimulationError(
      "Invalid payment simulation outcome. Must be 'success', 'failure', or 'cancel'.",
      400,
      "INVALID_SIMULATION_OUTCOME"
    );
  }

  await connectDB();

  // 2. Locate the Order
  let query: Record<string, unknown>;
  if (isValidObjectId(orderIdentifier)) {
    query = { _id: orderIdentifier };
  } else {
    query = { orderNumber: orderIdentifier.trim() };
  }

  const order = await Order.findOne(query).populate<{ sellerId: { displayName: string } }>({
    path: "sellerId",
    select: "displayName",
  });

  if (!order) {
    throw new PaymentSimulationError(
      "Order not found for online payment simulation.",
      404,
      "ORDER_NOT_FOUND"
    );
  }

  // 3. Verify Access Authorization
  const isAuthorized = verifyOrderAuthorization(order, authenticatedUserId, isAdmin, guestToken);
  if (!isAuthorized) {
    throw new PaymentSimulationError(
      "You are not authorized to simulate payment for this order.",
      403,
      "UNAUTHORIZED_PAYMENT_SIMULATION"
    );
  }

  // 4. Verify Payment Method is ONLINE
  if (order.paymentMethod !== "ONLINE") {
    throw new PaymentSimulationError(
      `Cannot simulate online payment for order #${order.orderNumber} because its payment method is '${order.paymentMethod}'. Cash on Delivery orders are paid upon physical arrival.`,
      400,
      "INVALID_PAYMENT_METHOD_FOR_SIMULATION"
    );
  }

  // 5. Duplicate Payment Prevention: Check if order is already paid
  if (order.paymentStatus === "paid") {
    throw new PaymentSimulationError(
      `Order #${order.orderNumber} is already marked as paid with reference ${order.paymentReference || "(Demo)"}. Duplicate simulated payments cannot be applied.`,
      409,
      "ORDER_ALREADY_PAID"
    );
  }

  // 6. Execute Simulated Payment Outcome
  let responseMessage = "";

  if (outcome === "success") {
    order.paymentStatus = "paid";
    order.paidAt = new Date();
    order.paymentReference = generateDemoPaymentReference(channel);
    order.paymentFailureReason = null;
    order.isDemoPayment = true;
    // Order status remains "pending" until the seller reviews and confirms it
    responseMessage = `Simulated ${channelLabel} payment successful. Reference: ${order.paymentReference}. Order #${order.orderNumber} has been marked as paid.`;
  } else if (outcome === "failure") {
    order.paymentStatus = "failed";
    order.paymentFailureReason = `Simulated ${channelLabel} payment decline (Demo test failure)`;
    order.isDemoPayment = true;
    // Order status remains pending, customer can retry
    responseMessage = `Simulated ${channelLabel} payment failed for order #${order.orderNumber}. The transaction was declined for testing.`;
  } else {
    // "cancel"
    order.paymentStatus = "pending";
    order.paymentFailureReason = `${channelLabel} payment session was cancelled by customer (Demo)`;
    order.isDemoPayment = true;
    responseMessage = `Simulated ${channelLabel} payment cancelled for order #${order.orderNumber}. Payment remains pending.`;
  }

  await order.save();

  const sellerInfo = order.sellerId as unknown as { displayName?: string };

  const formatted: FormattedSimulatedPayment = {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    sellerName: sellerInfo?.displayName || "Home Kitchen",
    totalAmount: order.totalAmount,
    paymentMethod: "ONLINE",
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    paymentReference: order.paymentReference || null,
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    paymentFailureReason: order.paymentFailureReason || null,
    isDemoPayment: Boolean(order.isDemoPayment),
  };

  return {
    success: outcome === "success",
    outcome,
    message: responseMessage,
    orders: [formatted],
    processedCount: 1,
  };
}

/**
 * Processes simulated payment for all orders within a checkout session (multi-seller order support).
 * Each seller order receives its own distinct demo payment reference and separate database update.
 */
export async function processSimulatedGroupPayment(
  params: ProcessGroupPaymentParams
): Promise<PaymentSimulationResponse> {
  if (!isPaymentSimulationAllowed()) {
    throw new PaymentSimulationError(
      "Simulated online payments are disabled in the production environment.",
      403,
      "SIMULATION_DISABLED_IN_PRODUCTION"
    );
  }

  const { checkoutGroupId, outcome, paymentChannel, authenticatedUserId, isAdmin, guestToken } = params;
  const channel = normalizePaymentChannel(paymentChannel);
  const channelLabel = getChannelLabel(channel);

  if (!checkoutGroupId || typeof checkoutGroupId !== "string") {
    throw new PaymentSimulationError(
      "Missing checkout group identifier.",
      400,
      "MISSING_CHECKOUT_GROUP_ID"
    );
  }

  if (!["success", "failure", "cancel"].includes(outcome)) {
    throw new PaymentSimulationError(
      "Invalid payment simulation outcome. Must be 'success', 'failure', or 'cancel'.",
      400,
      "INVALID_SIMULATION_OUTCOME"
    );
  }

  await connectDB();

  const orders = await Order.find({ checkoutGroupId: checkoutGroupId.trim() }).populate<{
    sellerId: { displayName: string };
  }>({
    path: "sellerId",
    select: "displayName",
  });

  if (!orders || orders.length === 0) {
    throw new PaymentSimulationError(
      "No orders found for the specified checkout group.",
      404,
      "GROUP_ORDERS_NOT_FOUND"
    );
  }

  // Verify access authorization for all orders in group
  for (const ord of orders) {
    const isAuth = verifyOrderAuthorization(ord, authenticatedUserId, isAdmin, guestToken);
    if (!isAuth) {
      throw new PaymentSimulationError(
        `You are not authorized to simulate payment for order #${ord.orderNumber}.`,
        403,
        "UNAUTHORIZED_PAYMENT_SIMULATION"
      );
    }
  }

  const formattedResults: FormattedSimulatedPayment[] = [];

  for (const ord of orders) {
    if (ord.paymentMethod !== "ONLINE") {
      continue;
    }

    if (ord.paymentStatus === "paid") {
      // Already paid; keep existing state without overriding or duplicating
      const sellerInfo = ord.sellerId as unknown as { displayName?: string };
      formattedResults.push({
        orderId: ord._id.toString(),
        orderNumber: ord.orderNumber,
        sellerName: sellerInfo?.displayName || "Home Kitchen",
        totalAmount: ord.totalAmount,
        paymentMethod: "ONLINE",
        paymentStatus: ord.paymentStatus,
        orderStatus: ord.orderStatus,
        paymentReference: ord.paymentReference || null,
        paidAt: ord.paidAt ? ord.paidAt.toISOString() : null,
        paymentFailureReason: ord.paymentFailureReason || null,
        isDemoPayment: Boolean(ord.isDemoPayment),
      });
      continue;
    }

    if (outcome === "success") {
      ord.paymentStatus = "paid";
      ord.paidAt = new Date();
      ord.paymentReference = generateDemoPaymentReference(channel);
      ord.paymentFailureReason = null;
      ord.isDemoPayment = true;
    } else if (outcome === "failure") {
      ord.paymentStatus = "failed";
      ord.paymentFailureReason = `Simulated ${channelLabel} payment decline (Demo test failure)`;
      ord.isDemoPayment = true;
    } else {
      ord.paymentStatus = "pending";
      ord.paymentFailureReason = `${channelLabel} payment session was cancelled by customer (Demo)`;
      ord.isDemoPayment = true;
    }

    await ord.save();

    const sellerInfo = ord.sellerId as unknown as { displayName?: string };
    formattedResults.push({
      orderId: ord._id.toString(),
      orderNumber: ord.orderNumber,
      sellerName: sellerInfo?.displayName || "Home Kitchen",
      totalAmount: ord.totalAmount,
      paymentMethod: "ONLINE",
      paymentStatus: ord.paymentStatus,
      orderStatus: ord.orderStatus,
      paymentReference: ord.paymentReference || null,
      paidAt: ord.paidAt ? ord.paidAt.toISOString() : null,
      paymentFailureReason: ord.paymentFailureReason || null,
      isDemoPayment: Boolean(ord.isDemoPayment),
    });
  }

  return {
    success: outcome === "success",
    outcome,
    message:
      outcome === "success"
        ? `Successfully processed simulated ${channelLabel} payment for ${formattedResults.length} kitchen order(s).`
        : outcome === "failure"
        ? `Simulated ${channelLabel} payment failed for ${formattedResults.length} kitchen order(s).`
        : `Simulated ${channelLabel} payment cancelled for ${formattedResults.length} kitchen order(s).`,
    orders: formattedResults,
    processedCount: formattedResults.length,
  };
}

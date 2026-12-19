import crypto from "crypto";
import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { Order, IOrder, IOrderItem, IDeliveryDetails, PaymentMethod } from "@/models/Order";
import { Dish, IDish } from "@/models/Dish";
import { Seller, ISeller } from "@/models/Seller";
import { User, IUser } from "@/models/User";
import { isValidObjectId } from "@/lib/validation";
import { SanitizedUser } from "@/lib/auth/guard";

export interface OrderItemInput {
  dishId: string;
  quantity: number;
}

export interface OrderCustomerInput {
  fullName: string;
  phone: string;
  deliveryAddress: string;
  locality: string;
  city: string;
  pincode: string;
  landmark?: string;
  customerNote?: string;
}

export interface CreateOrderParams {
  items: OrderItemInput[];
  customer: OrderCustomerInput;
  paymentMethod: PaymentMethod;
  idempotencyKey?: string;
  authenticatedUser?: SanitizedUser | null;
}

export interface FormattedOrderResult {
  id: string;
  orderNumber: string;
  sellerId: string;
  sellerName: string;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  itemCount: number;
  items: {
    dishId: string;
    name: string;
    price: number;
    portionSize: string;
    quantity: number;
    itemTotal: number;
  }[];
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference?: string | null;
  paidAt?: Date | null;
  paymentFailureReason?: string | null;
  isDemoPayment?: boolean;
  deliveryDetails: IDeliveryDetails;
  createdAt: Date;
}

export interface CreateOrdersResult {
  checkoutGroupId: string;
  orders: FormattedOrderResult[];
  totalAmount: number;
  totalItems: number;
  orderCount: number;
  isGuest: boolean;
  guestToken?: string;
}

export class OrderValidationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = "ORDER_VALIDATION_ERROR") {
    super(message);
    this.name = "OrderValidationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function validateIndianPhone(phone: string): boolean {
  const clean = phone.replace(/[\s\-+]/g, "");
  if (/^[6-9]\d{9}$/.test(clean)) return true;
  if (/^91[6-9]\d{9}$/.test(clean)) return true;
  return false;
}

export function validateIndianPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode.trim());
}

export function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `ORD-${datePart}-${randomPart}`;
}

export function generateGuestToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(24).toString("hex");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  return { token, hash };
}

// ---------------------------------------------------------------------------
// Main Order Creation Service Function
// ---------------------------------------------------------------------------

export async function createOrders(
  params: CreateOrderParams
): Promise<CreateOrdersResult> {
  await connectDB();

  // 1. Basic Items Validation
  if (!params.items || !Array.isArray(params.items) || params.items.length === 0) {
    throw new OrderValidationError(
      "Your order must contain at least one dish.",
      400,
      "EMPTY_CART"
    );
  }

  for (const item of params.items) {
    if (!item.dishId || !isValidObjectId(item.dishId)) {
      throw new OrderValidationError(
        `Invalid dish identifier provided: ${item.dishId}`,
        400,
        "INVALID_DISH_ID"
      );
    }
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new OrderValidationError(
        "Item quantities must be positive integers (at least 1).",
        400,
        "INVALID_QUANTITY"
      );
    }
    if (qty > 50) {
      throw new OrderValidationError(
        "Maximum quantity allowed per dish is 50 portions.",
        400,
        "QUANTITY_LIMIT_EXCEEDED"
      );
    }
  }

  // 2. Customer Information Validation
  const { customer } = params;
  if (!customer) {
    throw new OrderValidationError(
      "Customer and delivery details are required.",
      400,
      "MISSING_CUSTOMER_INFO"
    );
  }

  const fullName = customer.fullName?.trim();
  if (!fullName || fullName.length < 2) {
    throw new OrderValidationError(
      "Recipient full name must be at least 2 characters.",
      400,
      "INVALID_NAME"
    );
  }

  const phone = customer.phone?.trim();
  if (!phone || !validateIndianPhone(phone)) {
    throw new OrderValidationError(
      "A valid 10-digit Indian mobile number is required.",
      400,
      "INVALID_PHONE"
    );
  }

  const deliveryAddress = customer.deliveryAddress?.trim();
  if (!deliveryAddress || deliveryAddress.length < 5) {
    throw new OrderValidationError(
      "Please enter a complete street address or house number.",
      400,
      "INVALID_ADDRESS"
    );
  }

  const locality = customer.locality?.trim();
  if (!locality) {
    throw new OrderValidationError(
      "Locality or area is required.",
      400,
      "INVALID_LOCALITY"
    );
  }

  const city = customer.city?.trim();
  if (!city) {
    throw new OrderValidationError("City is required.", 400, "INVALID_CITY");
  }

  const pincode = customer.pincode?.trim();
  if (!pincode || !validateIndianPincode(pincode)) {
    throw new OrderValidationError(
      "A valid 6-digit Indian PIN code is required.",
      400,
      "INVALID_PINCODE"
    );
  }

  // 3. Payment Method Validation
  if (!["COD", "ONLINE"].includes(params.paymentMethod)) {
    throw new OrderValidationError(
      "Payment method must be either 'COD' or 'ONLINE'.",
      400,
      "INVALID_PAYMENT_METHOD"
    );
  }

  // 4. Authenticated User Check (e.g. Reject suspended user accounts)
  if (params.authenticatedUser) {
    if (params.authenticatedUser.accountStatus === "suspended") {
      throw new OrderValidationError(
        "Your account is suspended. You cannot place new orders.",
        403,
        "ACCOUNT_SUSPENDED"
      );
    }
  }

  // 5. Idempotency Check: Prevent duplicate orders on network retries
  if (params.idempotencyKey && params.idempotencyKey.trim()) {
    const existingOrders = await Order.find({
      idempotencyKey: params.idempotencyKey.trim(),
    })
      .populate<{ sellerId: ISeller }>("sellerId", "displayName publicLocation")
      .lean();

    if (existingOrders.length > 0) {
      // Return existing order results without recreating duplicates
      const totalAmount = existingOrders.reduce((sum, o) => sum + o.totalAmount, 0);
      const totalItems = existingOrders.reduce(
        (sum, o) => sum + o.items.reduce((s, i) => s + i.quantity, 0),
        0
      );
      return {
        checkoutGroupId: existingOrders[0].checkoutGroupId || "existing",
        orders: existingOrders.map((o) => ({
          id: o._id.toString(),
          orderNumber: o.orderNumber,
          sellerId: o.sellerId._id ? o.sellerId._id.toString() : String(o.sellerId),
          sellerName: (o.sellerId as unknown as ISeller)?.displayName || "Home Chef",
          subtotal: o.subtotal,
          deliveryFee: o.deliveryFee,
          totalAmount: o.totalAmount,
          itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
          items: o.items.map((i) => ({
            dishId: i.dishId.toString(),
            name: i.dishNameSnapshot,
            price: i.priceSnapshot,
            portionSize: i.portionSizeSnapshot,
            quantity: i.quantity,
            itemTotal: i.itemTotal,
          })),
          orderStatus: o.orderStatus,
          paymentMethod: o.paymentMethod,
          paymentStatus: o.paymentStatus,
          deliveryDetails: o.deliveryDetails,
          createdAt: o.createdAt,
        })),
        totalAmount,
        totalItems,
        orderCount: existingOrders.length,
        isGuest: !Boolean(params.authenticatedUser),
      };
    }
  }

  // 6. Fetch live Dish data from MongoDB (NEVER TRUST CLIENT PRICES)
  const dishIdList = Array.from(new Set(params.items.map((i) => i.dishId)));
  const dishes = await Dish.find({
    _id: { $in: dishIdList.map((id) => new Types.ObjectId(id)) },
  }).lean<IDish[]>();

  const dishMap = new Map<string, IDish>();
  for (const d of dishes) {
    dishMap.set(d._id.toString(), d);
  }

  // Ensure every requested dish exists in database
  for (const id of dishIdList) {
    if (!dishMap.has(id)) {
      throw new OrderValidationError(
        `Dish with ID "${id}" does not exist in catalog.`,
        400,
        "DISH_NOT_FOUND"
      );
    }
  }

  // Verify each dish is active and available
  for (const item of params.items) {
    const dish = dishMap.get(item.dishId)!;
    if (!dish.isActive) {
      throw new OrderValidationError(
        `Dish "${dish.name}" is no longer active on the menu.`,
        400,
        "DISH_DEACTIVATED"
      );
    }
    if (!dish.isAvailable) {
      throw new OrderValidationError(
        `Dish "${dish.name}" is sold out for today.`,
        400,
        "DISH_SOLD_OUT"
      );
    }
  }

  // 7. Fetch live Seller records and verify account status & availability
  const sellerIdList = Array.from(
    new Set(dishes.map((d) => d.sellerId.toString()))
  );
  const sellers = await Seller.find({
    _id: { $in: sellerIdList.map((id) => new Types.ObjectId(id)) },
  }).lean<ISeller[]>();

  const sellerMap = new Map<string, ISeller>();
  for (const s of sellers) {
    sellerMap.set(s._id.toString(), s);
  }

  for (const sId of sellerIdList) {
    if (!sellerMap.has(sId)) {
      throw new OrderValidationError(
        `Seller kitchen for selected dishes could not be found.`,
        400,
        "SELLER_NOT_FOUND"
      );
    }
  }

  // Verify Seller Users' accountStatus
  const userIds = sellers.map((s) => s.userId);
  const users = await User.find({
    _id: { $in: userIds },
  }).lean<IUser[]>();

  const userMap = new Map<string, IUser>();
  for (const u of users) {
    userMap.set(u._id.toString(), u);
  }

  for (const seller of sellers) {
    if (!seller.isAvailable) {
      throw new OrderValidationError(
        `Home kitchen "${seller.displayName}" is currently closed and not accepting orders.`,
        400,
        "SELLER_UNAVAILABLE"
      );
    }

    const sellerUser = userMap.get(seller.userId.toString());
    if (sellerUser?.accountStatus === "suspended") {
      throw new OrderValidationError(
        `Home kitchen "${seller.displayName}" is currently suspended.`,
        400,
        "SELLER_SUSPENDED"
      );
    }
  }

  // 8. Multi-Seller Grouping & Price Recalculation
  // Group cart items by sellerId
  const itemsBySeller = new Map<string, OrderItemInput[]>();
  for (const item of params.items) {
    const dish = dishMap.get(item.dishId)!;
    const sellerId = dish.sellerId.toString();
    if (!itemsBySeller.has(sellerId)) {
      itemsBySeller.set(sellerId, []);
    }
    itemsBySeller.get(sellerId)!.push(item);
  }

  // Common checkout group ID linking all orders from this checkout session
  const checkoutGroupId = `chk_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;

  // Prepare guest tracking token if not logged in
  let rawGuestToken: string | undefined;
  let guestTokenHash: string | null = null;

  if (!params.authenticatedUser) {
    const guestCreds = generateGuestToken();
    rawGuestToken = guestCreds.token;
    guestTokenHash = guestCreds.hash;
  }

  // Format delivery address snapshot
  const assembledAddress = `${deliveryAddress}${
    customer.landmark?.trim() ? `, Near ${customer.landmark.trim()}` : ""
  }, ${locality}, ${city} - ${pincode}`;

  const deliveryDetailsSnapshot: IDeliveryDetails = {
    customerName: fullName,
    customerPhone: phone,
    deliveryAddress: assembledAddress,
    locality,
    city,
    pincode,
    landmark: customer.landmark?.trim() || "",
  };

  const customerId = params.authenticatedUser
    ? new Types.ObjectId(params.authenticatedUser.id)
    : null;

  // Build order documents to insert
  const ordersToInsert: Partial<IOrder>[] = [];

  for (const [sellerId, sellerItems] of itemsBySeller.entries()) {
    const orderItems: IOrderItem[] = [];
    let subtotal = 0;

    for (const item of sellerItems) {
      const dish = dishMap.get(item.dishId)!;
      const quantity = Math.floor(Number(item.quantity));
      const price = dish.price; // AUTHORITATIVE DATABASE PRICE
      const itemTotal = price * quantity;

      subtotal += itemTotal;
      orderItems.push({
        dishId: dish._id,
        dishNameSnapshot: dish.name,
        priceSnapshot: price,
        portionSizeSnapshot: dish.portionSize,
        quantity,
        itemTotal,
      });
    }

    const deliveryFee = 0; // ₹0 for college demo
    const totalAmount = subtotal + deliveryFee;
    const orderNumber = generateOrderNumber();

    ordersToInsert.push({
      orderNumber,
      checkoutGroupId,
      customerId,
      sellerId: new Types.ObjectId(sellerId),
      items: orderItems,
      subtotal,
      deliveryFee,
      totalAmount,
      paymentMethod: params.paymentMethod,
      paymentStatus: "pending",
      orderStatus: "pending",
      deliveryDetails: deliveryDetailsSnapshot,
      customerNote: customer.customerNote?.trim() || "",
      guestTokenHash,
      idempotencyKey: params.idempotencyKey?.trim() || null,
    });
  }

  // 9. Save Orders to MongoDB
  const createdOrders = await Order.create(ordersToInsert);

  const formattedOrders: FormattedOrderResult[] = createdOrders.map((o) => {
    const seller = sellerMap.get(o.sellerId.toString());
    return {
      id: o._id.toString(),
      orderNumber: o.orderNumber,
      sellerId: o.sellerId.toString(),
      sellerName: seller?.displayName || "Home Chef",
      subtotal: o.subtotal,
      deliveryFee: o.deliveryFee,
      totalAmount: o.totalAmount,
      itemCount: o.items.reduce((sum, item) => sum + item.quantity, 0),
      items: o.items.map((i) => ({
        dishId: i.dishId.toString(),
        name: i.dishNameSnapshot,
        price: i.priceSnapshot,
        portionSize: i.portionSizeSnapshot,
        quantity: i.quantity,
        itemTotal: i.itemTotal,
      })),
      orderStatus: o.orderStatus,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      paymentReference: o.paymentReference || null,
      paidAt: o.paidAt || null,
      paymentFailureReason: o.paymentFailureReason || null,
      isDemoPayment: Boolean(o.isDemoPayment),
      deliveryDetails: o.deliveryDetails,
      createdAt: o.createdAt,
    };
  });

  const totalAmount = formattedOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalItems = params.items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    checkoutGroupId,
    orders: formattedOrders,
    totalAmount,
    totalItems,
    orderCount: formattedOrders.length,
    isGuest: !Boolean(params.authenticatedUser),
    guestToken: rawGuestToken,
  };
}

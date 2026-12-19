import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type PaymentMethod = "COD" | "ONLINE";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export interface IOrderItem {
  dishId: Types.ObjectId;
  dishNameSnapshot: string;
  priceSnapshot: number;
  portionSizeSnapshot: string;
  quantity: number;
  itemTotal: number;
}

export interface IDeliveryDetails {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  locality?: string;
  city?: string;
  pincode?: string;
  landmark?: string;
}

export interface IOrderStatusHistory {
  previousStatus: string;
  newStatus: string;
  timestamp: Date;
  actorRole: "customer" | "seller" | "admin" | "system";
  actorName?: string;
  reason?: string;
}

export interface IOrder extends Document {
  orderNumber: string;
  checkoutGroupId?: string | null;
  customerId?: Types.ObjectId | null;
  sellerId: Types.ObjectId;
  items: IOrderItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  deliveryDetails: IDeliveryDetails;
  customerNote?: string;
  guestTokenHash?: string | null;
  idempotencyKey?: string | null;
  paymentReference?: string | null;
  paidAt?: Date | null;
  paymentFailureReason?: string | null;
  isDemoPayment?: boolean;
  statusHistory?: IOrderStatusHistory[];
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    dishId: {
      type: Schema.Types.ObjectId,
      ref: "Dish",
      required: [true, "Dish ID is required in order item"],
    },
    dishNameSnapshot: {
      type: String,
      required: [true, "Dish name snapshot is required"],
      trim: true,
    },
    priceSnapshot: {
      type: Number,
      required: [true, "Price snapshot is required"],
      min: [0, "Item price snapshot cannot be negative"],
    },
    portionSizeSnapshot: {
      type: String,
      required: [true, "Portion size snapshot is required"],
      trim: true,
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [1, "Quantity must be at least 1"],
    },
    itemTotal: {
      type: Number,
      required: [true, "Item total is required"],
      min: [0, "Item total cannot be negative"],
    },
  },
  { _id: false }
);

const DeliveryDetailsSchema = new Schema<IDeliveryDetails>(
  {
    customerName: {
      type: String,
      required: [true, "Delivery recipient name is required"],
      trim: true,
    },
    customerPhone: {
      type: String,
      required: [true, "Delivery contact phone is required"],
      trim: true,
    },
    deliveryAddress: {
      type: String,
      required: [true, "Delivery address is required"],
      trim: true,
    },
    locality: {
      type: String,
      trim: true,
      default: "",
    },
    city: {
      type: String,
      trim: true,
      default: "",
    },
    pincode: {
      type: String,
      trim: true,
      default: "",
    },
    landmark: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const OrderStatusHistorySchema = new Schema<IOrderStatusHistory>(
  {
    previousStatus: {
      type: String,
      required: true,
      trim: true,
    },
    newStatus: {
      type: String,
      required: true,
      trim: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
    },
    actorRole: {
      type: String,
      enum: ["customer", "seller", "admin", "system"],
      required: true,
    },
    actorName: {
      type: String,
      trim: true,
      default: "",
    },
    reason: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderNumber: {
      type: String,
      required: [true, "Order number is required"],
      unique: true,
      trim: true,
      index: true,
    },
    checkoutGroupId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    guestTokenHash: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: false,
      default: null,
      index: true,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "Seller",
      required: [true, "Seller reference is required"],
      index: true,
    },
    items: {
      type: [OrderItemSchema],
      validate: {
        validator(val: IOrderItem[]) {
          return Array.isArray(val) && val.length > 0;
        },
        message: "Order must contain at least one item",
      },
      required: true,
    },
    subtotal: {
      type: Number,
      required: [true, "Order subtotal is required"],
      min: [0, "Subtotal cannot be negative"],
    },
    deliveryFee: {
      type: Number,
      default: 0,
      min: [0, "Delivery fee cannot be negative"],
    },
    totalAmount: {
      type: Number,
      required: [true, "Total order amount is required"],
      min: [0, "Total amount cannot be negative"],
    },
    paymentMethod: {
      type: String,
      enum: {
        values: ["COD", "ONLINE"],
        message: "Payment method must be COD or ONLINE",
      },
      default: "COD",
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: {
        values: ["pending", "paid", "failed", "refunded"],
        message: "Invalid payment status",
      },
      default: "pending",
      index: true,
    },
    orderStatus: {
      type: String,
      enum: {
        values: [
          "pending",
          "confirmed",
          "preparing",
          "ready",
          "out_for_delivery",
          "delivered",
          "cancelled",
        ],
        message: "Invalid order status",
      },
      default: "pending",
      index: true,
    },
    deliveryDetails: {
      type: DeliveryDetailsSchema,
      required: [true, "Delivery details are required for an order"],
    },
    customerNote: {
      type: String,
      trim: true,
      default: "",
      maxlength: [500, "Customer note cannot exceed 500 characters"],
    },
    paymentReference: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    paymentFailureReason: {
      type: String,
      trim: true,
      default: null,
    },
    isDemoPayment: {
      type: Boolean,
      default: true,
    },
    statusHistory: {
      type: [OrderStatusHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for common customer and seller queries
OrderSchema.index({ customerId: 1, createdAt: -1 });
OrderSchema.index({ sellerId: 1, orderStatus: 1, createdAt: -1 });

// Refresh model if schema was modified during HMR
if (mongoose.models.Order && !mongoose.models.Order.schema.paths.statusHistory) {
  delete mongoose.models.Order;
}

// Reuse existing model across Next.js HMR reloads
export const Order: Model<IOrder> =
  mongoose.models.Order || mongoose.model<IOrder>("Order", OrderSchema);

export default Order;


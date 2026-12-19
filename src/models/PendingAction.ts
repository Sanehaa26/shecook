import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type PendingActionStatus = "pending" | "confirmed" | "cancelled" | "expired" | "failed";

export const ALLOWLISTED_ACTIONS = [
  "ADD_DISH",
  "EDIT_DISH",
  "CHANGE_DISH_PRICE",
  "CHANGE_DISH_AVAILABILITY",
  "READ_SELLER_AVAILABILITY",
  "CHANGE_SELLER_AVAILABILITY",
  "READ_NEW_ORDERS",
  "READ_ORDER_DETAILS",
  "EXPLAIN_ORDER_STATUS",
  "SELLER_GUIDANCE",
  "UPDATE_ORDER_STATUS",
] as const;

export type AllowlistedActionType = (typeof ALLOWLISTED_ACTIONS)[number];

export interface IPendingAction extends Document {
  actionId: string;
  sellerId: Types.ObjectId;
  actionType: AllowlistedActionType;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
  status: PendingActionStatus;
  result?: Record<string, unknown>;
  errorMessage?: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PendingActionSchema = new Schema<IPendingAction>(
  {
    actionId: {
      type: String,
      required: [true, "Action ID is required"],
      unique: true,
      index: true,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "Seller",
      required: [true, "Pending action must be linked to a seller"],
      index: true,
    },
    actionType: {
      type: String,
      required: [true, "Action type is required"],
      enum: ALLOWLISTED_ACTIONS,
      index: true,
    },
    title: {
      type: String,
      required: [true, "Action title is required"],
      trim: true,
    },
    description: {
      type: String,
      required: [true, "Action description is required"],
      trim: true,
    },
    parameters: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "expired", "failed"],
      default: "pending",
      index: true,
    },
    result: {
      type: Schema.Types.Mixed,
    },
    errorMessage: {
      type: String,
    },
    expiresAt: {
      type: Date,
      required: [true, "Expiration timestamp is required"],
    },
  },
  {
    timestamps: true,
  }
);

// TTL index to automatically clean up old action records after 2 hours
PendingActionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 7200 });

export const PendingAction: Model<IPendingAction> =
  mongoose.models.PendingAction ||
  mongoose.model<IPendingAction>("PendingAction", PendingActionSchema);

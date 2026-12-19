import mongoose, { Schema, Document, Model } from "mongoose";

export type UserRole = "customer" | "seller" | "admin";
export type AccountStatus = "active" | "suspended";

export interface IUser extends Document {
  name: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [100, "Name cannot exceed 100 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email address",
      ],
      index: true,
    },
    phone: {
      type: String,
      trim: true,
      default: undefined,
    },
    passwordHash: {
      type: String,
      required: [true, "Password hash is required"],
      minlength: [10, "Password hash must be valid"],
    },
    role: {
      type: String,
      enum: {
        values: ["customer", "seller", "admin"],
        message: "Role must be either customer, seller, or admin",
      },
      default: "customer",
      required: true,
      index: true,
    },
    accountStatus: {
      type: String,
      enum: {
        values: ["active", "suspended"],
        message: "Account status must be either active or suspended",
      },
      default: "active",
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        // Never expose passwordHash in toJSON
        delete (ret as Record<string, unknown>).passwordHash;
        return ret;
      },
    },
  }
);

// Reuse existing model across Next.js HMR reloads
export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);

export default User;


import { connectDB } from "@/lib/mongodb";
import { User, IUser } from "@/models/User";
import { hashPassword } from "@/lib/auth/password";

export interface AdminSetupResult {
  created: boolean;
  message: string;
  adminEmail: string;
}

/**
 * Initializes the initial system administrator account from environment variables.
 * Safe to call repeatedly: will never create duplicate admin accounts.
 */
export async function seedInitialAdmin(): Promise<AdminSetupResult> {
  await connectDB();

  const adminEmail = (
    process.env.ADMIN_EMAIL || "admin@shecook.com"
  ).trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "Admin@SheCook2026";
  const adminName = (
    process.env.ADMIN_NAME || "SheCook System Admin"
  ).trim();

  // Check if an admin account already exists with this email or role
  const existingAdmin = await User.findOne({
    $or: [{ email: adminEmail }, { role: "admin" }],
  }).lean<IUser | null>();

  if (existingAdmin) {
    return {
      created: false,
      message: "An admin account already exists.",
      adminEmail: existingAdmin.email,
    };
  }

  // Create new admin account
  const passwordHash = await hashPassword(adminPassword);

  const newAdmin = new User({
    name: adminName,
    email: adminEmail,
    passwordHash,
    role: "admin",
    accountStatus: "active",
  });

  await newAdmin.save();

  return {
    created: true,
    message: "Initial admin account created successfully.",
    adminEmail,
  };
}


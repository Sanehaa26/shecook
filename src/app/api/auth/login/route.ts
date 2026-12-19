import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { User, IUser } from "@/models/User";
import { Seller, ISeller } from "@/models/Seller";
import { verifyPassword } from "@/lib/auth/password";
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  getSessionCookieOptions,
} from "@/lib/auth/session";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body. Expected JSON object.", 400);
    }

    const { email, password } = body;

    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      return apiError("Email and password are required.", 400, "VALIDATION_ERROR");
    }

    await connectDB();

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).lean<IUser | null>();

    // Generic error message to prevent account enumeration attacks
    if (!user) {
      return apiError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    const isMatch = await verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      return apiError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    // Check account status
    if (user.accountStatus === "suspended") {
      return apiError(
        "This account is suspended. Please contact support.",
        403,
        "ACCOUNT_SUSPENDED"
      );
    }

    // Load seller document if role is seller
    let sellerDoc = null;
    if (user.role === "seller") {
      sellerDoc = await Seller.findOne({ userId: user._id }).lean<ISeller | null>();
    }

    // Issue session token
    const token = await createSessionToken({
      userId: user._id.toString(),
      role: user.role,
      email: user.email,
      name: user.name,
    });

    const response = apiSuccess(
      {
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          accountStatus: user.accountStatus,
          createdAt: user.createdAt,
        },
        seller: sellerDoc
          ? {
              id: sellerDoc._id.toString(),
              displayName: sellerDoc.displayName,
              description: sellerDoc.description,
              cuisineTypes: sellerDoc.cuisineTypes || [],
              publicLocation: sellerDoc.publicLocation,
              isAvailable: Boolean(sellerDoc.isAvailable),
              averageRating: sellerDoc.averageRating || 0,
              totalReviews: sellerDoc.totalReviews || 0,
            }
          : undefined,
      },
      200
    );

    const cookieOptions = getSessionCookieOptions();
    response.cookies.set(AUTH_COOKIE_NAME, token, cookieOptions);

    return response;
  } catch (error: unknown) {
    console.error("POST /api/auth/login error:", error);
    return apiError("Login failed. Please try again.", 500, "SERVER_ERROR");
  }
}

import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { User, IUser, UserRole } from "@/models/User";
import { Seller } from "@/models/Seller";
import { hashPassword } from "@/lib/auth/password";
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

    const {
      name,
      email,
      password,
      phone,
      role = "customer",
      // Seller specific fields
      cuisineTypes,
      cuisine,
      publicLocation,
      displayName,
      description,
    } = body;

    // 1. Strictly prevent public registration with admin role
    if (role === "admin") {
      return apiError(
        "Public registration for administrator role is strictly forbidden.",
        403,
        "FORBIDDEN_ROLE"
      );
    }

    if (role !== "customer" && role !== "seller") {
      return apiError(
        "Invalid role. Public registration only allows 'customer' or 'seller'.",
        400,
        "INVALID_ROLE"
      );
    }

    // 2. Validate basic user inputs
    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return apiError(
        "Name is required and must be at least 2 characters.",
        400,
        "VALIDATION_ERROR"
      );
    }

    if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return apiError(
        "A valid email address is required.",
        400,
        "VALIDATION_ERROR"
      );
    }

    if (!password || typeof password !== "string" || password.length < 6) {
      return apiError(
        "Password is required and must be at least 6 characters long.",
        400,
        "VALIDATION_ERROR"
      );
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 3. Validate seller specific fields if role is 'seller'
    let finalCuisineTypes: string[] = [];
    let finalLocation = "";

    if (role === "seller") {
      if (Array.isArray(cuisineTypes) && cuisineTypes.length > 0) {
        finalCuisineTypes = cuisineTypes
          .filter((c) => typeof c === "string" && c.trim())
          .map((c) => c.trim());
      } else if (typeof cuisine === "string" && cuisine.trim()) {
        finalCuisineTypes = cuisine
          .split(",")
          .map((c: string) => c.trim())
          .filter(Boolean);
      }

      if (finalCuisineTypes.length === 0) {
        return apiError(
          "Seller registration requires at least one cuisine or specialty.",
          400,
          "VALIDATION_ERROR"
        );
      }

      if (
        !publicLocation ||
        typeof publicLocation !== "string" ||
        publicLocation.trim().length < 2
      ) {
        return apiError(
          "Seller registration requires a public locality or service area.",
          400,
          "VALIDATION_ERROR"
        );
      }
      finalLocation = publicLocation.trim();
    }

    await connectDB();

    // 4. Check for duplicate email
    const existingUser = await User.findOne({ email: normalizedEmail }).lean<IUser | null>();
    if (existingUser) {
      return apiError(
        "An account with this email address already exists.",
        409,
        "EMAIL_EXISTS"
      );
    }

    // 5. Hash password
    const passwordHash = await hashPassword(password);

    // 6. Create User document
    const user = new User({
      name: name.trim(),
      email: normalizedEmail,
      phone: phone && typeof phone === "string" ? phone.trim() : undefined,
      passwordHash,
      role: role as UserRole,
      accountStatus: "active",
    });

    await user.save();

    // 7. If seller, create Seller document linked by userId
    let sellerDoc = null;
    if (role === "seller") {
      sellerDoc = new Seller({
        userId: user._id,
        displayName:
          typeof displayName === "string" && displayName.trim()
            ? displayName.trim()
            : `${user.name}'s Kitchen`,
        description:
          typeof description === "string" && description.trim()
            ? description.trim()
            : `Delicious home-cooked dishes prepared with love by ${user.name}.`,
        cuisineTypes: finalCuisineTypes,
        publicLocation: finalLocation,
        isAvailable: true,
        averageRating: 0,
        totalReviews: 0,
      });

      await sellerDoc.save();
    }

    // 8. Generate session token and set HTTP-only cookie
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
              cuisineTypes: sellerDoc.cuisineTypes,
              publicLocation: sellerDoc.publicLocation,
              isAvailable: sellerDoc.isAvailable,
              averageRating: sellerDoc.averageRating,
              totalReviews: sellerDoc.totalReviews,
            }
          : undefined,
      },
      201
    );

    const cookieOptions = getSessionCookieOptions();
    response.cookies.set(AUTH_COOKIE_NAME, token, cookieOptions);

    return response;
  } catch (error: unknown) {
    console.error("POST /api/auth/register error:", error);
    return apiError("Registration failed. Please try again.", 500, "SERVER_ERROR");
  }
}

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import { User, IUser, UserRole } from "@/models/User";
import { Seller, ISeller } from "@/models/Seller";
import { AUTH_COOKIE_NAME, verifySessionToken, SessionPayload } from "./session";
import { apiError } from "@/lib/apiResponse";

export interface SanitizedUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  accountStatus: string;
  createdAt: Date;
}

export interface SanitizedSellerProfile {
  id: string;
  displayName: string;
  description: string;
  cuisineTypes: string[];
  publicLocation: string;
  profileImage: string;
  isAvailable: boolean;
  averageRating: number;
  totalReviews: number;
}

export interface AuthContext {
  user: SanitizedUser;
  seller?: SanitizedSellerProfile;
  session: SessionPayload;
}

type AuthResult =
  | { success: true; context: AuthContext }
  | { success: false; response: NextResponse };

/**
 * Extracts session token from either NextRequest or next/headers cookies.
 */
async function extractSessionToken(request?: NextRequest): Promise<string | null> {
  if (request) {
    if (request.cookies && typeof request.cookies.get === "function") {
      const cookie = request.cookies.get(AUTH_COOKIE_NAME);
      if (cookie?.value) return cookie.value;
    }

    const cookieHeader = request.headers?.get("cookie");
    if (cookieHeader) {
      const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE_NAME}=([^;]*)`));
      if (match) return decodeURIComponent(match[1]);
    }
  }

  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(AUTH_COOKIE_NAME);
    return cookie?.value || null;
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      (err as { digest: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
    ) {
      throw err;
    }
    return null;
  }
}

/**
 * Authenticates the current request from session cookie, queries DB to ensure
 * account is active and role is valid, and retrieves user and seller profile.
 */
export async function authenticate(
  request?: NextRequest,
  allowedRoles?: UserRole[]
): Promise<AuthResult> {
  const token = await extractSessionToken(request);

  if (!token) {
    return {
      success: false,
      response: apiError(
        "Authentication required. Please sign in.",
        401,
        "UNAUTHORIZED"
      ),
    };
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    return {
      success: false,
      response: apiError(
        "Session is invalid or has expired. Please sign in again.",
        401,
        "INVALID_SESSION"
      ),
    };
  }

  await connectDB();

  const user = await User.findById(payload.userId).lean<IUser | null>();
  if (!user) {
    return {
      success: false,
      response: apiError(
        "User account associated with this session no longer exists.",
        401,
        "USER_NOT_FOUND"
      ),
    };
  }

  if (user.accountStatus === "suspended") {
    return {
      success: false,
      response: apiError(
        "This account is suspended. Please contact support.",
        403,
        "ACCOUNT_SUSPENDED"
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      success: false,
      response: apiError(
        "You do not have permission to access this resource.",
        403,
        "FORBIDDEN"
      ),
    };
  }

  const sanitizedUser: SanitizedUser = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
  };

  let sanitizedSeller: SanitizedSellerProfile | undefined;

  if (user.role === "seller") {
    const seller = await Seller.findOne({ userId: user._id }).lean<ISeller | null>();
    if (seller) {
      sanitizedSeller = {
        id: seller._id.toString(),
        displayName: seller.displayName,
        description: seller.description,
        cuisineTypes: seller.cuisineTypes || [],
        publicLocation: seller.publicLocation,
        profileImage: seller.profileImage || "",
        isAvailable: Boolean(seller.isAvailable),
        averageRating: seller.averageRating || 0,
        totalReviews: seller.totalReviews || 0,
      };
    }
  }

  return {
    success: true,
    context: {
      user: sanitizedUser,
      seller: sanitizedSeller,
      session: payload,
    },
  };
}

/**
 * Optionally authenticates the current request.
 * Returns the AuthContext if a valid session exists, or null if unauthenticated.
 */
export async function optionalAuthenticate(
  request?: NextRequest
): Promise<AuthContext | null> {
  const token = await extractSessionToken(request);
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) return null;

  await connectDB();
  const user = await User.findById(payload.userId).lean<IUser | null>();
  if (!user) return null;

  const sanitizedUser: SanitizedUser = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
  };

  let sanitizedSeller: SanitizedSellerProfile | undefined;
  if (user.role === "seller") {
    const seller = await Seller.findOne({ userId: user._id }).lean<ISeller | null>();
    if (seller) {
      sanitizedSeller = {
        id: seller._id.toString(),
        displayName: seller.displayName,
        description: seller.description,
        cuisineTypes: seller.cuisineTypes || [],
        publicLocation: seller.publicLocation,
        profileImage: seller.profileImage || "",
        isAvailable: Boolean(seller.isAvailable),
        averageRating: seller.averageRating || 0,
        totalReviews: seller.totalReviews || 0,
      };
    }
  }

  return {
    user: sanitizedUser,
    seller: sanitizedSeller,
    session: payload,
  };
}

import { connectDB } from "@/lib/mongodb";
import { Seller } from "@/models/Seller";
// Ensure User model is registered for populate
import "@/models/User";

export interface GetSellersOptions {
  isAvailable?: boolean;
  search?: string;
  cuisine?: string;
}

export interface SanitizedSellerResponse {
  id: string;
  displayName: string;
  description: string;
  cuisineTypes: string[];
  publicLocation: string;
  profileImage: string;
  isAvailable: boolean;
  averageRating: number;
  totalReviews: number;
  user: {
    name: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

interface PopulatedSellerDoc {
  _id: { toString(): string };
  displayName: string;
  description: string;
  cuisineTypes?: string[];
  publicLocation: string;
  profileImage?: string;
  isAvailable?: boolean;
  averageRating?: number;
  totalReviews?: number;
  userId?: {
    name?: string;
    accountStatus?: string;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Sanitizes a Mongoose seller document for public display.
 * Never exposes email, phone, passwordHash, or internal user flags.
 */
function sanitizeSeller(seller: PopulatedSellerDoc): SanitizedSellerResponse {
  const user = seller.userId;

  return {
    id: seller._id.toString(),
    displayName: seller.displayName,
    description: seller.description,
    cuisineTypes: seller.cuisineTypes || [],
    publicLocation: seller.publicLocation,
    profileImage: seller.profileImage || "",
    isAvailable: Boolean(seller.isAvailable),
    averageRating: seller.averageRating || 0,
    totalReviews: seller.totalReviews || 0,
    user: {
      name: user?.name || seller.displayName,
    },
    createdAt: seller.createdAt,
    updatedAt: seller.updatedAt,
  };
}

/**
 * Fetches active seller profiles whose linked user accounts are active.
 */
export async function getActiveSellers(
  options: GetSellersOptions = {}
): Promise<SanitizedSellerResponse[]> {
  await connectDB();

  const query: Record<string, unknown> = {};

  if (options.isAvailable !== undefined) {
    query.isAvailable = options.isAvailable;
  }

  if (options.search) {
    query.$or = [
      { displayName: { $regex: options.search, $options: "i" } },
      { publicLocation: { $regex: options.search, $options: "i" } },
    ];
  }

  if (options.cuisine) {
    query.cuisineTypes = { $regex: options.cuisine, $options: "i" };
  }

  // Populate user but strictly filter by accountStatus: "active"
  const sellers = await Seller.find(query)
    .populate<{ userId: { name?: string; accountStatus?: string } | null }>({
      path: "userId",
      select: "name accountStatus",
      match: { accountStatus: "active" },
    })
    .sort({ isAvailable: -1, averageRating: -1 })
    .lean<PopulatedSellerDoc[]>();

  // Exclude sellers whose linked user account is not active (userId === null when match fails)
  const activeSellers = sellers.filter(
    (s): s is PopulatedSellerDoc => s.userId !== null && s.userId !== undefined
  );

  return activeSellers.map(sanitizeSeller);
}

/**
 * Fetches a single active seller profile by its ID.
 */
export async function getSellerById(
  id: string
): Promise<SanitizedSellerResponse | null> {
  await connectDB();

  const seller = await Seller.findById(id)
    .populate<{ userId: { name?: string; accountStatus?: string } | null }>({
      path: "userId",
      select: "name accountStatus",
    })
    .lean<PopulatedSellerDoc | null>();

  if (!seller) {
    return null;
  }

  const linkedUser = seller.userId;
  // If user account is suspended or missing, seller profile is not public
  if (!linkedUser || linkedUser.accountStatus !== "active") {
    return null;
  }

  return sanitizeSeller(seller);
}

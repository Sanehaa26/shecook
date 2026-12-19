import { connectDB } from "@/lib/mongodb";
import { Dish } from "@/models/Dish";
import { Seller } from "@/models/Seller";
// Ensure models are registered
import "@/models/User";
import { PaginationMeta } from "@/lib/apiResponse";

export interface GetDishesFilterOptions {
  search?: string;
  category?: string;
  sellerId?: string;
  isAvailable?: boolean;
  sellerAvailable?: boolean;
  sortBy?: "price" | "rating" | "name" | "createdAt";
  order?: "asc" | "desc";
  page?: number;
  limit?: number;
  skip?: number;
}

export interface SanitizedDishResponse {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  portionSize: string;
  category: string;
  imageUrl: string;
  isAvailable: boolean;
  isActive: boolean;
  isOrderable: boolean;
  averageRating: number;
  totalReviews: number;
  seller: {
    id: string;
    displayName: string;
    publicLocation: string;
    isAvailable: boolean;
    averageRating: number;
    totalReviews: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

interface DishSellerUserRef {
  accountStatus?: string;
}

interface DishSellerRef {
  _id?: { toString(): string };
  displayName?: string;
  publicLocation?: string;
  isAvailable?: boolean;
  averageRating?: number;
  totalReviews?: number;
  userId?: DishSellerUserRef | null;
}

interface PopulatedDishDoc {
  _id: { toString(): string };
  name: string;
  description: string;
  price: number;
  currency?: string;
  portionSize: string;
  category: string;
  imageUrl?: string;
  isAvailable?: boolean;
  isActive?: boolean;
  averageRating?: number;
  totalReviews?: number;
  sellerId?: DishSellerRef | { toString(): string } | null;
  createdAt: Date;
  updatedAt: Date;
}

interface EligibleSellerDoc {
  _id: unknown;
  userId?: { accountStatus?: string } | null;
}

/**
 * Sanitizes and enriches a dish document with seller metadata and calculated isOrderable status.
 */
function sanitizeDish(dish: PopulatedDishDoc): SanitizedDishResponse {
  const seller = (
    dish.sellerId && typeof dish.sellerId === "object" && "displayName" in dish.sellerId
      ? dish.sellerId
      : null
  ) as DishSellerRef | null;
  const user = seller?.userId;

  const isSellerActive = Boolean(
    seller && (!user || user.accountStatus === "active")
  );
  const isSellerAvailable = Boolean(seller?.isAvailable);
  const isDishAvailable = Boolean(dish.isAvailable);
  const isDishActive = Boolean(dish.isActive);

  // A dish is orderable only if:
  // 1. Seller account is active
  // 2. Seller isAvailable is true
  // 3. Dish isAvailable is true
  // 4. Dish isActive is true
  const isOrderable =
    isSellerActive && isSellerAvailable && isDishAvailable && isDishActive;

  return {
    id: dish._id.toString(),
    name: dish.name,
    description: dish.description,
    price: dish.price,
    currency: dish.currency || "INR",
    portionSize: dish.portionSize,
    category: dish.category,
    imageUrl: dish.imageUrl || "",
    isAvailable: isDishAvailable,
    isActive: isDishActive,
    isOrderable,
    averageRating: typeof dish.averageRating === "number" ? dish.averageRating : 0,
    totalReviews: typeof dish.totalReviews === "number" ? dish.totalReviews : 0,
    seller: {
      id: seller?._id?.toString() || dish.sellerId?.toString() || "",
      displayName: seller?.displayName || "Home Chef",
      publicLocation: seller?.publicLocation || "",
      isAvailable: isSellerAvailable,
      averageRating: seller?.averageRating || 0,
      totalReviews: seller?.totalReviews || 0,
    },
    createdAt: dish.createdAt,
    updatedAt: dish.updatedAt,
  };
}

/**
 * Retrieves public active dishes with filtering, searching, sorting, and pagination.
 */
export async function getPublicDishes(
  options: GetDishesFilterOptions = {}
): Promise<{ dishes: SanitizedDishResponse[]; pagination: PaginationMeta }> {
  await connectDB();

  const page = options.page || 1;
  const limit = options.limit || 12;
  const skip = options.skip !== undefined ? options.skip : (page - 1) * limit;

  // 1. First find all sellers with active user accounts
  const sellerQuery: Record<string, unknown> = {};

  if (options.sellerAvailable !== undefined) {
    sellerQuery.isAvailable = options.sellerAvailable;
  }

  if (options.sellerId) {
    sellerQuery._id = options.sellerId;
  }

  const eligibleSellers = await Seller.find(sellerQuery)
    .populate<{ userId: { accountStatus?: string } | null }>({
      path: "userId",
      select: "accountStatus",
      match: { accountStatus: "active" },
    })
    .lean<EligibleSellerDoc[]>();

  const activeSellers = eligibleSellers.filter(
    (s): s is EligibleSellerDoc => s.userId !== null && s.userId !== undefined
  );

  const eligibleSellerIds = activeSellers.map((s) => s._id);

  // If no sellers match criteria, return empty paginated result
  if (eligibleSellerIds.length === 0) {
    return {
      dishes: [],
      pagination: {
        total: 0,
        page,
        limit,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
    };
  }

  // 2. Build dish query
  const dishQuery: Record<string, unknown> = {
    isActive: true,
    sellerId: { $in: eligibleSellerIds },
  };

  if (options.isAvailable !== undefined) {
    dishQuery.isAvailable = options.isAvailable;
  }

  if (options.category) {
    dishQuery.category = {
      $regex: `^${options.category.trim()}$`,
      $options: "i",
    };
  }

  if (options.search) {
    dishQuery.name = {
      $regex: options.search,
      $options: "i",
    };
  }

  // 3. Count total matching dishes
  const total = await Dish.countDocuments(dishQuery);
  const totalPages = Math.ceil(total / limit);

  // 4. Query dishes with appropriate sort strategy
  const sortOrderNum: 1 | -1 = options.order === "asc" ? 1 : -1;
  let rawDishes: PopulatedDishDoc[];

  if (options.sortBy === "rating") {
    // Rating is stored on the seller document; perform aggregation to sort globally before skip/limit
    rawDishes = await Dish.aggregate<PopulatedDishDoc>([
      { $match: dishQuery },
      {
        $lookup: {
          from: "sellers",
          localField: "sellerId",
          foreignField: "_id",
          as: "sellerId",
        },
      },
      { $unwind: "$sellerId" },
      {
        $lookup: {
          from: "users",
          localField: "sellerId.userId",
          foreignField: "_id",
          as: "sellerId.userId",
        },
      },
      {
        $unwind: {
          path: "$sellerId.userId",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $sort: {
          averageRating: sortOrderNum,
          totalReviews: sortOrderNum,
          "sellerId.averageRating": sortOrderNum,
          createdAt: -1,
        },
      },
      { $skip: skip },
      { $limit: limit },
    ]);
  } else {
    let sortOption: Record<string, 1 | -1> = { createdAt: -1 };
    if (options.sortBy === "price") {
      sortOption = { price: sortOrderNum, createdAt: -1 };
    } else if (options.sortBy === "name") {
      sortOption = { name: sortOrderNum, createdAt: -1 };
    } else if (options.sortBy === "createdAt") {
      sortOption = { createdAt: sortOrderNum };
    }

    rawDishes = await Dish.find(dishQuery)
      .sort(sortOption)
      .skip(skip)
      .limit(limit)
      .populate<{
        sellerId: DishSellerRef;
      }>({
        path: "sellerId",
        select:
          "displayName publicLocation isAvailable averageRating totalReviews userId",
        populate: {
          path: "userId",
          select: "accountStatus",
        },
      })
      .lean<PopulatedDishDoc[]>();
  }

  const sanitizedDishes = rawDishes.map(sanitizeDish);

  return {
    dishes: sanitizedDishes,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

/**
 * Retrieves a single active dish by its ID.
 */
export async function getPublicDishById(
  id: string
): Promise<SanitizedDishResponse | null> {
  await connectDB();

  const dish = await Dish.findById(id)
    .populate<{
      sellerId: DishSellerRef;
    }>({
      path: "sellerId",
      select:
        "displayName publicLocation isAvailable averageRating totalReviews userId",
      populate: {
        path: "userId",
        select: "accountStatus",
      },
    })
    .lean<PopulatedDishDoc | null>();

  if (!dish || !dish.isActive) {
    return null;
  }

  const seller = (
    dish.sellerId && typeof dish.sellerId === "object" && "displayName" in dish.sellerId
      ? dish.sellerId
      : null
  ) as DishSellerRef | null;
  const user = seller?.userId;

  // If the linked seller or user is suspended/missing, dish is not public
  if (!seller || !user || user.accountStatus !== "active") {
    return null;
  }

  return sanitizeDish(dish);
}

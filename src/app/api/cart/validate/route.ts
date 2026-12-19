import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Dish } from "@/models/Dish";
import { Seller } from "@/models/Seller";
import { User } from "@/models/User";
import { isValidObjectId } from "@/lib/validation";
import { apiSuccess, apiError } from "@/lib/apiResponse";

interface CartValidateInputItem {
  dishId: string;
  quantity: number;
  cachedPrice?: number;
}

interface ValidatedCartItem {
  dishId: string;
  quantity: number;
  dish: {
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
  } | null;
  seller: {
    id: string;
    displayName: string;
    publicLocation: string;
    isAvailable: boolean;
    accountStatus: string;
  } | null;
  itemSubtotal: number;
  isOrderable: boolean;
  status: "available" | "seller_closed" | "seller_suspended" | "dish_sold_out" | "dish_deactivated" | "not_found";
  statusMessage?: string;
  priceChanged: boolean;
  cachedPrice?: number;
  currentPrice?: number;
}

interface SellerCartGroup {
  sellerId: string;
  sellerName: string;
  sellerLocation: string;
  sellerIsAvailable: boolean;
  sellerAccountStatus: string;
  items: ValidatedCartItem[];
  sellerSubtotal: number;
  allAvailable: boolean;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);

    if (!body || !Array.isArray(body.items)) {
      return apiError("Invalid request body. Expected an 'items' array.", 400);
    }

    const inputItems: CartValidateInputItem[] = body.items;

    // Empty cart validation
    if (inputItems.length === 0) {
      return apiSuccess({
        items: [],
        sellerGroups: [],
        totalItemCount: 0,
        subtotal: 0,
        allAvailable: true,
        hasPriceChanges: false,
      });
    }

    await connectDB();

    const validatedItems: ValidatedCartItem[] = [];
    let hasPriceChanges = false;
    let allAvailable = true;

    for (const item of inputItems) {
      const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));

      if (!item.dishId || !isValidObjectId(item.dishId)) {
        validatedItems.push({
          dishId: item.dishId || "invalid",
          quantity,
          dish: null,
          seller: null,
          itemSubtotal: 0,
          isOrderable: false,
          status: "not_found",
          statusMessage: "Invalid dish identifier",
          priceChanged: false,
        });
        allAvailable = false;
        continue;
      }

      const dishDoc = await Dish.findById(item.dishId).lean();
      if (!dishDoc) {
        validatedItems.push({
          dishId: item.dishId,
          quantity,
          dish: null,
          seller: null,
          itemSubtotal: 0,
          isOrderable: false,
          status: "not_found",
          statusMessage: "Dish no longer exists in catalog",
          priceChanged: false,
        });
        allAvailable = false;
        continue;
      }

      // Find seller and associated user
      const sellerDoc = await Seller.findById(dishDoc.sellerId).lean();
      const userDoc = sellerDoc ? await User.findById(sellerDoc.userId).lean() : null;

      const sellerAccountStatus = userDoc?.accountStatus || "active";
      const sellerIsAvailable = Boolean(sellerDoc?.isAvailable);
      const isSellerActive = sellerAccountStatus === "active";
      const isDishActive = Boolean(dishDoc.isActive);
      const isDishAvailable = Boolean(dishDoc.isAvailable);

      // Determine orderability status
      const isOrderable = isSellerActive && sellerIsAvailable && isDishActive && isDishAvailable;

      let status: ValidatedCartItem["status"] = "available";
      let statusMessage = "In stock and ready to order";

      if (!isDishActive) {
        status = "dish_deactivated";
        statusMessage = "This dish has been retired from the menu";
      } else if (!isDishAvailable) {
        status = "dish_sold_out";
        statusMessage = "This dish is sold out for today";
      } else if (!isSellerActive) {
        status = "seller_suspended";
        statusMessage = "This home kitchen account is currently suspended";
      } else if (!sellerIsAvailable) {
        status = "seller_closed";
        statusMessage = "This home kitchen is currently closed / resting";
      }

      if (!isOrderable) {
        allAvailable = false;
      }

      // Check for price changes against cached client price
      let priceChanged = false;
      if (
        item.cachedPrice !== undefined &&
        item.cachedPrice !== null &&
        typeof item.cachedPrice === "number" &&
        item.cachedPrice !== dishDoc.price
      ) {
        priceChanged = true;
        hasPriceChanges = true;
      }

      const currentPrice = dishDoc.price;
      const itemSubtotal = currentPrice * quantity;

      validatedItems.push({
        dishId: dishDoc._id.toString(),
        quantity,
        dish: {
          id: dishDoc._id.toString(),
          name: dishDoc.name,
          description: dishDoc.description || "",
          price: dishDoc.price,
          currency: dishDoc.currency || "INR",
          portionSize: dishDoc.portionSize,
          category: dishDoc.category,
          imageUrl: dishDoc.imageUrl || "https://images.unsplash.com/photo-1546833999-b9f581a1996d",
          isAvailable: isDishAvailable,
          isActive: isDishActive,
          isOrderable,
        },
        seller: sellerDoc
          ? {
              id: sellerDoc._id.toString(),
              displayName: sellerDoc.displayName || "Home Chef",
              publicLocation: sellerDoc.publicLocation || "Local Kitchen",
              isAvailable: sellerIsAvailable,
              accountStatus: sellerAccountStatus,
            }
          : null,
        itemSubtotal,
        isOrderable,
        status,
        statusMessage,
        priceChanged,
        cachedPrice: item.cachedPrice,
        currentPrice,
      });
    }

    // Group items by seller
    const sellerGroupMap = new Map<string, SellerCartGroup>();

    for (const item of validatedItems) {
      const sellerId = item.seller?.id || "unknown";
      const sellerName = item.seller?.displayName || "Unknown Kitchen";
      const sellerLocation = item.seller?.publicLocation || "Local Kitchen";
      const sellerIsAvailable = item.seller?.isAvailable ?? false;
      const sellerAccountStatus = item.seller?.accountStatus || "active";

      if (!sellerGroupMap.has(sellerId)) {
        sellerGroupMap.set(sellerId, {
          sellerId,
          sellerName,
          sellerLocation,
          sellerIsAvailable,
          sellerAccountStatus,
          items: [],
          sellerSubtotal: 0,
          allAvailable: true,
        });
      }

      const group = sellerGroupMap.get(sellerId)!;
      group.items.push(item);
      group.sellerSubtotal += item.itemSubtotal;
      if (!item.isOrderable) {
        group.allAvailable = false;
      }
    }

    const sellerGroups = Array.from(sellerGroupMap.values());

    const totalItemCount = validatedItems.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = validatedItems.reduce((sum, item) => sum + item.itemSubtotal, 0);

    return apiSuccess({
      items: validatedItems,
      sellerGroups,
      totalItemCount,
      subtotal,
      allAvailable,
      hasPriceChanges,
    });
  } catch (error: unknown) {
    console.error("POST /api/cart/validate error:", error);
    return apiError("Failed to validate cart contents against database", 500);
  }
}


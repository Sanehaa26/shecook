import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { Dish, IDish } from "@/models/Dish";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found.", 404);
    }

    // Retrieve all dishes belonging to this seller
    const dishes = await Dish.find({ sellerId: auth.context.seller.id })
      .sort({ createdAt: -1 })
      .lean<IDish[]>();

    const sanitizedDishes = dishes.map((d) => ({
      id: d._id.toString(),
      name: d.name,
      description: d.description,
      price: d.price,
      currency: d.currency,
      portionSize: d.portionSize,
      category: d.category,
      imageUrl: d.imageUrl,
      isAvailable: d.isAvailable,
      isActive: d.isActive,
      averageRating: d.averageRating || 0,
      totalReviews: d.totalReviews || 0,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));

    return apiSuccess(sanitizedDishes, 200, { count: sanitizedDishes.length });
  } catch (error: unknown) {
    console.error("GET /api/seller/dishes error:", error);
    return apiError("Failed to fetch seller dishes", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found.", 404);
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body. Expected JSON object.", 400);
    }

    const {
      name,
      description = "",
      price,
      portionSize,
      category,
      imageUrl = "",
      isAvailable = true,
    } = body;

    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return apiError("Dish name is required and must be at least 2 characters.", 400);
    }

    if (typeof price !== "number" || isNaN(price) || price < 0) {
      return apiError("Valid non-negative price is required.", 400);
    }

    if (!portionSize || typeof portionSize !== "string" || !portionSize.trim()) {
      return apiError("Portion size description is required.", 400);
    }

    if (!category || typeof category !== "string" || !category.trim()) {
      return apiError("Dish category is required.", 400);
    }

    const newDish = new Dish({
      sellerId: auth.context.seller.id, // Strictly bound to authenticated seller!
      name: name.trim(),
      description: typeof description === "string" ? description.trim() : "",
      price,
      currency: "INR",
      portionSize: portionSize.trim(),
      category: category.trim(),
      imageUrl: typeof imageUrl === "string" ? imageUrl.trim() : "",
      isAvailable: Boolean(isAvailable),
      isActive: true,
    });

    await newDish.save();

    return apiSuccess(
      {
        id: newDish._id.toString(),
        sellerId: newDish.sellerId.toString(),
        name: newDish.name,
        description: newDish.description,
        price: newDish.price,
        currency: newDish.currency,
        portionSize: newDish.portionSize,
        category: newDish.category,
        imageUrl: newDish.imageUrl,
        isAvailable: newDish.isAvailable,
        isActive: newDish.isActive,
        createdAt: newDish.createdAt,
      },
      201
    );
  } catch (error: unknown) {
    console.error("POST /api/seller/dishes error:", error);
    return apiError("Failed to create dish", 500);
  }
}


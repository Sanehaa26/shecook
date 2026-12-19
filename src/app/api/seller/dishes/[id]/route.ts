import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { Dish } from "@/models/Dish";
import { isValidObjectId } from "@/lib/validation";
import { apiSuccess, apiError } from "@/lib/apiResponse";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found.", 404);
    }

    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return apiError("Invalid dish ID format.", 400, "INVALID_ID");
    }

    const dish = await Dish.findById(id);
    if (!dish) {
      return apiError("Dish not found.", 404, "NOT_FOUND");
    }

    // STRICT OWNERSHIP CHECK: A seller must never be able to modify another seller's dishes
    if (dish.sellerId.toString() !== auth.context.seller.id) {
      return apiError(
        "You do not have permission to modify another seller's dish.",
        403,
        "FORBIDDEN"
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid update data.", 400);
    }

    // Validate and apply updates
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || body.name.trim().length < 2) {
        return apiError("Dish name must be at least 2 characters.", 400);
      }
      dish.name = body.name.trim();
    }

    if (body.description !== undefined) {
      dish.description = typeof body.description === "string" ? body.description.trim() : "";
    }

    if (body.price !== undefined) {
      if (typeof body.price !== "number" || isNaN(body.price) || body.price < 0) {
        return apiError("Price must be a valid non-negative number.", 400);
      }
      dish.price = body.price;
    }

    if (body.portionSize !== undefined) {
      if (typeof body.portionSize !== "string" || !body.portionSize.trim()) {
        return apiError("Portion size description cannot be empty.", 400);
      }
      dish.portionSize = body.portionSize.trim();
    }

    if (body.category !== undefined) {
      if (typeof body.category !== "string" || !body.category.trim()) {
        return apiError("Dish category cannot be empty.", 400);
      }
      dish.category = body.category.trim();
    }

    if (body.imageUrl !== undefined) {
      dish.imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
    }

    if (body.isAvailable !== undefined) {
      if (typeof body.isAvailable !== "boolean") {
        return apiError("isAvailable must be a boolean value.", 400);
      }
      dish.isAvailable = body.isAvailable;
    }

    await dish.save();

    return apiSuccess({
      id: dish._id.toString(),
      sellerId: dish.sellerId.toString(),
      name: dish.name,
      description: dish.description,
      price: dish.price,
      currency: dish.currency,
      portionSize: dish.portionSize,
      category: dish.category,
      imageUrl: dish.imageUrl,
      isAvailable: dish.isAvailable,
      isActive: dish.isActive,
      updatedAt: dish.updatedAt,
    });
  } catch (error: unknown) {
    console.error("PATCH /api/seller/dishes/[id] error:", error);
    return apiError("Failed to update dish", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found.", 404);
    }

    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return apiError("Invalid dish ID format.", 400, "INVALID_ID");
    }

    const dish = await Dish.findById(id);
    if (!dish) {
      return apiError("Dish not found.", 404, "NOT_FOUND");
    }

    // STRICT OWNERSHIP CHECK: A seller must never be able to modify another seller's dishes
    if (dish.sellerId.toString() !== auth.context.seller.id) {
      return apiError(
        "You do not have permission to delete another seller's dish.",
        403,
        "FORBIDDEN"
      );
    }

    // Deactivate dish
    dish.isActive = false;
    await dish.save();

    return apiSuccess({
      id: dish._id.toString(),
      message: "Dish deactivated successfully.",
      isActive: false,
    });
  } catch (error: unknown) {
    console.error("DELETE /api/seller/dishes/[id] error:", error);
    return apiError("Failed to deactivate dish", 500);
  }
}

// Support both PUT and PATCH for dish modification
export const PUT = PATCH;

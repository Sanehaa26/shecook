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
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return apiError("Invalid dish ID format.", 400, "INVALID_ID");
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const updateFields: Record<string, unknown> = {};
    if (typeof body.isActive === "boolean") {
      updateFields.isActive = body.isActive;
    }
    if (typeof body.isAvailable === "boolean") {
      updateFields.isAvailable = body.isAvailable;
    }

    const updatedDish = await Dish.findByIdAndUpdate(
      id,
      updateFields,
      { new: true, runValidators: true }
    );

    if (!updatedDish) {
      return apiError("Dish not found.", 404, "NOT_FOUND");
    }

    return apiSuccess(updatedDish);
  } catch (error: unknown) {
    console.error("PATCH /api/admin/dishes/[id] error:", error);
    return apiError("Failed to update dish status", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return apiError("Invalid dish ID format.", 400, "INVALID_ID");
    }

    const updatedDish = await Dish.findByIdAndUpdate(
      id,
      { isActive: false },
      { new: true }
    );

    if (!updatedDish) {
      return apiError("Dish not found.", 404, "NOT_FOUND");
    }

    return apiSuccess({
      id: updatedDish._id.toString(),
      message: "Dish successfully deactivated by administrator.",
      isActive: false,
    });
  } catch (error: unknown) {
    console.error("DELETE /api/admin/dishes/[id] error:", error);
    return apiError("Failed to deactivate dish", 500);
  }
}


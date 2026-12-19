import { NextRequest } from "next/server";
import { getPublicDishById } from "@/services/dishService";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import { isValidObjectId } from "@/lib/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: NextRequest,
  context: RouteContext
) {
  try {
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(
        "Invalid dish ID format. Expected a 24-character hexadecimal ObjectId.",
        400,
        "INVALID_ID"
      );
    }

    const dish = await getPublicDishById(id);

    if (!dish) {
      return apiError(
        `Dish with ID '${id}' was not found or is unavailable.`,
        404,
        "NOT_FOUND"
      );
    }

    return apiSuccess(dish, 200);
  } catch (error: unknown) {
    console.error("GET /api/dishes/[id] error:", error);
    return apiError(
      "Failed to retrieve dish",
      500,
      "DATABASE_ERROR"
    );
  }
}


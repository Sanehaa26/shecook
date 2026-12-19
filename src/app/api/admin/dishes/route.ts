import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { Dish } from "@/models/Dish";
import "@/models/Seller";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const dishes = await Dish.find()
      .populate({
        path: "sellerId",
        select: "displayName publicLocation isAvailable",
      })
      .sort({ createdAt: -1 })
      .lean();

    return apiSuccess(dishes, 200, { count: dishes.length });
  } catch (error: unknown) {
    console.error("GET /api/admin/dishes error:", error);
    return apiError("Failed to fetch all dishes", 500);
  }
}


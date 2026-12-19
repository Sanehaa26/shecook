import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { Seller } from "@/models/Seller";
import "@/models/User";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const sellers = await Seller.find()
      .populate({
        path: "userId",
        select: "name email phone role accountStatus createdAt",
      })
      .sort({ createdAt: -1 })
      .lean();

    return apiSuccess(sellers, 200, { count: sellers.length });
  } catch (error: unknown) {
    console.error("GET /api/admin/sellers error:", error);
    return apiError("Failed to fetch sellers list", 500);
  }
}


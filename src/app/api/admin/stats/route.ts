import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { User } from "@/models/User";
import { Seller } from "@/models/Seller";
import { Dish } from "@/models/Dish";
import { Order } from "@/models/Order";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const [
      totalUsers,
      totalCustomers,
      totalSellers,
      activeSellers,
      totalDishes,
      activeDishes,
      totalOrders,
      avgRatingResult,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: "customer" }),
      Seller.countDocuments(),
      Seller.countDocuments({ isAvailable: true }),
      Dish.countDocuments(),
      Dish.countDocuments({ isActive: true, isAvailable: true }),
      Order.countDocuments(),
      Seller.aggregate([
        { $match: { averageRating: { $gt: 0 } } },
        { $group: { _id: null, avg: { $avg: "$averageRating" } } },
      ]),
    ]);

    const averagePublishedRating =
      avgRatingResult.length > 0 && avgRatingResult[0].avg
        ? Number(avgRatingResult[0].avg.toFixed(1))
        : 0;

    return apiSuccess({
      users: {
        total: totalUsers,
        customers: totalCustomers,
        sellers: totalSellers,
      },
      sellers: {
        total: totalSellers,
        available: activeSellers,
      },
      dishes: {
        total: totalDishes,
        activeAndAvailable: activeDishes,
      },
      orders: {
        total: totalOrders,
      },
      averageRating: averagePublishedRating,
    });
  } catch (error: unknown) {
    console.error("GET /api/admin/stats error:", error);
    return apiError("Failed to fetch admin statistics", 500);
  }
}

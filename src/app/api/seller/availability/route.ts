import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { Seller } from "@/models/Seller";
import { connectDB } from "@/lib/mongodb";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError(
        "Seller profile not found for this user account.",
        404,
        "SELLER_NOT_FOUND"
      );
    }

    await connectDB();
    const seller = await Seller.findById(auth.context.seller.id).lean();
    if (!seller) {
      return apiError("Seller profile not found.", 404, "SELLER_NOT_FOUND");
    }

    return apiSuccess({
      id: seller._id.toString(),
      displayName: seller.displayName,
      isAvailable: Boolean(seller.isAvailable),
    });
  } catch (error: unknown) {
    console.error("GET /api/seller/availability error:", error);
    return apiError("Failed to fetch availability", 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError(
        "Seller profile not found for this user account.",
        404,
        "SELLER_NOT_FOUND"
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || typeof body.isAvailable !== "boolean") {
      return apiError(
        "Invalid request body. 'isAvailable' boolean field is required.",
        400,
        "VALIDATION_ERROR"
      );
    }

    // Update ONLY the authenticated seller's own document
    const updatedSeller = await Seller.findByIdAndUpdate(
      auth.context.seller.id,
      { isAvailable: body.isAvailable },
      { new: true, runValidators: true }
    );

    if (!updatedSeller) {
      return apiError("Seller profile not found.", 404);
    }

    return apiSuccess({
      id: updatedSeller._id.toString(),
      displayName: updatedSeller.displayName,
      isAvailable: updatedSeller.isAvailable,
      updatedAt: updatedSeller.updatedAt,
    });
  } catch (error: unknown) {
    console.error("PATCH /api/seller/availability error:", error);
    return apiError("Failed to update availability", 500);
  }
}


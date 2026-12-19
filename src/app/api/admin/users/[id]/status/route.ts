import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { User } from "@/models/User";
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
      return apiError("Invalid user ID format.", 400, "INVALID_ID");
    }

    // Prevent admin from suspending their own account
    if (auth.context.user.id === id) {
      return apiError(
        "Administrators cannot suspend their own account.",
        400,
        "OPERATION_NOT_ALLOWED"
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { accountStatus } = body;
    if (accountStatus !== "active" && accountStatus !== "suspended") {
      return apiError(
        "accountStatus must be either 'active' or 'suspended'.",
        400,
        "INVALID_STATUS"
      );
    }

    const updatedUser = await User.findByIdAndUpdate(
      id,
      { accountStatus },
      { new: true, runValidators: true }
    ).select("-passwordHash");

    if (!updatedUser) {
      return apiError("User not found.", 404, "NOT_FOUND");
    }

    return apiSuccess({
      id: updatedUser._id.toString(),
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role,
      accountStatus: updatedUser.accountStatus,
      updatedAt: updatedUser.updatedAt,
    });
  } catch (error: unknown) {
    console.error("PATCH /api/admin/users/[id]/status error:", error);
    return apiError("Failed to update user account status", 500);
  }
}


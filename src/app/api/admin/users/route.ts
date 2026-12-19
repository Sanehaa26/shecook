import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { User, IUser } from "@/models/User";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["admin"]);
    if (!auth.success) {
      return auth.response;
    }

    const { searchParams } = request.nextUrl;
    const role = searchParams.get("role");
    const status = searchParams.get("status");

    const query: Record<string, unknown> = {};
    if (role && ["customer", "seller", "admin"].includes(role)) {
      query.role = role;
    }
    if (status && ["active", "suspended"].includes(status)) {
      query.accountStatus = status;
    }

    const users = await User.find(query)
      .select("-passwordHash")
      .sort({ createdAt: -1 })
      .lean<IUser[]>();

    const sanitizedUsers = users.map((u) => ({
      id: u._id.toString(),
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      accountStatus: u.accountStatus,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

    return apiSuccess(sanitizedUsers, 200, { count: sanitizedUsers.length });
  } catch (error: unknown) {
    console.error("GET /api/admin/users error:", error);
    return apiError("Failed to fetch users", 500);
  }
}


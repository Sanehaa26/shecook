import { seedInitialAdmin } from "@/services/adminSetup";
import { apiSuccess, apiError } from "@/lib/apiResponse";

export async function POST() {
  try {
    const result = await seedInitialAdmin();
    return apiSuccess(result, result.created ? 201 : 200);
  } catch (error: unknown) {
    console.error("POST /api/admin/init error:", error);
    return apiError("Failed to initialize administrator account", 500);
  }
}

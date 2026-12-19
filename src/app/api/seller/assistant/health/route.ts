import { NextRequest } from "next/server";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import { checkGroqHealth } from "@/services/groqService";
import { authenticate } from "@/lib/auth/guard";

/**
 * GET /api/seller/assistant/health
 *
 * Safe health and configuration verification endpoint for the AI Assistant.
 * By default, performs an instant cost-free environment check without making paid API requests.
 * If ?ping=true is provided by an authenticated seller or admin, performs a minimal 1-token
 * round-trip ping to verify live connectivity and latency.
 *
 * NEVER exposes the API key or raw credentials in responses.
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl
      ? request.nextUrl.searchParams
      : new URL(request.url).searchParams;
    const shouldPing = searchParams.get("ping") === "true";

    if (shouldPing) {
      // Require authenticated seller or admin for live API ping
      const auth = await authenticate(request, ["seller", "admin"]);
      if (!auth.success) {
        return auth.response;
      }
    }

    const health = await checkGroqHealth({ pingApi: shouldPing });

    if (!health.configured) {
      return apiError(
        "Groq AI service is not configured on this server.",
        503,
        "AI_NOT_CONFIGURED",
        {
          status: health.status,
          configured: false,
          chatModel: health.chatModel,
          sttModel: health.sttModel,
        }
      );
    }

    return apiSuccess({
      status: health.status,
      configured: health.configured,
      chatModel: health.chatModel,
      sttModel: health.sttModel,
      latencyMs: health.latencyMs,
      message: health.message,
    });
  } catch (error: unknown) {
    console.error("GET /api/seller/assistant/health error:", error);
    return apiError("Failed to check AI service health", 500);
  }
}

import { NextResponse } from "next/server";
import { connectDB, getDbConnectionState } from "@/lib/mongodb";
import { checkGroqHealth } from "@/services/groqService";

export async function GET() {
  try {
    await connectDB();
    const dbState = getDbConnectionState();
    const aiHealth = await checkGroqHealth({ pingApi: false });

    return NextResponse.json(
      {
        status: "ok",
        application: "SheCook",
        database: {
          status: dbState.status,
          connected: dbState.readyState === 1,
          name: dbState.dbName || "shecook",
        },
        ai: {
          status: aiHealth.status,
          configured: aiHealth.configured,
          chatModel: aiHealth.chatModel,
          sttModel: aiHealth.sttModel,
        },
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const rawMessage =
      error instanceof Error ? error.message : "Failed to connect to database";

    // Provide a helpful, sanitized error message without exposing connection strings or credentials
    const sanitizedDetails = rawMessage.includes("ECONNREFUSED")
      ? "Connection refused on local MongoDB port 27017. Please verify that the MongoDB service is started."
      : rawMessage.includes("timed out")
      ? "Connection timed out while reaching local MongoDB instance."
      : rawMessage;

    return NextResponse.json(
      {
        status: "error",
        application: "SheCook",
        database: {
          status: "disconnected",
          connected: false,
          name: null,
          error: "Unable to establish connection to local MongoDB instance.",
          details: sanitizedDetails,
        },
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}

import mongoose from "mongoose";

/**
 * Global cache interface for Mongoose connection in Next.js development.
 * Prevents multiple connections during Hot Module Replacement (HMR).
 */
interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var _mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global._mongooseCache ?? {
  conn: null,
  promise: null,
};

global._mongooseCache = cached;

/**
 * Connects to MongoDB using Mongoose with connection pooling and caching.
 * Reuses existing connection when active to avoid connection leaks.
 */
export async function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      "MONGODB_URI environment variable is not defined. Please configure it in .env.local"
    );
  }

  // If already connected, reuse the active connection
  if (cached.conn && cached.conn.connection.readyState === 1) {
    return cached.conn;
  }

  // If a connection attempt is in flight, await it
  if (!cached.promise) {
    const opts: mongoose.ConnectOptions = {
      bufferCommands: false,
      serverSelectionTimeoutMS: 5000, // Timeout after 5s if MongoDB instance is unreachable
    };

    cached.promise = mongoose
      .connect(uri, opts)
      .then((instance) => {
        return instance;
      })
      .catch((error) => {
        cached.promise = null;
        throw error;
      });
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
}

/**
 * Safe connection state inspector.
 * Never exposes connection URI or server credentials.
 */
export function getDbConnectionState(): {
  readyState: number;
  status: "disconnected" | "connected" | "connecting" | "disconnecting" | "unknown";
  dbName: string | null;
} {
  const readyState = mongoose.connection.readyState;
  const statusMap: Record<number, "disconnected" | "connected" | "connecting" | "disconnecting"> = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };

  const status = statusMap[readyState] ?? "unknown";
  const dbName = mongoose.connection.name || (mongoose.connection.db?.databaseName ?? null);

  return {
    readyState,
    status,
    dbName,
  };
}

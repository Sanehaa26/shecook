import mongoose from "mongoose";
import fs from "fs";
import path from "path";

// Simple .env.local reader for standalone script execution
function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx !== -1) {
        const key = trimmed.slice(0, idx).trim();
        const value = trimmed.slice(idx + 1).trim();
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
    }
  }
}

loadEnv();

async function testConnection() {
  console.log("==========================================");
  console.log("  SheCook MongoDB Connection Test");
  console.log("==========================================\n");

  const uri = process.env.MONGODB_URI;

  if (!uri) {
    console.error("✗ ERROR: MONGODB_URI is not defined.");
    console.error("  Please check that .env.local exists and contains MONGODB_URI.");
    process.exit(1);
  }

  console.log("1. Target Configuration:");
  console.log("   - Environment Variable: MONGODB_URI (configured)");
  console.log("   - Target Database: shecook");
  console.log("   - Connection Host: 127.0.0.1:27017\n");

  try {
    console.log("2. Attempting connection to MongoDB...");
    const startTime = Date.now();

    await mongoose.connect(uri, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 5000,
    });

    const elapsed = Date.now() - startTime;
    console.log(`   ✓ Connected successfully in ${elapsed}ms!\n`);

    console.log("3. Database State:");
    console.log(`   - Connection State: ${mongoose.connection.readyState === 1 ? "Connected (1)" : mongoose.connection.readyState}`);
    console.log(`   - Database Name: ${mongoose.connection.name}`);

    // Ping the database
    const adminDb = mongoose.connection.db.admin();
    const pingResult = await adminDb.ping();
    console.log(`   - Ping Response:`, pingResult);

    console.log("\n4. Connection Reuse Test:");
    console.log(`   - Existing readyState: ${mongoose.connection.readyState}`);
    if (mongoose.connection.readyState === 1) {
      console.log("   ✓ Connection is active and ready for reuse.");
    }

    console.log("\n==========================================");
    console.log("  Result: SUCCESS — Local MongoDB is healthy!");
    console.log("==========================================");
  } catch (err) {
    console.error("\n✗ Connection failed:");
    console.error(`  Error message: ${err.message}`);
    console.error("\nTroubleshooting:");
    console.error("  1. Ensure MongoDB service is running (e.g. net start MongoDB).");
    console.error("  2. Verify MongoDB is listening on 127.0.0.1:27017.");
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log("\n(Connection closed cleanly after test)");
  }
}

testConnection();


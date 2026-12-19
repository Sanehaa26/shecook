/**
 * Secure CLI script to initialize the SheCook administrator account from environment variables.
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shecook";
const adminEmail = (process.env.ADMIN_EMAIL || "admin@shecook.com").trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || "Admin@SheCook2026";
const adminName = (process.env.ADMIN_NAME || "SheCook System Admin").trim();

async function main() {
  console.log("Connecting to MongoDB:", MONGODB_URI);
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const usersCollection = db.collection("users");

  const existingAdmin = await usersCollection.findOne({
    $or: [{ email: adminEmail }, { role: "admin" }],
  });

  if (existingAdmin) {
    console.log(`Admin account already exists: ${existingAdmin.email} (ID: ${existingAdmin._id})`);
    console.log("Skipping admin creation to avoid duplicates.");
    await mongoose.disconnect();
    return;
  }

  const saltRounds = 10;
  const passwordHash = await bcrypt.hash(adminPassword, saltRounds);

  const result = await usersCollection.insertOne({
    name: adminName,
    email: adminEmail,
    passwordHash,
    role: "admin",
    accountStatus: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  console.log(`Successfully created initial admin account!`);
  console.log(`  Email: ${adminEmail}`);
  console.log(`  ID: ${result.insertedId}`);

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Failed to seed admin:", err);
  process.exit(1);
});


import "dotenv/config";
import mongoose from "mongoose";
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../utils/firestore.js";

const COLLECTIONS = [
  "users",
  "connections",
  "messages",
  "communities",
  "events",
  "notifications",
];

function convertBson(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return Timestamp.fromDate(value);
  if (Array.isArray(value)) return value.map(convertBson);
  if (value && typeof value === "object") {
    // MongoDB ObjectId -> stable string reference. Keep _id out of the document body.
    if (value._bsontype === "ObjectId" || value.constructor?.name === "ObjectId") {
      return value.toString();
    }
    // Preserve BSON dates if they originate from a MongoDB driver object.
    if (value._bsontype === "BSONRegExp") return value.toString();
    const output = {};
    for (const [key, nested] of Object.entries(value)) {
      if (key === "_id") continue;
      output[key] = convertBson(nested);
    }
    return output;
  }
  return value;
}

function firestoreSafeId(id) {
  const value = String(id ?? "");
  if (!value || value.includes("/") || value === "." || value === "..") {
    throw new Error(`Unsupported source document ID: ${value}`);
  }
  return value;
}

async function migrateCollection(sourceDb, collectionName, dryRun) {
  const source = sourceDb.collection(collectionName);
  const cursor = source.find({});
  let batch = db.batch();
  let batchCount = 0;
  let migrated = 0;

  for await (const document of cursor) {
    const id = firestoreSafeId(document._id);
    const destination = db.collection(collectionName).doc(id);
    const data = convertBson(document);

    if (!dryRun) {
      batch.set(destination, {
        ...data,
        // Use source timestamps where available; conversion preserves dates.
        updatedAt: data.updatedAt || Timestamp.now(),
      }, { merge: false });
      batchCount += 1;
      if (batchCount === 400) {
        await batch.commit();
        batch = db.batch();
        batchCount = 0;
      }
    }
    migrated += 1;
  }

  if (!dryRun && batchCount) await batch.commit();
  return migrated;
}

async function main() {
  const uri = process.env.MONGO_URL || process.env.MONGO_URI;
  if (!uri) throw new Error("Set MONGO_URI or MONGO_URL for the source MongoDB database.");
  if (!process.env.FIREBASE_PROJECT_ID && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error("Configure Firebase Admin credentials and FIREBASE_PROJECT_ID.");
  }

  const dryRun = process.argv.includes("--dry-run");
  const confirmed = process.argv.includes("--confirm-write");
  if (!dryRun && !confirmed) {
    throw new Error("This script is read-only by default. Pass --dry-run to count records, or --confirm-write to write to Firestore.");
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    const sourceDb = mongoose.connection.db;
    const report = {};
    for (const collectionName of COLLECTIONS) {
      report[collectionName] = await migrateCollection(sourceDb, collectionName, dryRun);
      console.log(`${dryRun ? "[DRY RUN]" : "[MIGRATED]"} ${collectionName}: ${report[collectionName]}`);
    }
    console.log(JSON.stringify({ mode: dryRun ? "dry-run" : "write", report }, null, 2));
    if (!dryRun) {
      console.warn("Migration writes complete. Verify counts, references, timestamps, and application behavior before cutover.");
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error("MongoDB -> Firestore migration failed:", error.message);
  process.exitCode = 1;
});

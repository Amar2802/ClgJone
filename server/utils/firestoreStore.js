import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firestore.js";

const RESERVED_KEYS = new Set(["id", "_id"]);

export function collection(name) {
  if (!name || typeof name !== "string" || name.includes("/")) {
    throw new TypeError("A valid Firestore collection name is required.");
  }
  return db.collection(name);
}

export function serializeDocument(snapshot) {
  if (!snapshot?.exists) return null;
  const data = snapshot.data();
  return { ...data, _id: snapshot.id, id: snapshot.id };
}

export async function getDocument(collectionName, id) {
  if (typeof id !== "string" || !id || id.includes("/")) return null;
  return serializeDocument(await collection(collectionName).doc(id).get());
}

export async function createDocument(collectionName, data, id) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new TypeError("Document data must be an object.");
  }

  const ref =
    typeof id === "string" && id
      ? collection(collectionName).doc(id)
      : collection(collectionName).doc();

  const safeData = Object.fromEntries(
    Object.entries(data).filter(([key]) => !RESERVED_KEYS.has(key))
  );

  await ref.create({
    ...safeData,
    createdAt: safeData.createdAt || FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return getDocument(collectionName, ref.id);
}

export async function updateDocument(collectionName, id, updates) {
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    throw new TypeError("Update data must be an object.");
  }
  if (typeof id !== "string" || !id || id.includes("/")) {
    throw new TypeError("A valid document ID is required.");
  }

  const ref = collection(collectionName).doc(id);
  const safeUpdates = Object.fromEntries(
    Object.entries(updates).filter(([key]) => !RESERVED_KEYS.has(key))
  );

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) {
      const error = new Error("Document not found");
      error.status = 404;
      throw error;
    }
    transaction.update(ref, {
      ...safeUpdates,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return getDocument(collectionName, id);
}

export async function deleteDocument(collectionName, id) {
  if (typeof id !== "string" || !id || id.includes("/")) {
    throw new TypeError("A valid document ID is required.");
  }
  await collection(collectionName).doc(id).delete();
}

export { FieldValue };

// Firebase Admin setup for firebase-admin v12+ (this project uses v14).
//
// v14 removed the old namespace API (admin.firestore(), admin.credential.cert()),
// which made this file silently fall back to a fake in-memory database: every
// server read/write (login, signup, events, communities...) did nothing, and
// Google login crashed with "this.collection.where(...).limit is not a function".
//
// Credentials (first match wins):
//   1. FIREBASE_SERVICE_ACCOUNT_JSON  - full service-account JSON (recommended on Render)
//   2. GOOGLE_APPLICATION_CREDENTIALS - path to a service-account file
//   3. none - only works against the Firestore emulator (FIRESTORE_EMULATOR_HOST)
import { initializeApp, getApps, cert, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import logger from "../utils/logger.js";

const isJestTest = process.env.NODE_ENV === "test" && typeof process.env.JEST_WORKER_ID !== "undefined";

const projectId = process.env.FIREBASE_PROJECT_ID || "clgjone";

const buildAppOptions = () => {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountJson) {
    const parsed = JSON.parse(serviceAccountJson);
    // Env-var editors often turn the key's newlines into literal "\n"
    if (typeof parsed.private_key === "string") {
      parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
    }
    logger.info("Firebase Admin: using FIREBASE_SERVICE_ACCOUNT_JSON credentials.");
    return { credential: cert(parsed), projectId: parsed.project_id || projectId };
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    logger.info("Firebase Admin: using GOOGLE_APPLICATION_CREDENTIALS.");
    return { credential: applicationDefault(), projectId };
  }

  if (process.env.FIRESTORE_EMULATOR_HOST) {
    logger.info(`Firebase Admin: using Firestore emulator at ${process.env.FIRESTORE_EMULATOR_HOST}.`);
  } else if (process.env.NODE_ENV !== "test") {
    logger.error(
      "Firebase Admin: NO CREDENTIALS. Set FIREBASE_SERVICE_ACCOUNT_JSON on the server - " +
        "database calls and token checks will fail until you do."
    );
  }
  return { projectId };
};

const firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(buildAppOptions());

// Unit tests (no emulator) get a tiny empty in-memory stand-in, exactly like
// before. The real server NEVER uses this - it always talks to Firestore.
const createUnitTestDb = () => {
  const emptySnap = { empty: true, size: 0, docs: [], forEach: () => {} };
  const query = () => ({
    where: query,
    orderBy: query,
    limit: query,
    get: async () => emptySnap,
    count: () => ({ get: async () => ({ data: () => ({ count: 0 }) }) }),
  });
  const docRef = () => ({
    get: async () => ({ exists: false, data: () => undefined }),
    set: async () => {},
    update: async () => {},
    delete: async () => {},
    collection: () => collectionRef(),
  });
  const collectionRef = () => ({
    ...query(),
    doc: docRef,
    add: async () => ({ id: `doc_${Date.now()}` }),
  });
  return { collection: collectionRef, settings: () => {} };
};

const firestoreDb =
  isJestTest && !process.env.FIRESTORE_EMULATOR_HOST ? createUnitTestDb() : getFirestore(firebaseApp);
// firebase-admin/auth can't be loaded inside Jest on Node < 24.9 (its "jose"
// dependency is ESM-only), so unit tests get a stand-in they spy on instead.
let firebaseAuth;
if (isJestTest) {
  firebaseAuth = {
    verifyIdToken: async () => {
      throw new Error("Firebase Auth not available in unit tests");
    },
    getUserByEmail: async () => null,
    createUser: async () => ({ uid: `fb_${Date.now()}` }),
    updateUser: async () => ({}),
    deleteUser: async () => {},
    createCustomToken: async (uid) => `custom_token_${uid}`,
  };
} else {
  const { getAuth } = await import("firebase-admin/auth");
  firebaseAuth = getAuth(firebaseApp);
}

// Some documents may contain undefined fields (e.g. optional profile values)
try {
  firestoreDb.settings({ ignoreUndefinedProperties: true });
} catch {
  // settings() can only be called once - safe to ignore on hot reload
}

// Compatibility object: the repositories read `admin.firestore.FieldValue`
// (old v8-style access), so keep that shape without the removed namespace API.
const firestoreCompat = () => firestoreDb;
firestoreCompat.FieldValue = FieldValue;
firestoreCompat.Timestamp = Timestamp;

const admin = {
  firestore: firestoreCompat,
  auth: () => firebaseAuth,
  app: () => firebaseApp,
  apps: getApps(),
};

export { admin, firebaseApp, firestoreDb, firebaseAuth };
export default admin;

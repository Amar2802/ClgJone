import admin from "firebase-admin";
import {
  initializeApp,
  getApp,
  getApps,
  cert,
  applicationDefault,
} from "firebase-admin/app";
import {
  getFirestore,
  FieldValue as AdminFieldValue,
  Timestamp as AdminTimestamp,
} from "firebase-admin/firestore";
import logger from "../utils/logger.js";

// firebase-admin/auth can't be loaded inside Jest on Node < 24.9 (its "jose"
// dependency is ESM-only), so it is skipped there; tests inject auth through
// __setFirebaseTestOverrides. The real server always loads it.
const isJest = typeof process.env.JEST_WORKER_ID !== "undefined";
const { getAuth } = isJest ? { getAuth: null } : await import("firebase-admin/auth");

let initialized = false;
let testOverrides = null;

export const __setFirebaseTestOverrides = (overrides) => {
  testOverrides = overrides;
};

const parseServiceAccountFromEnv = () => {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed.private_key) {
        parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
      }
      return parsed;
    } catch (err) {
      logger.error(`Invalid FIREBASE_SERVICE_ACCOUNT_JSON: ${err.message}`);
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n"),
    };
  }

  return null;
};

export const initFirebaseAdmin = () => {
  if (initialized || getApps().length > 0) {
    initialized = true;
    return getApp();
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || "clgjone";
  const serviceAccount = parseServiceAccountFromEnv();

  if (serviceAccount) {
    const app = initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id || serviceAccount.projectId || projectId,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
    });
    initialized = true;
    logger.info(`Firebase Admin initialized with service account for project: ${projectId}`);
    return app;
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const app = initializeApp({
      credential: applicationDefault(),
      projectId,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
    });
    initialized = true;
    logger.info(`Firebase Admin initialized with ADC for project: ${projectId}`);
    return app;
  }

  if (process.env.NODE_ENV === "test") {
    return null;
  }

  logger.warn(
    "Firebase Admin credentials not found in environment. Set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY."
  );
  const app = initializeApp({ projectId });
  initialized = true;
  return app;
};

export const getAdminAuth = () => {
  if (testOverrides?.auth) {
    return testOverrides.auth;
  }
  const app = initFirebaseAdmin();
  if (!app || !getAuth) {
    throw new Error("Firebase Admin is not initialized");
  }
  return getAuth(app);
};

export const getFirestoreDb = () => {
  if (testOverrides?.db) {
    return testOverrides.db;
  }
  const app = initFirebaseAdmin();
  if (!app) {
    throw new Error("Firebase Admin is not initialized");
  }
  return getFirestore(app);
};

export const FieldValue = AdminFieldValue;
export const Timestamp = AdminTimestamp;

export { admin };
export default admin;

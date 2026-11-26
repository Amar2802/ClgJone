// Firebase Admin setup for firebase-admin v12+ (package.json: ^14.5.1).
//
// v14 removed the old namespace API: `admin.apps`, `admin.credential.cert()`,
// `admin.firestore()` and `admin.auth()` are all undefined on the default
// import, so the previous version crashed on every call with
// "Cannot read properties of undefined (reading 'length')". This version uses
// the modular API but keeps the same exports, so no other file has to change.
//
// Credentials (first match wins):
//   1. FIREBASE_SERVICE_ACCOUNT_JSON  - full service-account JSON (Render)
//   2. FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
//   3. GOOGLE_APPLICATION_CREDENTIALS - path to a service-account file
//   4. none - only works against the emulators (FIRESTORE_EMULATOR_HOST)
import { initializeApp, getApps, cert, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import logger from "../utils/logger.js";

let firebaseApp = null;
let testOverrides = null;

export const __setFirebaseTestOverrides = (overrides) => {
  testOverrides = overrides;
};

// firebase-admin/auth can't be loaded inside Jest on Node < 24.9 (its "jose"
// dependency is ESM-only). Tests inject auth via __setFirebaseTestOverrides.
const isJest = typeof process.env.JEST_WORKER_ID !== "undefined";
const authModule = isJest ? null : await import("firebase-admin/auth");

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
  if (firebaseApp) return firebaseApp;
  if (getApps().length > 0) {
    firebaseApp = getApps()[0];
    return firebaseApp;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || "clgjone";
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`;
  const serviceAccount = parseServiceAccountFromEnv();

  if (serviceAccount) {
    const resolvedProjectId = serviceAccount.project_id || serviceAccount.projectId || projectId;
    firebaseApp = initializeApp({ credential: cert(serviceAccount), projectId: resolvedProjectId, storageBucket });
    logger.info(`Firebase Admin initialized with service account for project: ${resolvedProjectId}`);
    return firebaseApp;
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    firebaseApp = initializeApp({ credential: applicationDefault(), projectId, storageBucket });
    logger.info(`Firebase Admin initialized with ADC for project: ${projectId}`);
    return firebaseApp;
  }

  if (process.env.NODE_ENV === "test" && !process.env.FIRESTORE_EMULATOR_HOST) {
    return null;
  }

  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    logger.warn(
      "Firebase Admin credentials not found in environment. Set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY."
    );
  }
  firebaseApp = initializeApp({ projectId, storageBucket });
  return firebaseApp;
};

export const getAdminAuth = () => {
  if (testOverrides?.auth) {
    return testOverrides.auth;
  }
  const app = initFirebaseAdmin();
  if (!app || !authModule) {
    throw new Error("Firebase Admin is not initialized");
  }
  return authModule.getAuth(app);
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

export { FieldValue, Timestamp };

// ---------------------------------------------------------------------------
// Compatibility for older modules (repositories/, services/firestoreService.js,
// archive/) that import { admin, firestoreDb, firebaseAuth }. They resolve
// lazily, so importing them never initializes Firebase by itself.
const lazy = (resolve) =>
  new Proxy(
    {},
    {
      get(_target, prop) {
        const target = resolve();
        const value = target[prop];
        return typeof value === "function" ? value.bind(target) : value;
      },
    }
  );

export const firestoreDb = lazy(getFirestoreDb);
export const firebaseAuth = lazy(getAdminAuth);

const firestoreCompat = (...args) => getFirestoreDb(...args);
firestoreCompat.FieldValue = FieldValue;
firestoreCompat.Timestamp = Timestamp;

export const admin = {
  firestore: firestoreCompat,
  auth: () => getAdminAuth(),
  app: () => initFirebaseAdmin(),
  get apps() {
    return getApps();
  },
};

export default admin;

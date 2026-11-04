import adminModule from "firebase-admin";
import logger from "../utils/logger.js";

const admin = adminModule?.default || adminModule || {};

let firebaseApp = null;
let firestoreDb = null;
let firebaseAuth = null;

const initializeFirebaseAdmin = () => {
  const apps = Array.isArray(admin.apps) ? admin.apps : (admin?.default?.apps || []);
  if (apps.length > 0) {
    firebaseApp = typeof admin.app === "function" ? admin.app() : admin?.default?.app?.();
    firestoreDb = typeof admin.firestore === "function" ? admin.firestore() : admin?.default?.firestore?.();
    firebaseAuth = typeof admin.auth === "function" ? admin.auth() : admin?.default?.auth?.();
    return { admin, firebaseApp, firestoreDb, firebaseAuth };
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || "clgjone";
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  try {
    const initializeAppFn = typeof admin.initializeApp === "function"
      ? admin.initializeApp.bind(admin)
      : admin?.default?.initializeApp?.bind(admin.default);

    const credentialCertFn = admin?.credential?.cert || admin?.default?.credential?.cert;
    const credentialAppDefaultFn = admin?.credential?.applicationDefault || admin?.default?.credential?.applicationDefault;

    if (initializeAppFn) {
      if (serviceAccountJson && credentialCertFn) {
        const parsed = typeof serviceAccountJson === "string" ? JSON.parse(serviceAccountJson) : serviceAccountJson;
        firebaseApp = initializeAppFn({
          credential: credentialCertFn(parsed),
          projectId: parsed.project_id || projectId,
        });
        logger.info("Firebase Admin initialized via service account credentials.");
      } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && credentialAppDefaultFn) {
        firebaseApp = initializeAppFn({
          credential: credentialAppDefaultFn(),
          projectId,
        });
        logger.info("Firebase Admin initialized via Application Default Credentials.");
      } else {
        firebaseApp = initializeAppFn({
          projectId,
        });
        logger.info(`Firebase Admin initialized with project ID: ${projectId}`);
      }
    }
  } catch (error) {
    logger.warn(`Firebase Admin default initialization: ${error.message}`);
    try {
      const initializeAppFn = typeof admin.initializeApp === "function"
        ? admin.initializeApp.bind(admin)
        : admin?.default?.initializeApp?.bind(admin.default);
      if (initializeAppFn) {
        firebaseApp = initializeAppFn({ projectId });
      }
    } catch (e) {
      logger.error(`Failed to initialize Firebase Admin fallback: ${e.message}`);
    }
  }

  try {
    firestoreDb = typeof admin.firestore === "function" ? admin.firestore() : admin?.default?.firestore?.();
    firebaseAuth = typeof admin.auth === "function" ? admin.auth() : admin?.default?.auth?.();
  } catch (e) {
    logger.warn(`Could not attach firestore/auth references: ${e.message}`);
  }

  // Ensure safe fallback structures for unit tests and local sandboxes
  if (!firebaseAuth) {
    firebaseAuth = {
      verifyIdToken: async () => {
        throw new Error("Firebase Auth not initialized");
      },
      getUserByEmail: async () => null,
      createUser: async () => ({ uid: `fb_${Date.now()}` }),
      createCustomToken: async (uid) => `custom_token_${uid}`,
    };
  }

  if (!firestoreDb) {
    firestoreDb = {
      collection: () => ({
        doc: () => ({
          get: async () => ({ exists: false, data: () => ({}) }),
          set: async () => {},
          update: async () => {},
          collection: () => ({
            add: async () => ({ id: `doc_${Date.now()}` }),
          }),
        }),
        add: async () => ({ id: `doc_${Date.now()}` }),
        where: () => ({
          get: async () => ({ empty: true, docs: [] }),
          where: () => ({
            get: async () => ({ empty: true, docs: [] }),
          }),
        }),
      }),
    };
  }

  return { admin, firebaseApp, firestoreDb, firebaseAuth };
};

const instances = initializeFirebaseAdmin();

export { admin, firebaseApp, firestoreDb, firebaseAuth };
export default admin;

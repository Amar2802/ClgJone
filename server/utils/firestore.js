import "dotenv/config";

import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import fs from "node:fs";

/**
 * Initialize Firebase Admin once per process.
 *
 * Local development may use GOOGLE_APPLICATION_CREDENTIALS pointing to a
 * service-account JSON file outside the repository. Production should use
 * an explicitly configured secure credential source (ADC or a mounted secret).
 */
function initializeFirebaseAdmin() {
  if (getApps().length) return getApps()[0];

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (serviceAccountPath) {
    if (!fs.existsSync(serviceAccountPath)) {
      throw new Error(
        "GOOGLE_APPLICATION_CREDENTIALS points to a file that does not exist."
      );
    }

    const serviceAccount = JSON.parse(
      fs.readFileSync(serviceAccountPath, "utf8")
    );

    return initializeApp({
      credential: cert(serviceAccount),
      projectId: projectId || serviceAccount.project_id,
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    ...(projectId ? { projectId } : {}),
  });
}

const firebaseApp = initializeFirebaseAdmin();
const db = getFirestore(firebaseApp);

export { db, firebaseApp };
export default db;

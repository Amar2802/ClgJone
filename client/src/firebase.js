import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY || "AIzaSyCejo7RzydwU_Bc-TVyRf3j-E9QoC-NCRI",
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN || "clgjone.firebaseapp.com",
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID || "clgjone",
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET || "clgjone.firebasestorage.app",
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID || "880784295838",
  appId: process.env.REACT_APP_FIREBASE_APP_ID || "1:880784295838:web:ee91184b54bbbbe0af788f",
  measurementId: process.env.REACT_APP_FIREBASE_MEASUREMENT_ID || "G-22X08D7FYC",
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

export { app, auth, db, googleProvider };

"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInWithPopup,
  signOut,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

function getFirebaseAuth() {
  if (Object.values(firebaseConfig).some((value) => !value)) {
    throw new Error(
      "Firebase is not configured. Add the NEXT_PUBLIC_FIREBASE values from your Firebase web app settings."
    );
  }

  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

export async function signInWithGoogle(
  requestedRole: "user" | "admin",
  staySignedIn: boolean
) {
  const auth = getFirebaseAuth();

  // The server-side HttpOnly cookie is authoritative. Keep the Firebase SDK
  // credential in memory only and let the checkbox control the server session.
  await setPersistence(auth, inMemoryPersistence);
  const credential = await signInWithPopup(auth, new GoogleAuthProvider());
  const idToken = await credential.user.getIdToken(true);

  const response = await fetch("/api/auth/session", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken, requestedRole, staySignedIn }),
  });

  const result = (await response.json()) as { detail?: string; role?: string };
  if (!response.ok) {
    await signOut(auth);
    throw new Error(result.detail || "Could not create a secure sign-in session.");
  }

  await signOut(auth);
  return result;
}

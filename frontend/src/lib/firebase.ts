"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  getAuth,
  inMemoryPersistence,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
  type User,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function getFirebaseAuth() {
  const missingSettings = Object.entries(firebaseConfig)
    .filter(([, value]) => !value)
    .map(([key]) => `NEXT_PUBLIC_FIREBASE_${key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}`);
  if (missingSettings.length) {
    throw new Error(
      `Firebase client configuration is incomplete. Missing ${missingSettings.join(", ")}. Restart the frontend after updating frontend/.env.local.`
    );
  }

  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

async function createRoadSightSession(
  user: User,
  requestedRole: "user" | "admin",
  staySignedIn: boolean
) {
  const auth = getFirebaseAuth();
  try {
    const idToken = await user.getIdToken(true);
    const response = await fetch("/api/auth/session", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken, requestedRole, staySignedIn }),
    });

    const result = (await response.json()) as { detail?: string; role?: string };
    if (!response.ok) {
      throw new Error(result.detail || "Could not create a secure sign-in session.");
    }
    return result;
  } finally {
    // The HttpOnly server cookie is the durable session; do not retain a
    // second, JavaScript-readable Firebase session in the browser.
    await signOut(auth);
  }
}

async function prepareAuth() {
  const auth = getFirebaseAuth();
  await setPersistence(auth, inMemoryPersistence);
  return auth;
}

export async function signInWithGoogle(
  requestedRole: "user" | "admin",
  staySignedIn: boolean
) {
  const auth = await prepareAuth();
  const credential = await signInWithPopup(auth, new GoogleAuthProvider());
  return createRoadSightSession(credential.user, requestedRole, staySignedIn);
}

export async function signInWithEmail(
  email: string,
  password: string,
  requestedRole: "user" | "admin",
  staySignedIn: boolean
) {
  const auth = await prepareAuth();
  const credential = await signInWithEmailAndPassword(auth, email, password);
  if (!credential.user.emailVerified) {
    await signOut(auth);
    throw new Error("Verify your email address using the link we sent before signing in.");
  }
  return createRoadSightSession(credential.user, requestedRole, staySignedIn);
}

export async function registerWithEmail(email: string, password: string) {
  const auth = await prepareAuth();
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await sendEmailVerification(credential.user);
  } finally {
    await signOut(auth);
  }
}

export async function resetEmailPassword(email: string) {
  await sendPasswordResetEmail(getFirebaseAuth(), email);
}

export async function requestPhoneCode(
  phoneNumber: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  const auth = await prepareAuth();
  return signInWithPhoneNumber(auth, phoneNumber, verifier);
}

export async function confirmPhoneCode(
  confirmation: ConfirmationResult,
  code: string,
  requestedRole: "user" | "admin",
  staySignedIn: boolean
) {
  const credential = await confirmation.confirm(code);
  return createRoadSightSession(credential.user, requestedRole, staySignedIn);
}

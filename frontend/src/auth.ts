import "server-only";

import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import {
  getAuth,
  type DecodedIdToken,
  type Auth,
} from "firebase-admin/auth";

export const FIREBASE_SESSION_COOKIE = "roadsight_session";

let cachedAuth: Auth | undefined;

export function getFirebaseAdminAuth(): Auth {
  if (cachedAuth) return cachedAuth;

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error("FIREBASE_PROJECT_ID is not configured.");
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  let credential;
  if (serviceAccountJson) {
    const raw = JSON.parse(serviceAccountJson) as Record<string, unknown>;
    credential = cert({
      projectId: String(raw.project_id ?? raw.projectId ?? projectId),
      clientEmail: String(raw.client_email ?? raw.clientEmail ?? ""),
      privateKey: String(raw.private_key ?? raw.privateKey ?? "").replace(/\\n/g, "\n"),
    });
  } else {
    credential = applicationDefault();
  }
  const existingApp = getApps().find((app) => app.name === "roadsight-auth");
  const app = existingApp ?? initializeApp(
    { credential, projectId },
    "roadsight-auth"
  );

  cachedAuth = getAuth(app);
  return cachedAuth;
}

export function getRoadSightRole(token: DecodedIdToken):
  | "viewer"
  | "inspector"
  | "reviewer"
  | "admin" {
  const email = typeof token.email === "string" ? token.email.toLowerCase() : "";
  const verifiedEmail = token.email_verified === true;
  const claimsRole = token.role;
  const matches = (variable: string) =>
    verifiedEmail && (process.env[variable] || "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
      .includes(email);

  // A Firebase custom claim is set only by a trusted Admin SDK identity.
  if (token.admin === true || claimsRole === "admin" || matches("AUTH_ADMIN_EMAILS")) {
    return "admin";
  }
  if (claimsRole === "reviewer" || matches("AUTH_REVIEWER_EMAILS")) {
    return "reviewer";
  }
  if (claimsRole === "inspector" || matches("AUTH_INSPECTOR_EMAILS")) {
    return "inspector";
  }
  if (claimsRole === "viewer") return "viewer";

  // A normal authenticated account can submit an inspection. Privileged review
  // and administration roles still require an explicit trusted assignment.
  return "inspector";
}

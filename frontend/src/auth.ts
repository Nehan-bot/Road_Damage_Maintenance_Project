import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";

export const FIREBASE_SESSION_COOKIE = "roadsight_session";
const LOCAL_DEV_SECRET = "roadsight-local-development-only-change-before-deploy";
const SESSION_ISSUER = "roadsight-session";
const SESSION_AUDIENCE = "roadsight-web";

function getFirebaseProjectId() {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error("NEXT_PUBLIC_FIREBASE_PROJECT_ID is not configured.");
  }
  return projectId;
}

export function getSessionSecret() {
  const configured = process.env.INTERNAL_API_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV !== "production" && !configured) return LOCAL_DEV_SECRET;
  throw new Error("INTERNAL_API_SECRET must contain at least 32 characters.");
}

export function getFirebaseServerAuth() {
  const projectId = getFirebaseProjectId();
  const existingApp = getApps().find((app) => app.name === "roadsight-auth");
  const app = existingApp ?? initializeApp({ projectId }, "roadsight-auth");
  return getAuth(app);
}

export async function verifyFirebaseIdToken(idToken: string) {
  // ID token verification checks Google's public signing certificates. It does
  // not need a Firebase service-account credential or an app admin account.
  return getFirebaseServerAuth().verifyIdToken(idToken, false);
}

function encodeBase64Url(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function createRoadSightSession(decoded: DecodedIdToken, expiresInMs: number) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: SESSION_ISSUER,
    aud: SESSION_AUDIENCE,
    sub: decoded.uid,
    email:
      decoded.email_verified === true && typeof decoded.email === "string"
        ? decoded.email
        : null,
    role: "inspector" as const,
    iat: now,
    exp: now + Math.floor(expiresInMs / 1000),
  };
  const signingInput = `${encodeBase64Url({ alg: "HS256", typ: "JWT" })}.${encodeBase64Url(claims)}`;
  const signature = createHmac("sha256", getSessionSecret())
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${signature}`;
}

export function verifyRoadSightSession(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("The RoadSight session is invalid.");

  const signingInput = `${parts[0]}.${parts[1]}`;
  const expected = createHmac("sha256", getSessionSecret())
    .update(signingInput)
    .digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(parts[2], "base64url");
  } catch {
    throw new Error("The RoadSight session is invalid.");
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error("The RoadSight session signature is invalid.");
  }

  let header: { alg?: unknown };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("The RoadSight session is invalid.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (
    header.alg !== "HS256" ||
    claims.iss !== SESSION_ISSUER ||
    claims.aud !== SESSION_AUDIENCE ||
    claims.role !== "inspector" ||
    typeof claims.sub !== "string" ||
    typeof claims.exp !== "number" ||
    claims.exp <= now
  ) {
    throw new Error("The RoadSight session is invalid or expired.");
  }

  return {
    sub: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    role: "inspector" as const,
  };
}

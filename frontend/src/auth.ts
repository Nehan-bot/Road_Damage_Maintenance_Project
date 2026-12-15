import "server-only";

import {
  createHmac,
  timingSafeEqual,
  X509Certificate,
  verify as verifySignature,
} from "node:crypto";

export const FIREBASE_SESSION_COOKIE = "roadsight_session";
const LOCAL_DEV_SECRET = "roadsight-local-development-only-change-before-deploy";
const SESSION_ISSUER = "roadsight-session";
const SESSION_AUDIENCE = "roadsight-web";
const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

type DecodedIdToken = {
  uid: string;
  email?: string;
  email_verified?: boolean;
  phone_number?: string;
};

type FirebaseCertCache = {
  expiresAt: number;
  certificates: Record<string, string>;
};

let firebaseCertCache: FirebaseCertCache | undefined;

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

export async function verifyFirebaseIdToken(idToken: string) {
  const projectId = getFirebaseProjectId();
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("The Firebase ID token is malformed.");

  let header: { alg?: unknown; kid?: unknown };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("The Firebase ID token is malformed.");
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("The Firebase ID token uses an unsupported signing key.");
  }

  const certificates = await getFirebaseCertificates();
  const certificate = certificates[header.kid];
  if (!certificate) throw new Error("The Firebase ID token signing key is unknown.");
  const validSignature = verifySignature(
    "RSA-SHA256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    new X509Certificate(certificate).publicKey,
    Buffer.from(parts[2], "base64url"),
  );
  if (!validSignature) throw new Error("The Firebase ID token signature is invalid.");

  const now = Math.floor(Date.now() / 1000);
  if (
    claims.aud !== projectId ||
    claims.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof claims.sub !== "string" ||
    claims.sub.length === 0 ||
    claims.sub.length > 128 ||
    typeof claims.exp !== "number" ||
    claims.exp <= now ||
    typeof claims.iat !== "number" ||
    claims.iat > now ||
    typeof claims.auth_time !== "number" ||
    claims.auth_time > now
  ) {
    throw new Error("The Firebase ID token is invalid or expired.");
  }

  return {
    uid: claims.sub,
    email: typeof claims.email === "string" ? claims.email : undefined,
    email_verified: claims.email_verified === true,
    phone_number:
      typeof claims.phone_number === "string" ? claims.phone_number : undefined,
  } satisfies DecodedIdToken;
}

async function getFirebaseCertificates() {
  if (firebaseCertCache && firebaseCertCache.expiresAt > Date.now()) {
    return firebaseCertCache.certificates;
  }

  const response = await fetch(FIREBASE_CERTS_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Google's Firebase signing certificates are temporarily unavailable.");
  }
  const certificates = (await response.json()) as Record<string, string>;
  const maxAge = response.headers
    .get("cache-control")
    ?.match(/max-age=(\d+)/i)?.[1];
  const expiresInMs = Math.max(60, Number(maxAge) || 3600) * 1000;
  firebaseCertCache = { certificates, expiresAt: Date.now() + expiresInMs };
  return certificates;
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

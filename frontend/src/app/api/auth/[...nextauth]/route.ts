import { NextRequest, NextResponse } from "next/server";

import {
  FIREBASE_SESSION_COOKIE,
  createRoadSightSession,
  verifyFirebaseIdToken,
  verifyRoadSightSession,
} from "@/auth";

const SESSION_PATH = "session";
const SESSION_LIMIT_MS = 14 * 24 * 60 * 60 * 1000;
const BROWSER_SESSION_LIMIT_MS = 8 * 60 * 60 * 1000;

type RouteContext = { params: Promise<{ nextauth: string[] }> };

function isSessionRoute(context: RouteContext) {
  return context.params.then(({ nextauth }) => nextauth.join("/") === SESSION_PATH);
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

function invalidRequest(message: string, status = 400) {
  return NextResponse.json({ detail: message }, { status });
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!(await isSessionRoute(context))) return invalidRequest("Authentication route not found.", 404);
  if (!sameOrigin(request)) return invalidRequest("Cross-origin sign-in is not allowed.", 403);
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return invalidRequest("Sign-in requires a JSON request.", 415);
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 12_000) return invalidRequest("Sign-in request is too large.", 413);

  let body: { idToken?: unknown; staySignedIn?: unknown };
  try {
    body = await request.json();
  } catch {
    return invalidRequest("Sign-in request was not valid JSON.");
  }

  const { idToken, staySignedIn } = body;
  if (typeof idToken !== "string" || idToken.length < 100 || idToken.length > 10_000) {
    return invalidRequest("A valid Firebase ID token is required.");
  }
  try {
    const decoded = await verifyFirebaseIdToken(idToken);
    const hasVerifiedEmail =
      decoded.email_verified === true && typeof decoded.email === "string";
    const hasPhoneNumber = typeof decoded.phone_number === "string";
    if (!hasVerifiedEmail && !hasPhoneNumber) {
      return invalidRequest(
        "Sign in with a verified email address or a verified phone number.",
        403
      );
    }

    const remember = staySignedIn === true;
    const expiresIn = remember ? SESSION_LIMIT_MS : BROWSER_SESSION_LIMIT_MS;
    const sessionCookie = createRoadSightSession(decoded, expiresIn);
    const response = NextResponse.json({ status: "signed_in", role: "inspector" });
    response.cookies.set(FIREBASE_SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      ...(remember ? { maxAge: Math.floor(expiresIn / 1000) } : {}),
    });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error("Firebase sign-in session could not be created.", message);
    return invalidRequest(
      message.includes("INTERNAL_API_SECRET")
        ? "RoadSight server session signing is not configured. Set INTERNAL_API_SECRET to a random value of at least 32 characters in production."
        : "Firebase could not verify the sign-in token. Check the Firebase Project ID, sign-in provider settings, authorized domain, and server network access.",
      503
    );
  }
}

export async function GET(request: NextRequest, context: RouteContext) {
  if (!(await isSessionRoute(context))) return invalidRequest("Authentication route not found.", 404);
  const cookie = request.cookies.get(FIREBASE_SESSION_COOKIE)?.value;
  if (!cookie) return invalidRequest("Sign-in is required.", 401);

  try {
    const session = verifyRoadSightSession(cookie);
    return NextResponse.json({
      uid: session.sub,
      email: session.email || null,
      role: session.role,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return invalidRequest("Your sign-in has expired. Please sign in again.", 401);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  if (!(await isSessionRoute(context))) return invalidRequest("Authentication route not found.", 404);
  if (!sameOrigin(request)) return invalidRequest("Cross-origin sign-out is not allowed.", 403);

  const response = NextResponse.json({ status: "signed_out" });
  response.cookies.set(FIREBASE_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

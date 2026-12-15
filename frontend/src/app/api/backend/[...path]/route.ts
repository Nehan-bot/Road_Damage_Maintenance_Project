import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "node:crypto";

import {
  FIREBASE_SESSION_COOKIE,
  getSessionSecret,
  verifyRoadSightSession,
} from "@/auth";

// Keep the Netlify proxy limit in source instead of a build-time environment
// variable. Next.js can copy server route configuration into its webpack
// cache, where Netlify's secret scanner may incorrectly flag the setting.
// The backend still enforces MAX_UPLOAD_BYTES independently.
const MAX_BODY_BYTES = 4 * 1024 * 1024 + 256 * 1024;
const allowedMethods = new Set(["GET", "POST", "PATCH"]);
const allowedPrefixes = ["predict", "inspections", "dashboard/summary", "monitoring/inference", "api/complaints", "public/map", "ready", "health", "live"];

function internalToken(user: { sub: string; email: string; role: string }) {
  const secret = getSessionSecret();
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = encode({ iss: "roadsight-web", aud: "roadsight-api", sub: user.sub, email: user.email, role: user.role, iat: now, exp: now + 300 });
  const signingInput = `${encode({ alg: "HS256", typ: "JWT" })}.${payload}`;
  return `${signingInput}.${createHmac("sha256", secret).update(signingInput).digest("base64url")}`;
}

async function proxyBackend(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (!allowedMethods.has(request.method)) return NextResponse.json({ detail: "Method not allowed" }, { status: 405 });
  const { path } = await context.params;
  if (path.some((part) => !part || part === "." || part === ".." || part.includes("\\"))) return NextResponse.json({ detail: "Invalid path" }, { status: 400 });
  const pathText = path.join("/");
  if (!allowedPrefixes.some((prefix) => pathText === prefix || pathText.startsWith(`${prefix}/`))) return NextResponse.json({ detail: "Route is not available through this proxy" }, { status: 404 });

  const publicMapRead = request.method === "GET" && pathText === "public/map";
  let identity: { sub: string; email: string; role: string } | null = null;
  if (!publicMapRead) {
    const sessionCookie = request.cookies.get(FIREBASE_SESSION_COOKIE)?.value;
    if (!sessionCookie) {
      return NextResponse.json({ detail: "Sign in with Firebase to continue." }, { status: 401 });
    }

    try {
      identity = verifyRoadSightSession(sessionCookie);
    } catch (error) {
      console.warn("Firebase session was rejected by the backend proxy.", error);
      const response = NextResponse.json({ detail: "Your sign-in expired. Sign in again to continue." }, { status: 401 });
      response.cookies.delete(FIREBASE_SESSION_COOKIE);
      return response;
    }
  }

  let body: ArrayBuffer | undefined;
  if (request.method !== "GET") {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY_BYTES) return NextResponse.json({ detail: "Request body is too large." }, { status: 413 });
    if (request.body) {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BODY_BYTES) {
          await reader.cancel();
          return NextResponse.json({ detail: "Request body is too large." }, { status: 413 });
        }
        chunks.push(value);
      }
      const completeBody = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        completeBody.set(chunk, offset);
        offset += chunk.byteLength;
      }
      body = completeBody.buffer as ArrayBuffer;
    }
  }

  const backend = (process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
  const target = `${backend}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  try {
    const response = await fetch(target, {
      method: request.method,
      headers: {
        ...(identity ? { authorization: `Bearer ${internalToken(identity)}` } : {}),
        ...(request.headers.get("content-type") ? { "content-type": request.headers.get("content-type")! } : {}),
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });
    const responseBody = await response.arrayBuffer();
    return new NextResponse(responseBody, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
        ...(response.headers.get("content-disposition") ? { "content-disposition": response.headers.get("content-disposition")! } : {}),
      },
    });
  } catch (error) {
    console.error("Backend proxy request failed", error);
    return NextResponse.json({ detail: "Backend is unavailable. Check its readiness and service address." }, { status: 502 });
  }
}

export const GET = proxyBackend;
export const POST = proxyBackend;
export const PATCH = proxyBackend;

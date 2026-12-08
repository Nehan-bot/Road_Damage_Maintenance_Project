import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

const protectedPrefixes = [
  "/dashboard",
  "/inspections",
  "/history",
  "/priority-map",
  "/map",
  "/settings",
  "/complaints",
];

export async function proxy(request: NextRequest) {
  if (!protectedPrefixes.some((prefix) => request.nextUrl.pathname.startsWith(prefix))) {
    return NextResponse.next();
  }
  if (process.env.NODE_ENV !== "production" && process.env.AUTH_DISABLED !== "false") {
    return NextResponse.next();
  }

  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  if (token) return NextResponse.next();

  const signIn = new URL("/api/auth/signin/oidc", request.url);
  signIn.searchParams.set("callbackUrl", request.url);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/dashboard/:path*", "/inspections/:path*", "/history/:path*", "/priority-map/:path*", "/map/:path*", "/settings/:path*", "/complaints/:path*"],
};

import { NextResponse, type NextRequest } from "next/server";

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
  // Proxy is a fast page-navigation gate only. The API route independently
  // verifies the Firebase session cookie and enforces the user's role.
  if (request.cookies.has("roadsight_session")) return NextResponse.next();

  return NextResponse.redirect(new URL("/login/user", request.url));
}

export const config = {
  matcher: ["/dashboard/:path*", "/inspections/:path*", "/history/:path*", "/priority-map/:path*", "/map/:path*", "/settings/:path*", "/complaints/:path*"],
};

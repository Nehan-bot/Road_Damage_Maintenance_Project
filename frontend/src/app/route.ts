import { readFile } from "node:fs/promises";
import path from "node:path";

export async function GET() {
  const landingPagePath = path.join(
    process.cwd(),
    "public",
    "landing.html"
  );

  try {
    const html = await readFile(landingPagePath, "utf-8");
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("Landing page not found.", { status: 404 });
  }
}

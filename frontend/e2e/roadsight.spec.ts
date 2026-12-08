import assert from "node:assert/strict";
import test from "node:test";

const baseUrl = process.env.ROADSIGHT_BASE_URL || "http://127.0.0.1:3000";

test("landing page responds", async () => {
  const response = await fetch(baseUrl, { redirect: "manual" });
  assert.ok(response.status >= 200 && response.status < 400, `landing page returned ${response.status}`);
});

test("dashboard is either reachable locally or protected by sign-in", async () => {
  const response = await fetch(`${baseUrl}/dashboard`, { redirect: "manual" });
  assert.ok([200, 307, 308].includes(response.status), `dashboard returned ${response.status}`);
  if (response.status !== 200) {
    assert.match(response.headers.get("location") || "", /api\/auth\/signin/);
  }
});

test("same-origin backend proxy returns an API response instead of a missing route", async () => {
  const response = await fetch(`${baseUrl}/api/backend/live`, { redirect: "manual" });
  assert.notEqual(response.status, 404, "backend proxy route must be registered");
});

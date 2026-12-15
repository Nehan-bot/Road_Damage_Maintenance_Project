import assert from "node:assert/strict";
import test from "node:test";

const baseUrl = process.env.ROADSIGHT_BASE_URL || "http://127.0.0.1:3000";

test("landing page responds", async () => {
  const response = await fetch(baseUrl, { redirect: "manual" });
  assert.ok(response.status >= 200 && response.status < 400, `landing page returned ${response.status}`);
  const html = await response.text();
  assert.match(html, /id="roadsight-login-modal"/);
  assert.match(html, /data-open-login/);
});

test("dashboard is either reachable locally or protected by sign-in", async () => {
  const response = await fetch(`${baseUrl}/dashboard`, { redirect: "manual" });
  assert.ok([200, 307, 308].includes(response.status), `dashboard returned ${response.status}`);
  if (response.status !== 200) {
    assert.match(response.headers.get("location") || "", /\/login\/user/);
  }
});

test("normal Firebase login offers email, Google, and phone", async () => {
  const response = await fetch(`${baseUrl}/login/user`);
  assert.equal(response.status, 200, `user login page returned ${response.status}`);
  const html = await response.text();
  assert.match(html, /Email/);
  assert.match(html, /Google/);
  assert.match(html, /Phone/);
});

test("removed administrator login is not exposed", async () => {
  const response = await fetch(`${baseUrl}/login/admin`, { redirect: "manual" });
  assert.equal(response.status, 404);
});

test("same-origin backend proxy requires a Firebase session", async () => {
  const response = await fetch(`${baseUrl}/api/backend/live`, { redirect: "manual" });
  assert.equal(response.status, 401, "unauthenticated API requests must not reach FastAPI");
});

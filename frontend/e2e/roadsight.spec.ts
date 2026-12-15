import assert from "node:assert/strict";
import test from "node:test";

const baseUrl = process.env.ROADSIGHT_BASE_URL || "http://127.0.0.1:3000";

test("landing page responds", async () => {
  const response = await fetch(baseUrl, { redirect: "manual" });
  assert.ok(response.status >= 200 && response.status < 400, `landing page returned ${response.status}`);
  const html = await response.text();
  assert.match(html, /id="roadsight-login-modal"/);
  assert.match(html, /data-open-login/);
  assert.match(html, /href="\/priority-map"/);
});

test("public priority map and anonymous summary are read-only", async () => {
  const pageResponse = await fetch(`${baseUrl}/priority-map`, { redirect: "manual" });
  assert.equal(pageResponse.status, 200, "public map page must not require sign-in");

  const mapResponse = await fetch(`${baseUrl}/api/backend/public/map`);
  assert.equal(mapResponse.status, 200, "anonymous map summaries must be readable");
  const records = await mapResponse.json();
  assert.ok(Array.isArray(records));
  for (const record of records) {
    assert.equal(record.filename, "Public maintenance report");
    assert.equal("owner_uid" in record, false);
    assert.equal("image_path" in record, false);
  }

  const privateMapResponse = await fetch(`${baseUrl}/api/backend/inspections?scope=map`);
  assert.equal(privateMapResponse.status, 401, "the signed-in map API must remain protected");

  const publicWriteResponse = await fetch(`${baseUrl}/api/backend/public/map`, { method: "POST" });
  assert.equal(publicWriteResponse.status, 401, "public map access must not permit writes");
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

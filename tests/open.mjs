import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run the same requests against SQLite and the production Worker bundle with D1.
export async function checkOpen(request, origin, cookie) {
  const session = { origin, cookie };
  const json = { "content-type": "application/json" };
  async function send(path, method, headers, data, expected = 200) {
    const r = await request(origin + "/api/" + path, {
      method,
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    assert.equal(
      r.status,
      expected,
      method + " " + path + " returned " + r.status,
    );
    assert.match(r.headers.get("cache-control"), /no-store/);
    return r.json();
  }
  const manager = (method, body, expected = 200, id = "") =>
    send("admin/keys" + id, method, { ...session, ...json }, body, expected);
  assert.deepEqual((await manager("GET")).keys, []);
  await send(
    "admin/keys",
    "POST",
    { cookie, ...json },
    { name: "no-origin" },
    403,
  );
  const grant = await manager("POST", { name: "Muse" }, 201);
  assert.match(grant.token, /^nest_[0-9a-f]{64}$/);
  const list = (await manager("GET")).keys;
  assert.deepEqual(Object.keys(list[0]).sort(), [
    "created",
    "id",
    "name",
    "suffix",
  ]);
  const bearer = { authorization: "Bearer " + grant.token };
  const write = (path, body, code, method = "POST") =>
    send("v1/eggs" + path, method, { ...bearer, ...json }, body, code);
  const batch = (eggs, code = 200) => write("/batch", { eggs }, code);
  const get = (path) => send("v1/" + path, "GET", bearer);
  await send("v1/eggs", "GET", session, undefined, 401);
  await send(
    "v1/eggs",
    "GET",
    { authorization: "Bearer invalid" },
    undefined,
    401,
  );
  await send("admin/panel", "GET", bearer, undefined, 401);
  await send(
    "admin/save/settings",
    "POST",
    { ...bearer, ...json, origin },
    {},
    401,
  );
  await send("v1/settings", "POST", { ...bearer, ...json }, {}, 404);
  await send("v1/eggs", "POST", bearer, {}, 415);
  assert.ok((await get("categories")).categories.some((c) => c.id === "token"));
  const row = {
    category: "token",
    title: "test",
    summary: "summary",
    url: "https://example.org/open1",
    tags: "AI",
    pinned: 1,
  };
  const first = await write("", row, 201);
  const id = first.results[0].id;
  const item = async () => (await get("eggs/" + id)).egg;
  const before = await item();
  assert.equal(before.status, "draft");
  assert.ok(before.created > 0);
  const second = { ...row, url: "https://example.org/open2" };
  const r = await batch([row, second, second]);
  assert.deepEqual(
    r.results.map((r) => r.action),
    ["skipped", "created", "skipped"],
  );
  const another = r.results[1].id;
  assert.equal(another, r.results[2].id);
  await batch([
    { id, title: "updated", status: "live" },
    { id: another, title: "edited" },
  ]);
  assert.equal((await get("eggs/" + another)).egg.title, "edited");
  await write("/" + id, { summary: "changed" }, 200, "PATCH");
  assert.deepEqual(await item(), {
    ...before,
    title: "updated",
    summary: "changed",
    status: "live",
  });
  assert.equal((await get("eggs?limit=1")).nextOffset, 1);
  const invalid = await batch(
    [
      { id, title: "should not save" },
      { ...row, category: "unknown" },
    ],
    400,
  );
  assert.match(invalid.error, /第 2 条/);
  assert.equal((await item()).title, "updated");
  await batch([{ id, status: "deleted" }], 400);
  await batch([{ id, created: 1 }], 400);
  await batch([{ id, name: "unsafe" }], 400);
  await batch([{ id: "absent", title: "none" }], 404);
  await batch([{ id, url: second.url }], 409);
  await batch(
    [
      { id, title: "A" },
      { id, title: "B" },
    ],
    409,
  );
  await batch(Array(26).fill(row), 400);
  const max = await batch(
    Array.from({ length: 25 }, (_, i) => ({ ...row, url: row.url + "/" + i })),
  );
  assert.ok(max.results.every((x) => x.action === "created"));
  await send("v1/eggs/" + id, "DELETE", { ...bearer, ...json }, undefined, 404);
  const [sample] = [
    ...readFileSync("public/muse-api.md", "utf8").matchAll(
      /`{3}json\n([\s\S]*?)\n`{3}/g,
    ),
  ].map((m) => JSON.parse(m[1]));
  const initial = await batch(sample.eggs);
  assert.deepEqual(
    initial.results.map((r) => r.action),
    ["created", "created"],
  );
  const repeated = await batch(sample.eggs);
  assert.ok(
    repeated.results.every(
      (r, i) => r.action === "skipped" && r.id === initial.results[i].id,
    ),
  );
  const mixed = await batch([
    { id: initial.results[0].id, quota: "test" },
    { ...row, url: "https://example.org/mixed" },
  ]);
  assert.deepEqual(
    mixed.results.map((r) => r.action),
    ["updated", "created"],
  );
  const concurrent = { ...row, url: "https://example.org/concurrent" };
  const both = await Promise.all([batch([concurrent]), batch([concurrent])]);
  assert.equal(both.filter((r) => r.results[0].action === "created").length, 1);
  assert.equal(
    (await get("eggs?limit=100")).eggs.filter((r) => r.url === concurrent.url)
      .length,
    1,
  );
  await manager("DELETE", undefined, 200, "/" + grant.id);
  await send("v1/eggs", "GET", bearer, undefined, 401);
  assert.deepEqual((await manager("GET")).keys, []);
}

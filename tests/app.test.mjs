import { checkPages } from "./pages.mjs";
import { checkOpen } from "./open.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import app from "../api/app.ts";
import { local } from "../api/local.ts";
test("账号隔离、管理员权限、资源生命周期和图片", async (t) => {
  const root = mkdtempSync("./test-"),
    { db, DB, IMAGES } = local(root);
  t.after(() => {
    db.close();
    rmSync(root, { recursive: true });
  });
  const env = {
    DB,
    IMAGES,
    SITE_URL: "http://localhost",
    BETTER_AUTH_SECRET: crypto.randomUUID(),
  };
  async function call(
    path,
    cookie = "",
    data,
    code = 200,
    origin = env.SITE_URL,
  ) {
    const form = data instanceof FormData;
    const res = await app.request(
      "/api/" + path,
      {
        method: data ? (path.startsWith("light") ? "PUT" : "POST") : "GET",
        headers: {
          cookie,
          origin,
          ...(form ? {} : { "Content-Type": "application/json" }),
        },
        body: form ? data : JSON.stringify(data),
      },
      env,
    );
    const r = await res.json();
    assert.equal(res.status, code, path + JSON.stringify(r));
    return res.headers.get("set-cookie")?.split(";")[0] || r;
  }
  const password = crypto.randomUUID(),
    creds = { name: "owner", password };
  const a = await call("auth/register", "", creds),
    b = await call("auth/register", "", { name: "second", password });
  assert.equal((await call("me", a)).user.name, "owner");
  await call("admin/panel", a, undefined, 403);
  db.exec("UPDATE user SET admin=1 WHERE name='owner'");
  await call("admin/panel", b, undefined, 403);
  await call("admin/keys", b, { name: "guest" }, 403);
  await call("admin/save/categories", b, {}, 403);
  await call("admin/save/categories", a, {}, 403, "https://example.org");
  const save = (k, row) => call("admin/save/" + k, a, row);
  const item = {
    id: "test",
    category: "token",
    title: "测试",
    summary: "简介",
    url: "https://example.org",
    created: Date.now(),
    status: "draft",
  };
  await save("eggs", item);
  const bulk = "admin/eggs/batch",
    selection = { ids: [item.id], action: "live" };
  await call(bulk, b, selection, 403);
  await call(bulk, a, selection, 403, "https://example.org");
  for (const invalid of [
    { ids: [] },
    { ids: Array(501).fill("test") },
    { action: "unknown" },
    { action: "move", category: "missing" },
  ]) {
    await call(bulk, a, { ...selection, ...invalid }, 400);
  }
  assert.equal(
    (
      await call(bulk, a, {
        ids: [item.id, item.id, "missing"],
        action: "draft",
      })
    ).processed,
    1,
  );
  assert.equal((await call("catalog")).eggs.length, 0);
  await call("light/test", b, { lit: true }, 400);
  await save("eggs", { ...item, status: "live" });
  for (let i = 0; i < 2; i++) await call("light/test", b, { lit: true });
  assert.equal((await call("catalog")).eggs[0].total, 1);
  assert.deepEqual((await call("me", a)).lights, {});
  await call("report/test", b, { note: "失效了" });
  const panel = await call("admin/panel", a);
  assert.equal(panel.reports.length, 1);
  await save("reports", panel.reports[0]);
  await save("import", panel);
  await save("eggs", { ...item, status: "expired" });
  assert.ok((await call("me", b)).lights.test);
  await call("light/test", b, { lit: false });
  await call("light/test", b, { lit: true }, 400);
  await call(
    "admin/save/eggs",
    a,
    { ...item, url: "javascript:alert(1)" },
    400,
  );
  const form = new FormData();
  form.set(
    "file",
    new File([Buffer.from("89504e470d0a1a0a", "hex")], "test.png", {
      type: "image/png",
    }),
  );
  await call("admin/upload/storage", b, form, 403);
  const img = await call("admin/upload/storage", a, form);
  assert.equal(
    (await app.request(img.url, {}, env)).headers.get("content-type"),
    "image/png",
  );
  env.WENTIAN_TOKEN = crypto.randomUUID();
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (target, opts) => {
      assert.equal(target, "https://img.wentian.de/api/v1/upload");
      assert.equal(opts.headers.Authorization, "Bearer " + env.WENTIAN_TOKEN);
      assert.equal(opts.body.get("file").type, "image/png");
      assert.equal(opts.redirect, "manual");
      assert.ok(opts.signal instanceof AbortSignal);
      return Response.json({
        data: { links: { url: "https://example.org/image.png" } },
      });
    };
    const external = await call("admin/upload/wentian", a, form);
    assert.equal(external.url, "https://example.org/image.png");
    for (const [response, code, message] of [
      [() => Response.redirect("https://example.org/"), 502, /跳转/],
      [() => new Response(null, { status: 401 }), 502, /WENTIAN_TOKEN/],
      [() => new Response(null, { status: 429 }), 502, /次数受限/],
      [() => new Response(null, { status: 504 }), 504, /响应超时/],
      [() => new Response("<html>"), 502, /无法解析/],
      [() => Response.json({ status: false }), 502, /未接受/],
      [() => Response.json({ data: {} }), 502, /直链/],
      [() => Promise.reject(new TypeError("network")), 502, /连接问天/],
      [
        () => Promise.reject(new DOMException("Timeout", "TimeoutError")),
        504,
        /120 秒/,
      ],
    ]) {
      globalThis.fetch = async () => response();
      const failure = await call("admin/upload/wentian", a, form, code);
      assert.match(failure.error, message);
      assert.ok(!failure.error.includes(env.WENTIAN_TOKEN));
    }
  } finally {
    globalThis.fetch = original;
  }
  await call("auth/logout", a, {});
  assert.equal((await call("me", a)).user, null);
  const cookie = await call("auth/login", "", creds);
  assert.equal((await call("me", cookie)).user.admin, 1);
  await call("admin/save/users", cookie, {
    id: (await call("me", b)).user.id,
    disabled: 1,
  });
  assert.equal((await call("me", b)).user, null);
  const newPassword = crypto.randomUUID();
  await call("password", cookie, { currentPassword: password, newPassword });
  assert.equal((await call("me", cookie)).user, null);
  const updated = await call("auth/login", "", {
    name: "owner",
    password: newPassword,
  });
  assert.equal((await call("me", updated)).user.admin, 1);
  await checkOpen(
    (url, init) => app.request(url, init, env),
    env.SITE_URL,
    updated,
  );
  await checkPages(
    (url, init) => app.request(url, init, env),
    env.SITE_URL,
    updated,
  );
});

import { checkPages } from "./pages.mjs";
import { checkOpen } from "./open.mjs";
import { Miniflare } from "miniflare";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const origin = "https://nest.example";
const token = crypto.randomUUID();
const testImage = "https://images.example/egg.png";
const mf = new Miniflare({
  cf: false,
  workers: [
    {
      dev: {
        outboundService: {
          type: "fetcher",
          async handler(req) {
            assert.equal(req.url, "https://img.wentian.de/api/v1/upload");
            assert.equal(req.method, "POST");
            assert.equal(req.headers.get("authorization"), "Bearer " + token);
            const file = (await req.formData()).get("file");
            assert.equal(file.type, "image/png");
            assert.equal(file.size, 8);
            return Response.json({
              status: true,
              data: { links: { url: testImage } },
            });
          },
        },
      },
      config: {
        name: "nest",
        manifest: {
          mainModule: "app.js",
          modules: {
            "app.js": {
              type: "esm",
              contents: readFileSync(process.argv[2], "utf8"),
            },
          },
        },
        compatibilityDate: "2026-01-01",
        compatibilityFlags: ["nodejs_compat"],
        env: {
          DB: { type: "d1", id: "nest" },
          IMAGES: { type: "r2", name: "nest-images" },
          WENTIAN_TOKEN: { type: "text", value: token },
          SITE_URL: { type: "text", value: "auto" },
          BETTER_AUTH_SECRET: { type: "text", value: crypto.randomUUID() },
        },
      },
    },
  ],
});
try {
  const db = await mf.getD1Database("DB");
  for (const statement of readFileSync("migrations/0001_nest.sql", "utf8")
    .split(";")
    .filter((s) => s.trim()))
    await db.prepare(statement).run();
  for (const sql of readFileSync("migrations/0002_totals.sql", "utf8").split(
    "--> statement-breakpoint",
  ))
    await db.prepare(sql).run();
  const credentials = JSON.stringify({
    name: "cloud",
    password: crypto.randomUUID(),
  });
  const result = await mf.dispatchFetch(origin + "/api/auth/register", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: credentials,
  });
  assert.equal(result.status, 200, await result.text());
  const cookie = result.headers.get("set-cookie").split(";")[0];
  const me = await mf.dispatchFetch(origin + "/api/me", {
    headers: { cookie },
  });
  assert.equal((await me.json()).user.name, "cloud");
  await db.prepare("UPDATE user SET admin=1 WHERE name=?").bind("cloud").run();
  // A domain change should reuse the same account, with a fresh host-only cookie.
  const custom = "https://eggs.example.org";
  const customLogin = await mf.dispatchFetch(custom + "/api/auth/login", {
    method: "POST",
    headers: { origin: custom, "content-type": "application/json" },
    body: credentials,
  });
  assert.equal(customLogin.status, 200, await customLogin.text());
  const setCookie = customLogin.headers.get("set-cookie");
  assert.match(setCookie, /; Secure/i);
  assert.doesNotMatch(setCookie, /; Domain=/i);
  const customCookie = setCookie.split(";")[0];
  const profile = await mf.dispatchFetch(custom + "/api/me", {
    headers: { cookie: customCookie },
  });
  const member = (await profile.json()).user;
  assert.equal(member.name, "cloud");
  assert.equal(member.admin, 1);
  for (const other of [origin, "null", undefined]) {
    const denied = await mf.dispatchFetch(custom + "/api/auth/logout", {
      method: "POST",
      headers: {
        cookie: customCookie,
        ...(other ? { origin: other } : {}),
        "x-forwarded-host": new URL(origin).host,
      },
    });
    assert.equal(denied.status, 403);
  }
  const logout = await mf.dispatchFetch(custom + "/api/auth/logout", {
    method: "POST",
    headers: { cookie: customCookie, origin: custom },
  });
  assert.equal(logout.status, 200, await logout.text());
  const signedOut = await mf.dispatchFetch(custom + "/api/me", {
    headers: { cookie: customCookie },
  });
  assert.equal((await signedOut.json()).user, null);
  const insecure = await mf.dispatchFetch(
    "http://eggs.example.org/api/auth/login",
    {
      method: "POST",
      headers: {
        origin: "http://eggs.example.org",
        "content-type": "application/json",
      },
      body: "{}",
    },
  );
  assert.equal(insecure.status, 403);
  console.log(
    "Same-origin login on two HTTPS domains and session isolation OK",
  );
  const call = async (path, body, method = "POST") => {
    const form = body instanceof FormData ? new Response(body) : null;
    const r = await mf.dispatchFetch(origin + "/api/" + path, {
      headers: {
        origin,
        cookie,
        ...(form
          ? Object.fromEntries(form.headers)
          : { "content-type": "application/json" }),
      },
      method,
      body: form ? await form.arrayBuffer() : JSON.stringify(body),
    });
    const data = await r.json();
    assert.equal(r.status, 200, JSON.stringify(data));
    return data;
  };
  const f = new FormData();
  f.set(
    "file",
    new File([Buffer.from("89504e470d0a1a0a", "hex")], "egg.png", {
      type: "image/png",
    }),
  );
  const uploaded = await call("admin/upload/wentian", f);
  assert.equal(uploaded.url, testImage);
  const { url } = await call("admin/upload/storage", f);
  const pic = await mf.dispatchFetch(origin + url);
  assert.equal(pic.status, 200);
  assert.equal((await pic.arrayBuffer()).byteLength, 8);
  await call("admin/save/eggs", {
    id: "cloud",
    category: "token",
    title: "egg",
    summary: "Test",
    url: "https://example.org",
    image: url,
    created: Date.now(),
    status: "live",
  });
  await call("light/cloud", { lit: true }, "PUT");
  assert.equal((await call("catalog", undefined, "GET")).eggs[0].total, 1);
  await call("light/cloud", { lit: false }, "PUT");
  assert.equal((await call("catalog", undefined, "GET")).eggs[0].total, 0);
  await checkOpen((url, init) => mf.dispatchFetch(url, init), origin, cookie);
  await checkPages((url, init) => mf.dispatchFetch(url, init), origin, cookie);
  console.log("Worker + D1 + R2 + Open API integration OK");
} finally {
  await mf.dispose();
}

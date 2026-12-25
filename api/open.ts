import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { egg, type Member } from "../model.ts";
import type { Env, Statement } from "./app.ts";
import { pageInfo } from "./pages.ts";
import { throttle } from "./rate.ts";

type Key = { id: string; owner: string; name: string };
type Database = Env["DB"];
export const keyAdmin = new Hono<{
  Bindings: Env;
  Variables: { member: Member };
}>();
export const openApi = new Hono<{ Bindings: Env; Variables: { key: Key } }>();

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
async function digest(token: string) {
  return hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    ),
  );
}

// The original D1 deployment has no migration step. Bootstrap this optional
// feature on first key creation, including on existing SQLite installations.
async function hasKeys(db: Database) {
  return db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='api_keys'",
    )
    .first();
}
keyAdmin.get("/", async (c) => {
  const db = c.env.DB;
  const total = (await hasKeys(db))
    ? (await db
        .prepare("SELECT count(*) n FROM api_keys")
        .first<{ n: number }>())!.n
    : 0;
  const info = pageInfo(c.req.query(), total);
  if (!total) return c.json({ keys: [], info });
  const rows = await db
    .prepare(
      "SELECT id,name,suffix,created FROM api_keys ORDER BY created DESC,id LIMIT ? OFFSET ?",
    )
    .bind(info.size, (info.page - 1) * info.size)
    .all();
  return c.json({ keys: rows.results, info });
});
keyAdmin.post("/", async (c) => {
  const { name } = z
    .strictObject({ name: z.string().trim().min(1).max(40) })
    .parse(await c.req.json());
  const db = c.env.DB;
  const id = crypto.randomUUID(),
    created = Date.now(),
    owner = c.get("member").id;
  const token = "nest_" + hex(crypto.getRandomValues(new Uint8Array(32)));
  const suffix = token.slice(-6);
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    name TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, suffix TEXT NOT NULL, created INTEGER NOT NULL
  )`,
    )
    .run();
  await db.batch([
    db.prepare("CREATE INDEX IF NOT EXISTS eggs_url ON eggs(url)"),
    db
      .prepare(
        "INSERT INTO api_keys (id,owner,name,digest,suffix,created) VALUES (?,?,?,?,?,?)",
      )
      .bind(id, owner, name, await digest(token), suffix, created),
    db
      .prepare("INSERT INTO logs VALUES (?,?,?)")
      .bind(owner, "创建 API 密钥 " + name + " …" + suffix, created),
  ]);
  return c.json({ id, name, created, suffix, token }, 201);
});
keyAdmin.delete("/:id", async (c) => {
  const db = c.env.DB,
    id = z.uuid().parse(c.req.param("id"));
  if (await hasKeys(db))
    await db.batch([
      db
        .prepare(
          "INSERT INTO logs SELECT ?, '撤销 API 密钥 ' || name || ' …' || suffix, ? FROM api_keys WHERE id=?",
        )
        .bind(c.get("member").id, Date.now(), id),
      db.prepare("DELETE FROM api_keys WHERE id=?").bind(id),
    ]);
  return c.json({ ok: true });
});

openApi.use("*", async (c, next) => {
  const token = /^Bearer (nest_[0-9a-f]{64})$/i.exec(
    c.req.header("authorization") || "",
  )?.[1];
  const db = c.env.DB;
  const key =
    token &&
    (await hasKeys(db)) &&
    (await db
      .prepare(
        "SELECT k.id,k.owner,k.name FROM api_keys k JOIN user u ON u.id=k.owner WHERE k.digest=? AND u.admin=1 AND u.disabled=0",
      )
      .bind(await digest(token))
      .first<Key>());
  if (!key) {
    c.header("WWW-Authenticate", "Bearer");
    return c.json({ error: "请提供有效的开放 API 密钥" }, 401);
  }
  c.set("key", key);
  await throttle(db, "api:" + key.id, 60);
  if (
    c.req.method !== "GET" &&
    c.req.method !== "HEAD" &&
    c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  )
    return c.json({ error: "请使用 application/json" }, 415);
  await next();
});

openApi.get("/categories", async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT id,name,hidden FROM categories ORDER BY position,name",
  ).all();
  return c.json({ categories: rows.results });
});
openApi.get("/eggs", async (c) => {
  const { limit, offset } = z
    .strictObject({
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(2147483647).default(0),
    })
    .parse(c.req.query());
  const rows = await c.env.DB.prepare(
    "SELECT id,title,category,url,status,created FROM eggs WHERE status!='deleted' ORDER BY created DESC,id LIMIT ? OFFSET ?",
  )
    .bind(limit + 1, offset)
    .all();
  return c.json({
    eggs: rows.results.slice(0, limit),
    nextOffset: rows.results.length > limit ? offset + limit : null,
  });
});
openApi.get("/eggs/:id", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT * FROM eggs WHERE id=? AND status!='deleted'",
  )
    .bind(c.req.param("id"))
    .first();
  return row ? c.json({ egg: row }) : c.json({ error: "找不到鸡蛋" }, 404);
});

const fields = egg
  .omit({ id: true, created: true })
  .extend({
    status: z.enum(["draft", "live", "hidden", "expired"]).default("draft"),
  })
  .strict();
const patch = fields.partial();
const batchSchema = z.strictObject({
  eggs: z.array(z.unknown()).min(1).max(25),
});
type Values = Record<string, string | number>;
type Change = { id?: string; values: Values };
type Result = {
  index: number;
  id: string;
  action: "created" | "updated" | "skipped" | "conflict";
};
function invalid(
  index: number,
  message: string,
  code: 400 | 404 | 409 = 400,
): never {
  throw new HTTPException(code, {
    message: "第 " + (index + 1) + " 条：" + message,
  });
}
function parseChange(
  raw: unknown,
  index: number,
  mode: "create" | "update" | "batch",
  target?: string,
): Change {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    invalid(index, "请提供鸡蛋对象");
  const input = { ...raw } as Record<string, unknown>;
  if (mode === "batch" && Object.hasOwn(input, "id")) {
    const id = egg.shape.id.safeParse(input.id);
    if (!id.success) invalid(index, "id 无效");
    target = id.data;
    delete input.id;
  }
  const parsed = (target ? patch : fields).safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    invalid(
      index,
      issue.code === "unrecognized_keys"
        ? "包含不支持的字段"
        : String(issue.path[0]) + " 缺失或格式错误",
    );
  }
  if (!target) return { values: parsed.data as Values };
  const keys = Object.keys(fields.shape).filter((k) => Object.hasOwn(input, k));
  if (!keys.length) invalid(index, "请提供需要更新的字段");
  // Partial Zod objects can still materialize defaults. Only update supplied fields.
  const values = Object.fromEntries(
    keys.map((k) => [k, (parsed.data as Values)[k]]),
  );
  return { id: target, values };
}

async function writeEggs(db: Database, key: Key, changes: Change[]) {
  const now = Date.now();
  const categories = new Set(
    (
      await db.prepare("SELECT id FROM categories").all<{ id: string }>()
    ).results.map((c) => c.id),
  );
  const ids = changes.flatMap((x) => (x.id ? [x.id] : []));
  const urls = changes.flatMap((x) => (x.values.url ? [x.values.url] : []));
  const marks = (values: unknown[]) =>
    values.map(() => "?").join(",") || "NULL";
  const matches = (
    await db
      .prepare(
        `SELECT id,url FROM eggs WHERE status!='deleted' AND (id IN (${marks(ids)}) OR url IN (${marks(urls)})) ORDER BY id`,
      )
      .bind(...ids, ...urls)
      .all<{ id: string; url: string }>()
  ).results;
  const existing = new Map(matches.map((r) => [r.id, r.url]));
  const byUrl = new Map(matches.map((r) => [r.url, r.id]));
  const updated = new Set<string>();
  const results: Result[] = [];
  const writes: Statement[] = [];
  const written: Result[] = [];
  // Guard the actual writes too: D1 can receive a concurrent import between
  // this preflight and the transaction. Never replace another record by URL.
  const active =
    "EXISTS (SELECT 1 FROM api_keys k JOIN user u ON u.id=k.owner WHERE k.id=? AND u.admin=1 AND u.disabled=0)";
  for (const [index, { id, values }] of changes.entries()) {
    const url = values.url as string | undefined;
    if (values.category && !categories.has(String(values.category)))
      invalid(index, "分类不存在");
    if (id) {
      if (!existing.has(id)) invalid(index, "找不到对应 ID 的鸡蛋", 404);
      if (updated.has(id)) invalid(index, "同批次重复更新同一 ID", 409);
      updated.add(id);
      const move = url && url !== existing.get(id);
      if (move && byUrl.has(url))
        invalid(index, "领取链接已被其他鸡蛋使用", 409);
      if (move) byUrl.set(url, id);
      const names = Object.keys(values);
      writes.push(
        db
          .prepare(
            `UPDATE eggs SET ${names.map((k) => k + "=?").join(",")} WHERE id=? AND status!='deleted' AND url=? AND ${active}` +
              (move
                ? " AND NOT EXISTS (SELECT 1 FROM eggs WHERE url=? AND status!='deleted' AND id<>?)"
                : ""),
          )
          .bind(
            ...Object.values(values),
            id,
            existing.get(id)!,
            key.id,
            ...(move ? [url, id] : []),
          ),
      );
      const result: Result = { index, id, action: "updated" };
      results.push(result);
      written.push(result);
    } else {
      const duplicate = byUrl.get(String(url));
      if (duplicate) {
        results.push({ index, id: duplicate, action: "skipped" });
        continue;
      }
      const newId = crypto.randomUUID();
      const row = { ...values, id: newId, created: now };
      const cols = Object.keys(row);
      writes.push(
        db
          .prepare(
            `INSERT INTO eggs (${cols.join(",")}) SELECT ${marks(cols)} WHERE ${active} AND NOT EXISTS (SELECT 1 FROM eggs WHERE url=? AND status!='deleted')`,
          )
          .bind(...Object.values(row), key.id, String(url)),
      );
      byUrl.set(String(url), newId);
      const result: Result = { index, id: newId, action: "created" };
      results.push(result);
      written.push(result);
    }
  }
  if (writes.length) {
    writes.push(
      db
        .prepare("INSERT INTO logs VALUES (?,?,?)")
        .bind(
          key.owner,
          `开放 API · ${key.name} · 提交 ${written.length} 条鸡蛋变更`,
          now,
        ),
    );
    const output = await db.batch(writes);
    written.forEach((result, i) => {
      if (!output[i].meta.changes) result.action = "conflict";
    });
  }
  return { ok: !results.some((r) => r.action === "conflict"), results };
}
openApi.post("/eggs", async (c) => {
  const item = parseChange(await c.req.json(), 0, "create");
  const response = await writeEggs(c.env.DB, c.get("key"), [item]);
  return c.json(response, response.results[0].action === "created" ? 201 : 200);
});
openApi.patch("/eggs/:id", async (c) => {
  const item = parseChange(
    await c.req.json(),
    0,
    "update",
    egg.shape.id.parse(c.req.param("id")),
  );
  return c.json(await writeEggs(c.env.DB, c.get("key"), [item]));
});
openApi.post("/eggs/batch", async (c) => {
  const data = batchSchema.safeParse(await c.req.json());
  if (!data.success)
    return c.json({ error: "请仅提交 eggs 数组，每批 1–25 条" }, 400);
  const items = data.data.eggs.map((item, i) => parseChange(item, i, "batch"));
  return c.json(await writeEggs(c.env.DB, c.get("key"), items));
});
openApi.all("*", (c) =>
  c.json({ error: "开放 API 路径或请求方法不支持" }, 404),
);

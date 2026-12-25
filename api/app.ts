import { batchLimit, batchLabels } from "../batch.ts";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { throttle } from "./rate.ts";
import { keyAdmin, openApi } from "./open.ts";
import { feed, singleEgg, adminPage, lightPage } from "./pages.ts";
import { auth } from "./auth.ts";
import {
  category,
  egg,
  settings,
  bundle,
  image,
  type Member,
} from "../model.ts";
export interface Statement {
  bind(...args: (string | number)[]): Statement;
  run(): Promise<{ meta: { changes: number } }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}
export type Env = {
  DB: {
    prepare(sql: string): Statement;
    batch(s: Statement[]): Promise<{ meta: { changes: number } }[]>;
  };
  SITE_URL: string;
  BETTER_AUTH_SECRET: string;
  ip?: string;
  WENTIAN_TOKEN?: string;
  IMAGES?: {
    put(key: string, data: ArrayBuffer, opts: object): Promise<unknown>;
    get(key: string): Promise<{ body: BodyInit } | null>;
  };
};
type AppEnv = {
  Bindings: Env;
  Variables: { member: Member; siteOrigin: string };
};
const app = new Hono<AppEnv>();
export default app;
function fail(
  message: string,
  status: 400 | 401 | 403 | 404 | 429 | 502 | 504 = 400,
): never {
  throw new HTTPException(status, { message });
}
app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status);
  if (e instanceof z.ZodError || e instanceof SyntaxError)
    return c.json({ error: "请检查必填项、链接、长度与日期格式" }, 400);
  if (String(e).includes("UNIQUE constraint"))
    return c.json({ error: "名称已经存在" }, 409);
  console.error(e.name, e.message.slice(0, 160));
  return c.json({ error: "服务器暂时不可用，请检查配置或稍后重试" }, 500);
});
app.use(
  "*",
  bodyLimit({
    maxSize: 6 * 1024 * 1024,
    onError: (c) => c.json({ error: "请求过大" }, 413),
  }),
);
app.use("*", async (c, next) => {
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Cache-Control", "private, no-store");
  await next();
});
// The versioned API requires Bearer authentication and never consumes cookies.
app.route("/api/v1", openApi);
app.use("*", async (c, next) => {
  // Use the URL routed by Workers, never Origin or forwarded host headers.
  // Bindings can be shared by concurrent requests on different hostnames.
  let siteOrigin = c.env.SITE_URL;
  if (siteOrigin === "auto") {
    const url = new URL(c.req.url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:"))
      fail("请使用 HTTPS 访问本站", 403);
    siteOrigin = url.origin;
  }
  if (c.req.method !== "GET" && c.req.header("origin") !== siteOrigin)
    fail("请求来源不匹配，请在当前域名下重新打开网站后重试", 403);
  c.set("siteOrigin", siteOrigin);
  await next();
});
const list = async (db: Env["DB"], sql: string, ...args: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...args)
      .all()
  ).results;
const visible = "e.status IN ('live','expired') AND c.hidden=0";
async function resourceBundle(db: Env["DB"]) {
  const [categories, eggs, settings] = await Promise.all([
    list(db, "SELECT * FROM categories ORDER BY position,name"),
    list(
      db,
      `SELECT e.*,coalesce(t.total,0) AS total FROM eggs e
      LEFT JOIN light_counts t ON t.egg=e.id WHERE e.status!='deleted'
      ORDER BY e.pinned DESC,e.created DESC,e.id`,
    ),
    db.prepare("SELECT * FROM settings WHERE id=1").first(),
  ]);
  return { categories, eggs, settings };
}
async function currentUser(c: Context<AppEnv>) {
  if (!c.req.header("cookie")) return null;
  const session = await auth(c.env, c.get("siteOrigin")).api.getSession({
    headers: c.req.raw.headers,
  });
  const member =
    session &&
    (await c.env.DB.prepare(
      "SELECT id,name,admin,disabled FROM user WHERE id=?",
    )
      .bind(session.user.id)
      .first<Member>());
  return member && !member.disabled ? member : null;
}
// These responses include personal progress. Keep the private, no-store headers.
app.get("/api/catalog", async (c) =>
  c.json(await feed(c.env.DB, c.req.query(), await currentUser(c))),
);
app.get("/api/catalog/:id", async (c) => {
  const row = await singleEgg(
    c.env.DB,
    c.req.param("id"),
    await currentUser(c),
  );
  if (!row) fail("鸡蛋不存在或已下架", 404);
  return c.json(row);
});
const types: Record<string, string> = {
  jpg: "image/jpeg",
  webp: "image/webp",
  png: "image/png",
  gif: "image/gif",
};
app.get("/api/image/:key", async (c) => {
  const key = c.req.param("key");
  if (!image.safeParse("/api/image/" + key).success) fail("图片不存在", 404);
  const file = await c.env.IMAGES?.get(key);
  if (!file) fail("图片不存在", 404);
  return new Response(file.body, {
    headers: {
      "content-type": types[key.split(".")[1]],
      "cache-control": "public,max-age=31536000,immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
    },
  });
});
app.post("/api/auth/:mode", async (c) => {
  const siteOrigin = c.get("siteOrigin");
  const mode = z
    .enum(["register", "login", "logout"])
    .parse(c.req.param("mode"));
  const headers = new Headers({
    "content-type": "application/json",
    origin: siteOrigin,
    cookie: c.req.header("cookie") || "",
  });
  let body = {};
  if (mode !== "logout") {
    const { name, password } = z
      .object({
        name: z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_]{3,24}$/)
          .toLowerCase(),
        password: z.string().min(10).max(128),
      })
      .parse(await c.req.json());
    await throttle(
      c.env.DB,
      "auth:" + (c.env.ip || c.req.header("cf-connecting-ip") || "local"),
      20,
    );
    // Only this server-side mapping is accessible. Users never supply an email or a role.
    body = { name, password, email: name + "@nest.invalid" };
  }
  const path = {
    login: "sign-in/email",
    register: "sign-up/email",
    logout: "sign-out",
  }[mode];
  const response = await auth(c.env, siteOrigin).handler(
    new Request(siteOrigin + "/api/auth/" + path, {
      method: "POST",
      body: JSON.stringify(body),
      headers,
    }),
  );
  if (!response.ok)
    fail(
      response.status >= 500
        ? "登录服务异常，请检查服务端配置"
        : mode === "register"
          ? "注册失败，请尝试其他用户名"
          : "用户名或密码不正确",
      400,
    );
  for (const cookie of response.headers.getSetCookie())
    c.header("Set-Cookie", cookie, { append: true });
  return c.json({ ok: true });
});
app.use("/api/*", async (c, next) => {
  const member = await currentUser(c);
  if (!member || member.disabled) {
    if (c.req.path === "/api/me") return c.json({ user: null, lights: {} });
    fail("请登录有效账号", 401);
  }
  c.set("member", member);
  if (c.req.method !== "GET") await throttle(c.env.DB, "user:" + member.id, 80);
  await next();
});
app.post("/api/password", async (c) => {
  const { currentPassword, newPassword } = z
    .object({
      currentPassword: z.string().max(128),
      newPassword: z.string().min(10).max(128),
    })
    .parse(await c.req.json());
  const uid = c.get("member").id;
  await throttle(c.env.DB, "password:" + uid, 5);
  await auth(c.env, c.get("siteOrigin"))
    .api.changePassword({
      headers: c.req.raw.headers,
      body: { currentPassword, newPassword, revokeOtherSessions: true },
    })
    .catch(() => fail("修改失败，请核对原密码"));
  await c.env.DB.prepare("DELETE FROM session WHERE userId=?").bind(uid).run();
  return c.json({ ok: true });
});
app.get("/api/me", async (c) => {
  const user = c.get("member");
  if (c.req.query("profile") === "1") return c.json({ user });
  const rows = await list(
    c.env.DB,
    "SELECT egg,created FROM lights WHERE uid=?",
    user.id,
  );
  return c.json({
    user,
    lights: Object.fromEntries(rows.map((r) => [String(r.egg), r.created])),
  });
});
app.put("/api/light/:id", async (c) => {
  const { lit } = z.object({ lit: z.boolean() }).parse(await c.req.json());
  const uid = c.get("member").id,
    id = c.req.param("id"),
    db = c.env.DB;
  if (!lit)
    await db
      .prepare("DELETE FROM lights WHERE uid=? AND egg=?")
      .bind(uid, id)
      .run();
  else {
    const result = await db
      .prepare(
        "INSERT OR IGNORE INTO lights SELECT ?,e.id,? FROM eggs e JOIN categories c ON c.id=e.category WHERE e.id=? AND c.hidden=0 AND e.status='live' AND (e.expires='' OR e.expires>=date('now','+8 hours'))",
      )
      .bind(uid, Date.now(), id)
      .run();
    if (
      !result.meta.changes &&
      !(await db
        .prepare("SELECT 1 FROM lights WHERE uid=? AND egg=?")
        .bind(uid, id)
        .first())
    )
      fail("资源已过期或下架");
  }
  return c.json({ ok: true });
});
app.post("/api/report/:id", async (c) => {
  const note = z
    .string()
    .trim()
    .max(300)
    .parse((await c.req.json()).note);
  const result = await c.env.DB.prepare(
    "INSERT INTO feedback SELECT ?,e.id,?,?,0 FROM eggs e JOIN categories c ON e.category=c.id WHERE e.id=? AND " +
      visible +
      " ON CONFLICT(uid,egg) DO UPDATE SET note=excluded.note,created=excluded.created,done=0",
  )
    .bind(c.get("member").id, note, Date.now(), c.req.param("id"))
    .run();
  if (!result.meta.changes) fail("资源不存在");
  return c.json({ ok: true });
});
app.use("/api/admin/*", async (c, next) => {
  if (!c.get("member").admin) fail("仅管理员可用", 403);
  await next();
});
app.route("/api/admin/keys", keyAdmin);
app.get("/api/admin/lights", async (c) =>
  c.json(await lightPage(c.env.DB, c.req.query())),
);
app.get("/api/admin/export/resources", async (c) => {
  c.header("Content-Disposition", 'attachment; filename="nest.json"');
  return c.json(await resourceBundle(c.env.DB));
});
app.get("/api/admin/export/lights", async (c) => {
  c.header("Content-Disposition", 'attachment; filename="lights.json"');
  return c.json(
    await list(c.env.DB, "SELECT * FROM lights ORDER BY created DESC,uid,egg"),
  );
});
app.get("/api/admin/panel", async (c) => {
  if (c.req.query("section") !== undefined)
    return c.json(await adminPage(c.env, c.req.query()));
  // Preserve the original, unpaged response for existing backup clients.
  const db = c.env.DB;
  const [base, users, lights, reports, logs] = await Promise.all([
    resourceBundle(db),
    list(
      db,
      "SELECT id,name,admin,disabled,(SELECT count(*) FROM lights WHERE uid=user.id) AS total FROM user ORDER BY createdAt DESC",
    ),
    list(db, "SELECT * FROM lights ORDER BY created DESC"),
    list(
      db,
      "SELECT f.*,u.name,e.title FROM feedback f JOIN user u ON u.id=f.uid JOIN eggs e ON e.id=f.egg ORDER BY f.done,f.created DESC",
    ),
    list(
      db,
      "SELECT u.name,l.* FROM logs l JOIN user u ON u.id=l.uid ORDER BY l.created DESC LIMIT 100",
    ),
  ]);
  return c.json({
    ...base,
    users,
    lights,
    reports,
    logs,
    stores: [
      ...(c.env.WENTIAN_TOKEN ? ["wentian"] : []),
      ...(c.env.IMAGES ? ["storage"] : []),
    ],
  });
});
// Only validated, stripped objects with known column names enter this function.
function upsert(
  db: Env["DB"],
  table: string,
  row: Record<string, string | number>,
) {
  const fields = Object.keys(row);
  return db
    .prepare(
      "INSERT INTO " +
        table +
        " (" +
        fields.join(",") +
        ") VALUES (" +
        fields.map(() => "?").join(",") +
        ") ON CONFLICT(id) DO UPDATE SET " +
        fields
          .filter((k) => k !== "id")
          .map((k) => k + "=excluded." + k)
          .join(","),
    )
    .bind(...Object.values(row));
}
const batchEggs = z.object({
  ids: egg.shape.id.array().min(1).max(batchLimit),
  action: z.union([egg.shape.status, z.enum(["pin", "unpin", "move"])]),
  category: category.shape.id.optional(),
});
app.post("/api/admin/eggs/batch", async (c) => {
  const db = c.env.DB;
  const parsed = batchEggs.safeParse(await c.req.json());
  if (!parsed.success) fail(`请选择 1 至 ${batchLimit} 颗鸡蛋和有效的操作`);
  const { ids, action, category } = parsed.data;
  const targets = [...new Set(ids)];
  let field: "status" | "pinned" | "category",
    value: string | number,
    label: string;
  if (action === "move") {
    if (!category) fail("请选择目标分类");
    const dest = await db
      .prepare("SELECT name FROM categories WHERE id=?")
      .bind(category)
      .first<{ name: string }>();
    if (!dest) fail("目标分类不存在，请刷新后重试");
    field = "category";
    value = category;
    label = "移至分类「" + dest.name + "」";
  } else {
    label = batchLabels[action];
    if (action === "pin" || action === "unpin") {
      field = "pinned";
      value = action === "pin" ? 1 : 0;
    } else {
      field = "status";
      value = action;
    }
  }
  // Bind the whole selection as one parameter, even for multiple pages.
  const [result] = await db.batch([
    db
      .prepare(
        `UPDATE eggs SET ${field}=? WHERE status!='deleted'
      AND id IN (SELECT value FROM json_each(?))`,
      )
      .bind(value, JSON.stringify(targets)),
    db
      .prepare("INSERT INTO logs VALUES(?,?,?)")
      .bind(
        c.get("member").id,
        `批量${label}（选中 ${targets.length} 颗鸡蛋）`,
        Date.now(),
      ),
  ]);
  return c.json({ processed: result.meta.changes });
});
app.post("/api/admin/save/:kind", async (c) => {
  const db = c.env.DB,
    kind = c.req.param("kind"),
    data = await c.req.json(),
    ops: Statement[] = [];
  let action = "";
  switch (kind) {
    case "eggs": {
      const row = egg.parse(data);
      ops.push(upsert(db, kind, row));
      action = "保存鸡蛋 " + row.title + " / " + row.status;
      break;
    }
    case "categories": {
      const row = category.parse(data);
      ops.push(upsert(db, kind, row));
      action = "更新分类 " + row.name;
      break;
    }
    case "settings":
      ops.push(upsert(db, kind, settings.parse(data)));
      action = "更新网站设置";
      break;
    case "users": {
      const row = z
        .object({
          id: z.string(),
          disabled: z.union([z.literal(0), z.literal(1)]),
        })
        .parse(data);
      ops.push(
        db
          .prepare("UPDATE user SET disabled=? WHERE id=? AND admin=0")
          .bind(row.disabled, row.id),
      );
      if (row.disabled)
        ops.push(
          db
            .prepare(
              "DELETE FROM session WHERE userId IN (SELECT id FROM user WHERE id=? AND admin=0)",
            )
            .bind(row.id),
        );
      action = (row.disabled ? "禁用 " : "启用 ") + row.id;
      break;
    }
    case "reports": {
      const row = z.object({ uid: z.string(), egg: z.string() }).parse(data);
      ops.push(
        db
          .prepare("UPDATE feedback SET done=1 WHERE uid=? AND egg=?")
          .bind(row.uid, row.egg),
      );
      action = "处理反馈 " + row.egg;
      break;
    }
    case "import": {
      const b = bundle.parse(data);
      for (const cat of b.categories) ops.push(upsert(db, "categories", cat));
      for (const row of b.eggs) ops.push(upsert(db, "eggs", row));
      ops.push(upsert(db, "settings", b.settings));
      action = "导入资源 " + b.eggs.length + " 条";
      break;
    }
    default:
      fail("未知操作");
  }
  ops.push(
    db
      .prepare("INSERT INTO logs VALUES(?,?,?)")
      .bind(c.get("member").id, action, Date.now()),
  );
  await db.batch(ops);
  return c.json({ ok: true });
});
app.post("/api/admin/upload/:store", async (c) => {
  const file = (await c.req.formData()).get("file");
  if (!(file instanceof File) || file.size > 5 * 1024 * 1024)
    fail("请选择不超过 5 MB 的图片");
  const data = await file.arrayBuffer(),
    sig = Array.from(new Uint8Array(data, 0, Math.min(12, file.size)))
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("");
  const ext = sig.startsWith("ffd8ff")
    ? "jpg"
    : sig.startsWith("89504e470d0a1a0a")
      ? "png"
      : sig.startsWith("47494638")
        ? "gif"
        : /^52494646........57454250/.test(sig)
          ? "webp"
          : "";
  if (!ext || file.type !== types[ext])
    fail("仅支持 PNG、JPEG、WebP、GIF 图片");
  const key = crypto.randomUUID() + "." + ext;
  if (c.req.param("store") === "wentian" && c.env.WENTIAN_TOKEN) {
    const form = new FormData();
    form.append("file", file, key);
    const signal = AbortSignal.timeout(120_000);
    try {
      const res = await fetch("https://img.wentian.de/api/v1/upload", {
        method: "POST",
        // Do not forward the bearer token on redirects. Workers supports manual mode.
        redirect: "manual",
        headers: {
          Authorization: "Bearer " + c.env.WENTIAN_TOKEN.trim(),
          Accept: "application/json",
        },
        body: form,
        signal,
      });
      if (res.status >= 300 && res.status < 400)
        fail("问天上传接口发生跳转，已停止上传，请检查图床地址", 502);
      if (res.status === 401 || res.status === 403)
        fail("问天拒绝访问，请检查 WENTIAN_TOKEN 和上传权限", 502);
      if (res.status === 429) fail("问天上传次数受限，请稍后再试", 502);
      if (res.status === 408 || res.status === 504)
        fail("问天服务响应超时，请先到图床确认图片是否已上传", 504);
      if (!res.ok)
        fail(
          `问天上传失败（HTTP ${res.status}），请稍后重试或粘贴图片直链`,
          502,
        );
      const result = await res.json();
      if (result?.status === false)
        fail("问天未接受图片，请检查令牌、图片格式和图床剩余配额", 502);
      const url = result?.data?.links?.url;
      if (!url || !image.safeParse(url).success)
        fail("问天未返回有效图片直链，请到图床检查上传记录", 502);
      return c.json({ url });
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      if (
        signal.aborted ||
        (error instanceof Error && error.name === "TimeoutError")
      )
        fail(
          "问天上传超时（120 秒），请先到图床检查上传记录，避免重复上传",
          504,
        );
      if (error instanceof SyntaxError)
        fail("问天返回的内容无法解析，请稍后重试或粘贴图片直链", 502);
      fail("连接问天图坊失败，请稍后重试或粘贴图片直链", 502);
    }
  }
  if (c.req.param("store") !== "storage" || !c.env.IMAGES)
    fail("未配置图片存储");
  await c.env.IMAGES.put(key, data, {
    httpMetadata: { contentType: file.type },
  });
  return c.json({ url: "/api/image/" + key });
});

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import app from "./app.ts";
import { local } from "./local.ts";
const { DB, IMAGES } = local("data");
const {
  BETTER_AUTH_SECRET,
  SITE_URL = "http://localhost:3000",
  WENTIAN_TOKEN,
} = process.env;
if (!BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32)
  throw Error("需要至少 32 位随机密钥 BETTER_AUTH_SECRET");
const server = new Hono();
server.use("*", async (c, next) => {
  await next();
  c.header("X-Frame-Options", "DENY");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
});
server.all("/api/*", (c) =>
  app.fetch(c.req.raw, {
    DB,
    IMAGES,
    SITE_URL,
    BETTER_AUTH_SECRET,
    WENTIAN_TOKEN,
    ip: getConnInfo(c).remote.address || "local",
  }),
);
server.use("/*", serveStatic({ root: "./dist" }));
server.get("*", serveStatic({ path: "./dist/index.html" }));
serve({ fetch: server.fetch, port: 3000 });

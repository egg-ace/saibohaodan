import { HTTPException } from "hono/http-exception";
import type { Env } from "./app.ts";

export async function throttle(db: Env["DB"], key: string, max: number) {
  const now = Date.now();
  const row = await db
    .prepare(
      "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until<? THEN 1 ELSE count+1 END,until=CASE WHEN until<? THEN excluded.until ELSE until END RETURNING count",
    )
    .bind(key, now + 60000, now, now)
    .first<{ count: number }>();
  if (!row || row.count > max)
    throw new HTTPException(429, { message: "操作太频繁，请一分钟后再试" });
  if (Math.random() < 0.02)
    await db.prepare("DELETE FROM limits WHERE until<?").bind(now).run();
}

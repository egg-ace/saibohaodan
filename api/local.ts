import { DatabaseSync } from "node:sqlite";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  existsSync,
  writeFileSync,
} from "node:fs";
import type { Env, Statement } from "./app.ts";
import { join } from "node:path";

// Only the D1 operations used by the app and Drizzle live in this adapter.
export function local(root: string) {
  mkdirSync(join(root, "images"), { recursive: true });
  const db = new DatabaseSync(join(root, "nest.sqlite"));
  db.exec(
    "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)",
  );
  for (const file of readdirSync("migrations")
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (db.prepare("SELECT name FROM local_migrations WHERE name=?").get(file))
      continue;
    db.exec("BEGIN");
    // D1 exports may omit the Wrangler migration ledger.
    const marker = (
      { "0001_nest.sql": "eggs", "0002_totals.sql": "light_counts" } as Record<
        string,
        string
      >
    )[file];
    const present =
      marker &&
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
        .get(marker);
    if (!present) db.exec(readFileSync("migrations/" + file, "utf8"));
    db.prepare("INSERT INTO local_migrations VALUES(?)").run(file);
    db.exec("COMMIT");
  }
  function prepare(sql: string, values: (string | number)[] = []) {
    const stmt = db.prepare(sql);
    return {
      bind: (...args: (string | number)[]) => prepare(sql, args),
      async raw() {
        stmt.setReturnArrays(true);
        return stmt.all(...values);
      },
      async first() {
        return stmt.get(...values) ?? null;
      },
      async all() {
        return { results: stmt.all(...values) };
      },
      execute() {
        return { meta: stmt.run(...values) };
      },
      async run() {
        return this.execute();
      },
    };
  }
  const DB = {
    prepare,
    async batch(stmts: Statement[]) {
      db.exec("BEGIN");
      try {
        const result = stmts.map((s) =>
          (s as unknown as ReturnType<typeof prepare>).execute(),
        );
        db.exec("COMMIT");
        return result;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  } as unknown as Env["DB"];
  const IMAGES = {
    async put(key: string, data: ArrayBuffer) {
      writeFileSync(join(root, "images", key), new Uint8Array(data));
    },
    async get(key: string) {
      const file = join(root, "images", key);
      return existsSync(file) ? { body: readFileSync(file) } : null;
    },
  };
  return { db, DB, IMAGES };
}

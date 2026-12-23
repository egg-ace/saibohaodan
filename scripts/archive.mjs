// Encrypted database snapshots. Images live separately (see scripts/images.mjs).
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  scryptSync,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  mkdtempSync,
  copyFileSync,
  constants,
} from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
process.umask(0o077);
const [mode, source, target = "data/nest.sqlite"] = process.argv.slice(2);
const pass = process.env.BACKUP_PASSWORD;
if (!pass || pass.length < 16)
  throw Error("请通过环境变量 BACKUP_PASSWORD 提供至少 16 位独立备份口令");
const derive = (salt) =>
  scryptSync(pass, salt, 32, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 256 * 1024 * 1024,
  });
mkdirSync("backups", { recursive: true });
const tmp = mkdtempSync("backups/run-");
const path = join(tmp, "snapshot");
try {
  if (mode === "backup") {
    const d1 = source === "--d1" || source === "--local-d1";
    if (d1)
      execFileSync(
        "node_modules/.bin/wrangler",
        [
          "d1",
          "export",
          "nest",
          source === "--d1" ? "--remote" : "--local",
          "--output=" + path,
        ],
        { stdio: "inherit" },
      );
    else {
      const db = new DatabaseSync(source || "data/nest.sqlite", {
        readOnly: true,
      });
      db.prepare("VACUUM INTO ?").run(path);
      db.close();
    }
    const salt = randomBytes(16),
      iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", derive(salt), iv);
    const body = Buffer.concat([
      cipher.update(readFileSync(path)),
      cipher.final(),
    ]);
    const name = "backups/" + Date.now() + ".nest";
    writeFileSync(name, Buffer.concat([salt, iv, cipher.getAuthTag(), body]), {
      flag: "wx",
    });
    console.log(name);
  } else if (mode === "restore") {
    if (!source || existsSync(target))
      throw Error("请指定备份文件和一个不存在的目标数据库路径");
    const file = readFileSync(source);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      derive(file.subarray(0, 16)),
      file.subarray(16, 28),
    );
    decipher.setAuthTag(file.subarray(28, 44));
    const body = Buffer.concat([
      decipher.update(file.subarray(44)),
      decipher.final(),
    ]);
    mkdirSync("data", { recursive: true });
    const binary = body.subarray(0, 15).toString() === "SQLite format 3";
    if (binary) writeFileSync(path, body);
    const db = new DatabaseSync(path);
    if (!binary) db.exec("PRAGMA foreign_keys=OFF;\n" + body.toString());
    if (
      db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").all().length
    )
      throw Error("备份校验未通过");
    for (const table of [
      "user",
      "eggs",
      "lights",
      "account",
      "settings",
      "categories",
    ])
      console.log(
        table,
        db.prepare("SELECT count(*) AS n FROM " + table).get().n,
      );
    db.exec(
      "DELETE FROM session;DELETE FROM verification;DELETE FROM limits;PRAGMA journal_mode=DELETE;",
    );
    db.close();
    copyFileSync(path, target, constants.COPYFILE_EXCL);
    console.log("已恢复到", target);
  } else throw Error("使用 backup 或 restore");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

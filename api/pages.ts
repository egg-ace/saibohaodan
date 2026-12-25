import { z } from "zod";
import type { Env } from "./app.ts";
import type { Member } from "../model.ts";

type DB = Env["DB"];
type Query = Record<string, string>;
const params = z.object({
  page: z.coerce.number().int().positive().max(2147483647).default(1),
  size: z.coerce.number().int().min(1).max(100).optional(),
  q: z.string().trim().max(300).default(""),
});
export function pageInfo(query: Query, total: number, defaultSize = 20) {
  const { page: requested, size = defaultSize } = params.parse(query);
  const pages = Math.max(1, Math.ceil(total / size));
  return { page: Math.min(requested, pages), size, total, pages };
}
async function rows(db: DB, sql: string, values: (string | number)[] = []) {
  return (
    await db
      .prepare(sql)
      .bind(...values)
      .all()
  ).results;
}
async function slice(
  db: DB,
  query: Query,
  sql: string,
  order: string,
  args: string[],
  defaultSize = 20,
  total?: number,
) {
  if (total === undefined)
    total = (await db
      .prepare("SELECT count(*) AS n FROM (" + sql + ")")
      .bind(...args)
      .first<{ n: number }>())!.n;
  const info = pageInfo(query, total, defaultSize);
  const items = await rows(
    db,
    sql + " ORDER BY " + order + " LIMIT ? OFFSET ?",
    [...args, info.size, (info.page - 1) * info.size],
  );
  return { items, info };
}
const eggColumns = "e.*,coalesce(t.total,0) AS total";
const eggTables = "eggs e LEFT JOIN light_counts t ON t.egg=e.id";
const visible = "e.status IN ('live','expired') AND c.hidden=0";
const feedSql = `SELECT ${eggColumns},l.created AS litAt FROM ${eggTables}
 JOIN categories c ON c.id=e.category LEFT JOIN lights l ON l.egg=e.id AND l.uid=? WHERE ${visible}`;
const byDate = "e.pinned DESC,e.created DESC,e.id";
const searchEgg =
  "instr(lower(e.title||' '||e.summary||' '||e.tags||' '||e.details),lower(?))>0";
export async function singleEgg(db: DB, id: string, user: Member | null) {
  return db
    .prepare(feedSql + " AND e.id=?")
    .bind(user?.id || "", id)
    .first();
}
export async function feed(db: DB, query: Query, user: Member | null) {
  const { q, category, sort, mine } = params
    .extend({
      category: z.string().max(64).default(""),
      sort: z.enum(["new", "hot", "valid", "expired", "unlit"]).default("new"),
      mine: z.enum(["0", "1"]).default("0"),
    })
    .parse(query);
  const uid = user?.id || "";
  const args = [uid];
  let sql = feedSql;
  if (category) {
    sql += " AND e.category=?";
    args.push(category);
  }
  if (q) {
    sql += " AND " + searchEgg;
    args.push(q);
  }
  if (mine === "1") sql += " AND l.created IS NOT NULL";
  if (sort === "unlit") sql += " AND l.created IS NULL";
  const expired =
    "(e.status='expired' OR (e.expires!='' AND e.expires<date('now','+8 hours')))";
  if (sort === "expired") sql += " AND " + expired;
  if (sort === "valid") sql += " AND NOT " + expired;
  const order =
    sort === "hot"
      ? "coalesce(t.total,0) DESC," + byDate
      : mine === "1"
        ? "l.created DESC," + byDate
        : byDate;
  const [categories, settings] = await Promise.all([
    rows(
      db,
      `SELECT c.*, count(e.id) AS total,count(l.created) AS lit FROM categories c
      LEFT JOIN eggs e ON e.category=c.id AND e.status IN ('live','expired')
      LEFT JOIN lights l ON l.egg=e.id AND l.uid=?
      WHERE c.hidden=0 GROUP BY c.id ORDER BY c.position,c.name`,
      [uid],
    ),
    db.prepare("SELECT * FROM settings WHERE id=1").first(),
  ]);
  // Reuse category totals for unfiltered pages instead of scanning the catalog twice.
  let total: number | undefined;
  if (!q && (sort === "new" || sort === "hot" || sort === "unlit")) {
    total = categories.reduce((n, c) => {
      if (category && c.id !== category) return n;
      if (sort === "unlit")
        return n + (mine === "1" ? 0 : Number(c.total) - Number(c.lit));
      return n + Number(mine === "1" ? c.lit : c.total);
    }, 0);
  }
  const { items: eggs, info } = await slice(
    db,
    query,
    sql,
    order,
    args,
    12,
    total,
  );
  return { categories, settings, eggs, info, user };
}

const sections = {
  eggs: [
    `SELECT ${eggColumns} FROM ${eggTables} WHERE e.status!='deleted'`,
    byDate,
    searchEgg,
  ],
  categories: [
    "SELECT * FROM categories WHERE 1",
    "position,name",
    "instr(lower(name),lower(?))>0",
  ],
  users: [
    "SELECT id,name,admin,disabled,(SELECT count(*) FROM lights WHERE uid=user.id) AS total FROM user WHERE 1",
    "createdAt DESC,id",
    "instr(lower(name),lower(?))>0",
  ],
  reports: [
    "SELECT f.*,u.name,e.title FROM feedback f JOIN user u ON u.id=f.uid JOIN eggs e ON e.id=f.egg WHERE 1",
    "f.done,f.created DESC,f.uid,f.egg",
    "instr(lower(u.name||' '||e.title||' '||f.note),lower(?))>0",
  ],
  logs: [
    "SELECT u.name,l.* FROM logs l JOIN user u ON u.id=l.uid WHERE 1",
    "l.created DESC,l.rowid DESC",
    "instr(lower(u.name||' '||l.action),lower(?))>0",
  ],
};
export async function adminPage(env: Env, query: Query) {
  const { DB: db } = env;
  const { section, q } = params
    .extend({
      section: z.enum([
        "eggs",
        "categories",
        "users",
        "reports",
        "logs",
        "backup",
        "settings",
        "keys",
      ]),
    })
    .parse(query);
  const [stats, options, settings] = await Promise.all([
    db
      .prepare(
        `SELECT (SELECT count(*) FROM user) users,
      (SELECT count(*) FROM eggs WHERE status!='deleted') eggs,
      (SELECT count(*) FROM lights) lights,
      (SELECT count(*) FROM feedback WHERE done=0) pending,
      (SELECT count(*) FROM categories) categories`,
      )
      .first<{
        users: number;
        eggs: number;
        lights: number;
        pending: number;
        categories: number;
      }>(),
    section === "eggs"
      ? rows(db, "SELECT * FROM categories ORDER BY position,name")
      : [],
    db.prepare("SELECT * FROM settings WHERE id=1").first(),
  ]);
  const result = {
    section,
    stats,
    settings,
    eggs: [],
    categories: options,
    users: [],
    logs: [],
    reports: [],
    lights: [],
    stores: [
      ...(env.WENTIAN_TOKEN ? ["wentian"] : []),
      ...(env.IMAGES ? ["storage"] : []),
    ],
    info: pageInfo(query, 0),
  };
  if (section === "backup" || section === "settings" || section === "keys")
    return result;
  const [from, order, filter] = sections[section];
  const known =
    section === "eggs" || section === "categories" || section === "users"
      ? stats?.[section]
      : undefined;
  const { items, info } = await slice(
    db,
    query,
    from + (q ? " AND " + filter : ""),
    order,
    q ? [q] : [],
    20,
    q ? undefined : known,
  );
  return { ...result, [section]: items, info };
}
export async function lightPage(db: DB, query: Query) {
  const uid = z.string().min(1).max(128).parse(query.uid);
  const { items: lights, info } = await slice(
    db,
    query,
    `SELECT l.egg,l.created,
    CASE WHEN e.status!='deleted' THEN e.title ELSE '已删除' END AS title
    FROM lights l JOIN eggs e ON e.id=l.egg WHERE l.uid=?`,
    "l.created DESC,l.egg",
    [uid],
    10,
  );
  return { lights, info };
}

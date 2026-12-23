import { useState, useEffect } from "react";
import { api, Picture, Modal, LinkOut } from "./ui.tsx";
import type { Panel } from "../model.ts";
const sections = {
  eggs: "鸡蛋",
  categories: "分类",
  reports: "失效反馈",
  users: "用户",
  settings: "网站设置",
  backup: "导入导出",
  logs: "操作日志",
};
const states = {
  draft: "草稿",
  live: "已发布",
  expired: "已过期",
  hidden: "已下架",
  deleted: "已删除",
};
const fields = {
  title: "鸡蛋名称",
  summary: "资源简介",
  url: "领取链接",
  article: "公众号文章链接",
  tags: "标签（用空格分隔）",
  quota: "免费额度",
  requirements: "领取条件",
  card: "是否需要信用卡",
  region: "地区限制",
  expires: "有效期至（北京时间）",
};
type Tab = keyof typeof sections;
type Row = Record<string, any>;
function download(name: string, obj: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }),
  );
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function Upload({
  field,
  title,
  value,
  stores,
  set,
  fail,
}: {
  field: string;
  title: string;
  value: string;
  stores: string[];
  set: (busy: boolean) => void;
  fail: (msg: string) => void;
}) {
  const [src, url] = useState(value || ""),
    [loading, lock] = useState(false);
  async function upload(store: string, file: File) {
    set(true);
    lock(true);
    fail("");
    try {
      const form = new FormData();
      form.set("file", file);
      url((await api("admin/upload/" + store, form)).url);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
      lock(false);
    }
  }
  return (
    <div className="stack">
      <label>
        {title}
        <input
          name={field}
          value={src}
          placeholder="粘贴 HTTPS 图片直链"
          onChange={(e) => url(e.target.value)}
        />
      </label>
      <div className="flex gap-3 items-center flex-wrap">
        <LinkOut url="https://img.wentian.de/">打开问天图坊 ↗</LinkOut>
        {stores.map((s) => (
          <label className="muted" key={s}>
            {loading
              ? "上传中…"
              : s === "wentian"
                ? "上传到问天"
                : "上传到站内存储"}
            <input
              hidden
              disabled={loading}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(s, f);
                e.target.value = "";
              }}
            />
          </label>
        ))}
        {src.match(/^(https:\/\/|\/api\/image\/)/) && (
          <div className="icon">
            <Picture src={src} key={src} fallback="失败" />
          </div>
        )}
      </div>
    </div>
  );
}
export default function Admin({
  refresh,
  say,
}: {
  refresh: () => Promise<void>;
  say: (s: string) => void;
}) {
  const [data, set] = useState<Panel>(),
    [tab, choose] = useState<Tab>("eggs"),
    [row, edit] = useState<Row | null>(null),
    [error, warn] = useState(""),
    [busy, lock] = useState(false),
    [who, inspect] = useState("");
  async function load() {
    try {
      set(await api("admin/panel"));
    } catch (e) {
      warn((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function save(kind: string, body: unknown) {
    if (busy) return;
    lock(true);
    warn("");
    try {
      await api("admin/save/" + kind, body);
      edit(null);
      await Promise.all([load(), refresh()]);
      say("保存成功");
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (!data) return <p>{error || "正在打开后台…"}</p>;
  const { eggs, users, lights, reports, categories, settings, stores, logs } =
    data;
  const uploadProps = { stores, set: lock, fail: warn };
  return (
    <section className="admin">
      <h2>窝主管理台</h2>
      <div className="stats flex-wrap">
        {users.length} 个用户 <em />
        {eggs.length} 颗鸡蛋 <em />
        {lights.length} 次点亮 <em />
        {reports.filter((r) => !r.done).length} 条待处理
      </div>
      <div className="cats my-6">
        {(Object.keys(sections) as Tab[]).map((k) => (
          <button
            key={k}
            className={tab === k ? "active" : ""}
            onClick={() => {
              choose(k);
              warn("");
            }}
          >
            {sections[k]}
          </button>
        ))}
      </div>
      <section className="box stack">
        {tab === "eggs" && (
          <>
            <button
              className="primary self-start"
              onClick={() => edit({ status: "draft" })}
            >
              ＋ 新增鸡蛋
            </button>
            {eggs.map((e) => (
              <div className="line" key={e.id}>
                <strong>{e.title}</strong>
                <small>
                  {states[e.status]} · {e.total} 人点亮
                </small>
                <button onClick={() => edit(e)}>编辑</button>
                <button
                  onClick={() =>
                    save(tab, {
                      ...e,
                      status: e.status === "live" ? "expired" : "live",
                    })
                  }
                >
                  {e.status === "live" ? "标记失效" : "发布"}
                </button>
                <button
                  onClick={() =>
                    confirm("删除该鸡蛋？历史记录仍保留在数据库中。") &&
                    save(tab, { ...e, status: "deleted" })
                  }
                >
                  删除
                </button>
              </div>
            ))}
          </>
        )}
        {tab === "categories" && (
          <>
            <button
              className="primary self-start"
              onClick={() => edit({ position: categories.length + 1 })}
            >
              ＋ 添加分类
            </button>
            {categories.map((c) => (
              <div key={c.id} className="line">
                <strong>
                  {c.position}　{c.name}
                </strong>
                <small>{c.hidden ? "已隐藏" : "显示中"}</small>
                <button onClick={() => edit(c)}>编辑</button>
              </div>
            ))}
          </>
        )}
        {tab === "settings" && (
          <>
            <h3>{settings.title}</h3>
            <p>{settings.notice || "尚未配置公告"}</p>
            <button className="primary" onClick={() => edit(settings)}>
              修改网站设置
            </button>
          </>
        )}
        {tab === "users" &&
          users.map((u) => (
            <div key={u.id} className="line">
              <strong>
                {u.name} {u.admin ? "· 管理员" : ""}
              </strong>
              <button onClick={() => inspect(u.id)}>点亮 {u.total} 颗</button>
              {!u.admin && (
                <button
                  onClick={() =>
                    confirm("确认调整账号状态？") &&
                    save(tab, { id: u.id, disabled: u.disabled ? 0 : 1 })
                  }
                >
                  {u.disabled ? "启用" : "禁用"}
                </button>
              )}
            </div>
          ))}
        {who && (
          <Modal title="点亮记录" close={() => inspect("")}>
            {lights
              .filter((l) => l.uid === who)
              .map((l) => (
                <p key={l.egg}>
                  {eggs.find((e) => e.id === l.egg)?.title || "已删除"} ·{" "}
                  {new Date(l.created).toLocaleString()}
                </p>
              ))}
          </Modal>
        )}
        {tab === "reports" &&
          (reports.length
            ? reports.map((r) => (
                <div key={r.egg + r.uid} className="line">
                  <strong>
                    {r.title} · {r.name}
                    <p>{r.note}</p>
                  </strong>
                  {r.done ? (
                    "已处理"
                  ) : (
                    <button onClick={() => save(tab, r)}>完成处理</button>
                  )}
                </div>
              ))
            : "暂无反馈")}
        {tab === "logs" &&
          logs.map((l, i) => (
            <div className="line" key={i}>
              <strong>
                {l.name} · {l.action}
              </strong>
              <small>{new Date(l.created).toLocaleString()}</small>
            </div>
          ))}
        {tab === "backup" && (
          <>
            <h3>资源备份</h3>
            <p>
              资源包包含分类、全部未删除鸡蛋及网站设置。图片保留地址，原文件请单独备份。导入按
              ID 合并并覆盖同名 ID 的记录。
            </p>
            <button
              className="muted"
              onClick={() => download("nest", { eggs, categories, settings })}
            >
              导出资源包
            </button>
            <button
              className="muted"
              onClick={() => download("lights", lights)}
            >
              导出点亮记录（含用户 ID，请妥善保存）
            </button>
            <label>
              导入资源包
              <input
                type="file"
                accept=".json"
                onChange={async (ev) => {
                  const file = ev.target.files?.[0];
                  ev.target.value = "";
                  if (file && confirm("已备份当前资源并确认合并？"))
                    try {
                      await save("import", JSON.parse(await file.text()));
                    } catch {
                      warn("无效的 JSON 文件");
                    }
                }}
              />
            </label>
          </>
        )}
        {!row && error && <p className="red">{error}</p>}
      </section>
      {row && (
        <Modal
          close={() => {
            if (!busy) {
              edit(null);
              warn("");
            }
          }}
          title={sections[tab] + "管理"}
        >
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              const values: Row = Object.fromEntries(
                new FormData(ev.currentTarget),
              );
              if (tab === "categories") {
                values.position = Number(values.position);
                values.hidden = +!!values.hidden;
              }
              if (tab === "eggs") {
                values.pinned = +!!values.pinned;
                values.created = row.created || Date.now();
              }
              void save(tab, { id: row.id || crypto.randomUUID(), ...values });
            }}
          >
            {tab === "eggs" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    所属分类
                    <select
                      required
                      name="category"
                      defaultValue={row.category}
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.hidden ? "（隐藏）" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    状态
                    <select name="status" defaultValue={row.status}>
                      {Object.entries(states)
                        .slice(0, 4)
                        .map(([key, v]) => (
                          <option key={key} value={key}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                {Object.entries(fields).map(([k, v]) => (
                  <label key={k}>
                    {v}
                    {["title", "summary", "url"].includes(k) ? " *" : ""}
                    <input
                      name={k}
                      defaultValue={row[k]}
                      required={["title", "summary", "url"].includes(k)}
                      type={
                        k === "expires"
                          ? "date"
                          : ["url", "article"].includes(k)
                            ? "url"
                            : "text"
                      }
                    />
                  </label>
                ))}
                <label>
                  详细介绍
                  <textarea
                    rows={4}
                    name="details"
                    defaultValue={row.details}
                  />
                </label>
                <Upload
                  field="image"
                  value={row.image}
                  title="封面或图标"
                  {...uploadProps}
                />
                <label>
                  <input
                    type="checkbox"
                    name="pinned"
                    defaultChecked={!!row.pinned}
                  />{" "}
                  首页置顶
                </label>
              </>
            )}
            {tab === "categories" && (
              <>
                <label>
                  分类名称
                  <input
                    name="name"
                    required
                    maxLength={24}
                    defaultValue={row.name}
                  />
                </label>
                <label>
                  排序（小的在前）
                  <input
                    name="position"
                    type="number"
                    required
                    min={0}
                    max={9999}
                    defaultValue={row.position}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="hidden"
                    defaultChecked={!!row.hidden}
                  />{" "}
                  隐藏分类和所属资源
                </label>
              </>
            )}
            {tab === "settings" && (
              <>
                <label>
                  网站名称
                  <input name="title" required defaultValue={row.title} />
                </label>
                <label>
                  公告
                  <textarea name="notice" defaultValue={row.notice} />
                </label>
                <Upload
                  title="公众号二维码"
                  field="qr"
                  value={row.qr}
                  {...uploadProps}
                />
                <Upload
                  title="网站 Logo"
                  field="logo"
                  value={row.logo}
                  {...uploadProps}
                />
              </>
            )}
            {error && <p className="red">{error}</p>}
            <button disabled={busy} className="primary">
              保存
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}

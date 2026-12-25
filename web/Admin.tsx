import { batchLimit, batchLabels } from "../batch.ts";
import { useState, useEffect, useRef } from "react";
import { api, Picture, Modal, LinkOut, Pager } from "./ui.tsx";
import ApiKeys from "./ApiKeys.tsx";
import type { Panel, PanelPage, PageInfo } from "../model.ts";
const sections = {
  eggs: "鸡蛋",
  categories: "分类",
  reports: "失效反馈",
  users: "用户",
  settings: "网站设置",
  backup: "导入导出",
  keys: "开放 API",
  logs: "操作日志",
};
const states = {
  draft: "草稿",
  live: "已发布",
  expired: "已过期",
  hidden: "已下架",
  deleted: "已删除",
};
const eggSections = ["基本信息", "领取条件", "封面与详情"];
type Tab = keyof typeof sections;
type Row = Record<string, any>;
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
    [uploading, setUploading] = useState("");
  async function upload(store: string, file: File) {
    set(true);
    setUploading(store);
    fail("");
    try {
      const form = new FormData();
      form.set("file", file);
      url((await api("admin/upload/" + store, form)).url);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
      setUploading("");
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
            {uploading === s
              ? s === "wentian"
                ? "上传中，最长 2 分钟…"
                : "上传中…"
              : s === "wentian"
                ? "上传到问天"
                : "上传到站内存储"}
            <input
              hidden
              disabled={!!uploading}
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
function EggEditor({
  row,
  categories,
  uploadProps,
  busy,
  error,
  close,
  save,
}: {
  row: Row;
  categories: Panel["categories"];
  uploadProps: Pick<
    React.ComponentProps<typeof Upload>,
    "stores" | "set" | "fail"
  >;
  busy: boolean;
  error: string;
  close: () => void;
  save: (data: Row) => void;
}) {
  const [section, select] = useState(0);
  const fieldsRef = useRef<HTMLDivElement>(null);
  function showSection(index: number) {
    select(index);
    fieldsRef.current?.scrollTo(0, 0);
  }
  const [status, setStatus] = useState<keyof typeof states>(row.status);
  const field = (
    name: string,
    label: string,
    placeholder: string,
    type = "text",
    required = false,
  ) => (
    <label>
      {label}
      {required && <span className="required"> *</span>}
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={row[name]}
        placeholder={placeholder}
        maxLength={name === "title" ? 80 : type === "url" ? 2048 : 300}
        pattern={
          type === "url" ? "https?://.+" : required ? ".*\\S.*" : undefined
        }
        title={
          type === "url"
            ? "请填写以 https:// 或 http:// 开头的完整链接"
            : undefined
        }
      />
    </label>
  );
  const form = (
    <form
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        if (busy) return;
        const form = ev.currentTarget;
        // Reveal the first invalid field before asking the browser to focus it.
        const invalid = form.querySelector<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >(":invalid");
        if (invalid) {
          const target =
            invalid.closest<HTMLElement>("[data-section]")?.dataset.section;
          if (target !== undefined) showSection(Number(target));
          requestAnimationFrame(() => {
            invalid.focus();
            invalid.reportValidity();
          });
          return;
        }
        const values = new FormData(form);
        save({
          ...Object.fromEntries(values),
          id: row.id || crypto.randomUUID(),
          created: row.created || Date.now(),
          pinned: Number(values.has("pinned")),
        });
      }}
    >
      <div className="editor-switch" role="group" aria-label="鸡蛋信息分组">
        {eggSections.map((label, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={section === index}
            onClick={() => showSection(index)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="editor-fields" ref={fieldsRef}>
        <section data-section="0" hidden={section !== 0}>
          {field("title", "鸡蛋名称", "例如，免费云开发环境", "text", true)}
          <label>
            所属分类
            <select required name="category" defaultValue={row.category}>
              {categories.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                  {c.hidden ? "（隐藏）" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="wide">
            资源简介<span className="required"> *</span>
            <textarea
              name="summary"
              required
              rows={2}
              maxLength={300}
              defaultValue={row.summary}
              placeholder="用一两句话说明能领到什么"
              onChange={(e) =>
                e.target.setCustomValidity(
                  e.target.value.trim() ? "" : "请填写资源简介",
                )
              }
            />
          </label>
          {field("url", "领取链接", "https://", "url", true)}
          {field(
            "article",
            "公众号文章链接",
            "https://mp.weixin.qq.com/…",
            "url",
          )}
        </section>
        <section data-section="1" hidden={section !== 1}>
          {field("quota", "免费额度", "例如，每月 100 次")}
          {field("expires", "有效期至（北京时间）", "", "date")}
          {field("card", "是否需要信用卡", "例如，无需绑卡")}
          {field("region", "地区限制", "例如，不限地区")}
          <label className="wide">
            领取条件
            <textarea
              rows={2}
              name="requirements"
              defaultValue={row.requirements}
              maxLength={300}
              placeholder="例如，仅限新用户，每人可领一次"
            />
          </label>
        </section>
        <section data-section="2" hidden={section !== 2}>
          <div>
            <Upload
              field="image"
              value={row.image}
              title="封面或图标"
              {...uploadProps}
            />
          </div>
          {field("tags", "标签", "多个标签用空格分隔")}
          <label className="wide">
            详细介绍
            <textarea
              rows={4}
              name="details"
              maxLength={10000}
              defaultValue={row.details}
              placeholder="补充领取步骤、使用说明或注意事项"
            />
          </label>
        </section>
      </div>
      <div className="editor-options">
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
        <div className="editor-actions">
          <label className="status-select">
            <span>状态</span>
            <select
              name="status"
              aria-label="状态"
              value={status}
              onChange={(e) => setStatus(e.target.value as keyof typeof states)}
            >
              {Object.entries(states)
                .filter(([key]) => key !== "deleted")
                .map(([key, v]) => (
                  <option key={key} value={key}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              name="pinned"
              defaultChecked={!!row.pinned}
            />
            首页置顶
          </label>
          <button disabled={busy} className="primary" type="submit">
            {status === "draft"
              ? "保存草稿"
              : status === "live" && row.status !== "live"
                ? "发布鸡蛋"
                : "保存修改"}
          </button>
        </div>
      </div>
    </form>
  );
  return (
    <Modal
      className="egg-editor"
      title={row.id ? "编辑鸡蛋" : "新增鸡蛋"}
      close={close}
    >
      {form}
    </Modal>
  );
}
function LightHistory({ uid, close }: { uid: string; close: () => void }) {
  const [page, setPage] = useState(1),
    [size, setSize] = useState(10);
  const [data, set] = useState<{
      info: PageInfo;
      lights: { egg: string; title: string; created: number }[];
    }>(),
    [error, warn] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      uid,
      page: String(page),
      size: String(size),
    });
    warn("");
    api("admin/lights?" + params, undefined, "GET", controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) set(d);
      })
      .catch((e) => {
        if (!controller.signal.aborted) warn(e.message);
      });
    return () => controller.abort();
  }, [uid, page, size]);
  return (
    <Modal title="点亮记录" close={close}>
      {error ? (
        <p className="red">{error}</p>
      ) : !data ? (
        "正在加载…"
      ) : (
        <>
          {!data.lights.length && <p>暂无点亮记录</p>}
          {data.lights.map((l) => (
            <p className="py-1" key={l.egg}>
              {l.title} · {new Date(l.created).toLocaleString()}
            </p>
          ))}
          <Pager
            label="点亮记录分页"
            sizes={[10, 20, 50]}
            info={data.info}
            onChange={(p, n) => {
              setPage(p);
              setSize(n);
            }}
          />
        </>
      )}
    </Modal>
  );
}
function EggList({
  eggs,
  categories,
  disabled,
  edit,
  save,
  lock,
  done,
}: {
  eggs: Panel["eggs"];
  categories: Panel["categories"];
  disabled: boolean;
  edit: (row: Row) => void;
  save: (row: Row) => void;
  lock: (busy: boolean) => void;
  done: (message: string) => void;
}) {
  const [selected, select] = useState(new Set<string>());
  const [choice, choose] = useState("");
  const [error, warn] = useState("");
  const count = selected.size;
  const here = eggs.filter((e) => selected.has(e.id)).length;
  const elsewhere = count - here;
  const names = new Map(categories.map((c) => [c.id, c.name]));
  function change(ids: string[], checked: boolean) {
    const next = new Set(selected);
    for (const id of ids) checked ? next.add(id) : next.delete(id);
    if (next.size > batchLimit) {
      warn(`每次最多处理 ${batchLimit} 颗鸡蛋，请先处理已选项。`);
      return;
    }
    warn("");
    select(next);
    if (!next.size) choose("");
  }
  async function apply() {
    if (disabled || !choice || !count) return;
    const [action, category] = choice.split(":");
    const label = category
      ? "移至分类「" + names.get(category) + "」"
      : batchLabels[action as keyof typeof batchLabels];
    const pages = elsewhere ? `，其他页 ${elsewhere} 颗` : "";
    const note =
      action === "deleted"
        ? "\n删除后无法在后台恢复，历史点亮记录会保留。"
        : "";
    if (
      !confirm(
        `确认对选中的 ${count} 颗鸡蛋执行「${label}」？\n本页 ${here} 颗${pages}。${note}`,
      )
    )
      return;
    lock(true);
    warn("");
    try {
      const { processed } = await api<{ processed: number }>(
        "admin/eggs/batch",
        { ids: [...selected], action, category },
      );
      select(new Set());
      choose("");
      done(
        `已处理 ${processed} 颗鸡蛋` +
          (processed < count
            ? `，另有 ${count - processed} 颗已删除或不存在`
            : ""),
      );
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      {(eggs.length > 0 || count > 0) && (
        <div className="batch-bar">
          <label className="egg-check">
            <input
              type="checkbox"
              checked={here > 0 && here === eggs.length}
              ref={(el) => {
                if (el) el.indeterminate = here > 0 && here < eggs.length;
              }}
              disabled={disabled || !eggs.length}
              onChange={(ev) =>
                change(
                  eggs.map((e) => e.id),
                  ev.target.checked,
                )
              }
            />
            全选本页
          </label>
          {count > 0 ? (
            <>
              <span aria-live="polite">已选 {count} 颗</span>
              <button
                disabled={disabled}
                onClick={() => change([...selected], false)}
              >
                清空选择
              </button>
              <div className="batch-controls">
                <select
                  aria-label="批量操作"
                  value={choice}
                  disabled={disabled}
                  onChange={(ev) => choose(ev.target.value)}
                >
                  <option value="" disabled>
                    批量操作
                  </option>
                  {Object.entries(batchLabels)
                    .filter(([key]) => key !== "deleted")
                    .map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  <optgroup label="更改分类">
                    {categories.map((c) => (
                      <option key={c.id} value={"move:" + c.id}>
                        移至「{c.name}」{c.hidden ? "（隐藏）" : ""}
                      </option>
                    ))}
                  </optgroup>
                  <option value="deleted">删除</option>
                </select>
                <button
                  className={choice === "deleted" ? "muted red" : "primary"}
                  disabled={disabled || !choice}
                  onClick={apply}
                >
                  {choice === "deleted" ? "确认删除" : "执行"}
                </button>
              </div>
            </>
          ) : (
            <small>可跨页多选</small>
          )}
          {error && (
            <p className="red" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      {eggs.map((e) => (
        <div className="line egg-row" key={e.id}>
          <label className="egg-check">
            <input
              type="checkbox"
              disabled={disabled}
              checked={selected.has(e.id)}
              onChange={(ev) => change([e.id], ev.target.checked)}
            />
            <strong>{e.title}</strong>
          </label>
          <small>
            {e.pinned ? "置顶 · " : ""}
            {names.get(e.category)} · {states[e.status]} · {e.total} 人点亮
          </small>
          {!count && (
            <div className="flex gap-4">
              <button disabled={disabled} onClick={() => edit(e)}>
                编辑
              </button>
              <button
                disabled={disabled}
                onClick={() =>
                  save({
                    ...e,
                    status: e.status === "live" ? "expired" : "live",
                  })
                }
              >
                {e.status === "live" ? "标记失效" : "发布"}
              </button>
              <button
                disabled={disabled}
                onClick={() =>
                  confirm("删除该鸡蛋？历史记录仍保留在数据库中。") &&
                  save({ ...e, status: "deleted" })
                }
              >
                删除
              </button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
export default function Admin({
  refresh,
  say,
}: {
  refresh: () => void;
  say: (s: string) => void;
}) {
  const importInput = useRef<HTMLInputElement>(null);
  const selectedTab = useRef<HTMLButtonElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const lastQuery = useRef("");
  const [q, search] = useState(""),
    [page, setPage] = useState(1),
    [size, setSize] = useState(20),
    [revision, reload] = useState(0),
    [loading, wait] = useState(false);
  const [data, set] = useState<PanelPage>(),
    [tab, choose] = useState<Tab>("eggs"),
    [row, edit] = useState<Row | null>(null),
    [error, warn] = useState(""),
    [busy, lock] = useState(false),
    [creatingKey, setCreatingKey] = useState(false),
    [who, inspect] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    wait(true);
    const timer = window.setTimeout(
      async () => {
        lastQuery.current = q;
        const params = new URLSearchParams({
          section: tab,
          q,
          page: String(page),
          size: String(size),
        });
        try {
          const d = await api<PanelPage>(
            "admin/panel?" + params,
            undefined,
            "GET",
            signal,
          );
          if (!signal.aborted) {
            warn("");
            set(d);
            setPage(d.info.page);
          }
        } catch (e) {
          if (!signal.aborted) warn((e as Error).message);
        } finally {
          if (!signal.aborted) wait(false);
        }
      },
      q && lastQuery.current !== q ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tab, page, size, q, revision]);
  useEffect(() => {
    selectedTab.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [tab]);
  async function save(kind: string, body: unknown) {
    if (busy) return;
    lock(true);
    warn("");
    try {
      await api("admin/save/" + kind, body);
      edit(null);
      if (kind === "eggs" && row && !row.id) {
        setPage(1);
        search("");
      }
      reload((n) => n + 1);
      refresh();
      say("保存成功");
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function closeEditor() {
    if (!busy) {
      edit(null);
      warn("");
    }
  }
  if (!data)
    return error ? (
      <p>
        {error}{" "}
        <button
          onClick={() => {
            warn("");
            reload((n) => n + 1);
          }}
        >
          重试
        </button>
      </p>
    ) : (
      <p>正在打开后台…</p>
    );
  const {
    eggs,
    users,
    stats,
    info,
    reports,
    categories,
    settings,
    stores,
    logs,
  } = data;
  const uploadProps = { stores, set: lock, fail: warn };
  const paged = ["eggs", "categories", "users", "reports", "logs"].includes(
    tab,
  );
  const ready = data.section === tab;
  return (
    <section className="admin">
      <h2>窝主管理台</h2>
      <div className="stats flex-wrap">
        {stats.users} 个用户 <em />
        {stats.eggs} 颗鸡蛋 <em />
        {stats.lights} 次点亮 <em />
        {stats.pending} 条待处理
      </div>
      <div className="admin-toolbar" ref={top}>
        <div className="cats">
          {(Object.keys(sections) as Tab[]).map((k) => (
            <button
              key={k}
              ref={tab === k ? selectedTab : undefined}
              disabled={busy}
              className={tab === k ? "active" : ""}
              onClick={() => {
                setPage(1);
                search("");
                choose(k);
                warn("");
              }}
            >
              {sections[k]}
            </button>
          ))}
        </div>
        {tab === "eggs" && (
          <button
            className="primary"
            disabled={!ready || busy}
            onClick={() => edit({ status: "draft" })}
          >
            ＋ 新增鸡蛋
          </button>
        )}
        {tab === "categories" && (
          <button
            className="primary"
            onClick={() => edit({ position: stats.categories + 1 })}
          >
            ＋ 添加分类
          </button>
        )}
        {tab === "settings" && (
          <button className="primary" onClick={() => edit(settings)}>
            修改网站设置
          </button>
        )}
        {tab === "keys" && (
          <button className="primary" onClick={() => setCreatingKey(true)}>
            ＋ 创建密钥
          </button>
        )}
        {tab === "backup" && (
          <div className="backup-actions">
            <a
              className="muted"
              href="/api/admin/export/resources"
              download="nest.json"
            >
              导出资源包
            </a>
            <a
              className="muted"
              href="/api/admin/export/lights"
              download="lights.json"
            >
              导出点亮记录
            </a>
            <button
              className="primary"
              onClick={() => importInput.current?.click()}
            >
              导入资源包
            </button>
            <input
              hidden
              ref={importInput}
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
          </div>
        )}
      </div>
      <section className="box stack" aria-busy={loading}>
        {paged && (
          <div className="admin-search">
            <input
              type="search"
              disabled={busy}
              maxLength={300}
              value={q}
              aria-label={"搜索" + sections[tab]}
              placeholder={"搜索" + sections[tab] + "…"}
              onChange={(e) => {
                search(e.target.value);
                setPage(1);
              }}
            />
            <small>
              {loading || !ready ? "正在加载…" : "共 " + info.total + " 条"}
            </small>
          </div>
        )}
        {ready && (
          <>
            {paged && q && !info.total && <p>没有匹配的记录</p>}
            {tab === "keys" && (
              <ApiKeys
                creating={creatingKey}
                close={() => setCreatingKey(false)}
              />
            )}
            {tab === "eggs" && (
              <>
                {!eggs.length && !q && <p>暂无鸡蛋，点击右上角新增鸡蛋。</p>}
                <EggList
                  key={q}
                  eggs={eggs}
                  categories={categories}
                  disabled={busy || loading || !!error}
                  edit={edit}
                  save={(e) => save("eggs", e)}
                  lock={lock}
                  done={(message) => {
                    reload((n) => n + 1);
                    refresh();
                    say(message);
                  }}
                />
              </>
            )}
            {tab === "categories" && (
              <>
                {!categories.length && !q && <p>暂无分类</p>}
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
              </>
            )}
            {tab === "users" &&
              users.map((u) => (
                <div key={u.id} className="line">
                  <strong>
                    {u.name} {u.admin ? "· 管理员" : ""}
                  </strong>
                  <button onClick={() => inspect(u.id)}>
                    点亮 {u.total} 颗
                  </button>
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
            {who && <LightHistory uid={who} close={() => inspect("")} />}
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
                : !q && "暂无反馈")}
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
                <p>导出的点亮记录含用户 ID，请妥善保存。</p>
              </>
            )}
            {paged && (
              <Pager
                info={info}
                label="管理列表分页"
                disabled={loading || busy}
                onChange={(n, per) => {
                  setPage(n);
                  setSize(per);
                  top.current?.scrollIntoView({ block: "start" });
                }}
              />
            )}
          </>
        )}
        {!row && error && (
          <p className="red">
            {error}{" "}
            <button
              onClick={() => {
                warn("");
                reload((n) => n + 1);
              }}
            >
              重新加载
            </button>
          </p>
        )}
      </section>
      {row &&
        (tab === "eggs" ? (
          <EggEditor
            row={row}
            categories={categories}
            uploadProps={uploadProps}
            busy={busy}
            error={error}
            close={closeEditor}
            save={(values) => save("eggs", values)}
          />
        ) : (
          <Modal
            close={closeEditor}
            title={sections[tab] + "管理"}
            actions={
              <button
                disabled={busy}
                className="primary"
                type="submit"
                form="admin-form"
              >
                保存
              </button>
            }
          >
            <form
              id="admin-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                const values: Row = Object.fromEntries(
                  new FormData(ev.currentTarget),
                );
                if (tab === "categories") {
                  values.position = Number(values.position);
                  values.hidden = +!!values.hidden;
                }
                void save(tab, {
                  id: row.id || crypto.randomUUID(),
                  ...values,
                });
              }}
            >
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
            </form>
          </Modal>
        ))}
    </section>
  );
}

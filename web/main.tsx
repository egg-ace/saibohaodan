import {
  useEffect,
  useState,
  useRef,
  lazy,
  Suspense,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { motion, MotionConfig } from "motion/react";
import {
  Zap,
  Monitor,
  Server,
  Globe2,
  GitBranch,
  Layers,
  Search,
  Egg as Shell,
  BookOpen,
  ArrowUpRight,
  MessageCircle,
  SlidersHorizontal,
  Check,
  LogOut,
  KeyRound,
  Flag,
  Settings,
  PackageOpen,
  ChevronDown,
  Clock3,
} from "lucide-react";
import { expired } from "./expired.ts";
import { type Catalog, type Egg, type Mine } from "../model.ts";
import { api, Modal, Picture, LinkOut } from "./ui.tsx";
import { Chick, Scene } from "./Art.tsx";
import "./style.css";
const Admin = lazy(() => import("./Admin.tsx"));
const icons: Record<string, typeof Zap> = {
  token: Zap,
  desktop: Monitor,
  vps: Server,
  domain: Globe2,
  github: GitBranch,
};
const initial: Catalog = {
  eggs: [],
  categories: [],
  settings: { title: "赛博薅蛋的鸡窝", notice: "", qr: "", logo: "", id: 1 },
};
function AccountMenu({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  function closeMenu() {
    window.clearTimeout(timer.current);
    setExpanded(false);
  }
  useEffect(() => {
    if (!expanded) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) closeMenu();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (root.current?.contains(document.activeElement))
          trigger.current?.focus();
        closeMenu();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  return (
    <div
      className="account"
      ref={root}
      onPointerEnter={(e) => {
        window.clearTimeout(timer.current);
        if (e.pointerType === "mouse") setExpanded(true);
      }}
      onPointerLeave={(e) => {
        if (
          e.pointerType === "mouse" &&
          !root.current?.matches(":focus-visible, :has(:focus-visible)")
        ) {
          timer.current = window.setTimeout(closeMenu, 160);
        }
      }}
    >
      <button
        ref={trigger}
        className="primary"
        aria-expanded={expanded}
        aria-controls={expanded ? "account-panel" : undefined}
        onClick={(e) => {
          if (
            e.detail === 0 ||
            (e.nativeEvent as PointerEvent).pointerType !== "mouse"
          )
            setExpanded((v) => !v);
          else setExpanded(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setExpanded(true);
            requestAnimationFrame(() =>
              root.current
                ?.querySelector<HTMLButtonElement>(".account-panel button")
                ?.focus(),
            );
          }
        }}
      >
        <span>{name}</span>
        <ChevronDown size={15} />
      </button>
      {expanded && (
        <div className="account-popover" id="account-panel">
          <div
            className="account-panel"
            onClick={(e) => {
              if ((e.target as Element).closest("button")) closeMenu();
            }}
          >
            <strong>{name}</strong>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
function App() {
  const [catalog, setCatalog] = useState(initial),
    [{ user, lights }, setMine] = useState<Mine>({ user: null, lights: {} });
  const { categories, eggs, settings } = catalog;
  const [tab, setTab] = useState("home"),
    [cat, filter] = useState(""),
    [q, search] = useState(""),
    [sort, order] = useState("new");
  const [modal, show] = useState(""),
    [id, select] = useState(""),
    [error, warn] = useState(""),
    [notice, say] = useState(""),
    [busy, lock] = useState(false),
    [state, status] = useState("loading");
  const mine = tab === "mine",
    detail = eggs.find((e) => e.id === id),
    auth = modal === "login" || modal === "register";
  const submitLabel = (
    {
      login: "登录",
      register: "注册并登录",
      password: "更新密码",
      report: "提交反馈",
    } as Record<string, string>
  )[modal];
  const count = eggs.filter((e) => lights[e.id]).length;
  const progress = eggs.length ? Math.round((count * 100) / eggs.length) : 0;
  const list = eggs.filter(
    (e) =>
      (!cat || cat === e.category) &&
      (!mine || lights[e.id]) &&
      [e.title, e.summary, e.tags, e.details]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()) &&
      (sort !== "valid" || !expired(e)) &&
      (sort !== "expired" || expired(e)) &&
      (sort !== "unlit" || !lights[e.id]),
  );
  if (sort === "hot") list.sort((a, b) => (b.total || 0) - (a.total || 0));
  else if (mine) list.sort((a, b) => lights[b.id] - lights[a.id]);
  function open(v = "") {
    warn("");
    show(v);
  }
  function go(v: string) {
    if (!user && v === "mine") return open("login");
    setTab(v);
    filter("");
    search("");
    order("new");
    open();
    window.scrollTo(0, 0);
  }
  async function refresh(bypass = true) {
    try {
      const [data, me] = await Promise.all([
        api<Catalog>(bypass ? "catalog?refresh=" + Date.now() : "catalog"),
        api<Mine>("me"),
      ]);
      setCatalog(data);
      document.title = data.settings.title;
      setMine(me);
      status("ok");
    } catch {
      status("error");
    }
  }
  useEffect(() => {
    void refresh(false);
  }, []);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => say(""), 2700);
      return () => clearTimeout(t);
    }
  }, [notice]);
  useEffect(() => {
    function route() {
      if (!location.hash) {
        open();
        return;
      }
      const key = location.hash.slice(5);
      if (location.hash.startsWith("#egg/") && eggs.some((e) => e.id === key)) {
        select(key);
        open("detail");
      }
    }
    route();
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, [state]);
  function close() {
    open();
    history.replaceState(null, "", location.pathname);
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      const msg = (e as Error).message;
      modal ? warn(msg) : say(msg);
    } finally {
      lock(false);
    }
  }
  function toggle(e: Egg) {
    if (!user) return open("login");
    const lit = !lights[e.id];
    void run(async () => {
      await api("light/" + e.id, { lit }, "PUT");
      const next = { ...lights };
      if (lit) next[e.id] = Date.now();
      else delete next[e.id];
      setMine({ user, lights: next });
      setCatalog((old) => ({
        ...old,
        eggs: old.eggs.map((row) =>
          row.id === e.id
            ? { ...row, total: Math.max(0, (row.total || 0) + (lit ? 1 : -1)) }
            : row,
        ),
      }));
      if (modal) close();
      say(lit ? "点亮成功，鸡窝里多了一颗金蛋！" : "已取消点亮");
    });
  }
  function light(e: Egg) {
    const active = !!lights[e.id];
    return (
      <button
        disabled={busy || (!active && expired(e))}
        className={"light " + (active ? "on" : "")}
        onClick={() => toggle(e)}
        title={active ? "取消点亮" : "领取后手动点亮"}
      >
        {active ? (
          <motion.img
            key="gold"
            initial={{ scale: 0.4, rotate: -22 }}
            animate={{ scale: 1, rotate: 0 }}
            src="/egg.svg"
            alt=""
          />
        ) : (
          <Shell size={17} />
        )}
        {active ? "已点亮" : expired(e) ? "已过期" : "点亮鸡蛋"}
      </button>
    );
  }
  const name = (key: string) => categories.find((c) => c.id === key)?.name;
  return (
    <>
      <header>
        <div className="wrap nav">
          <button className="brand" onClick={() => go("home")}>
            <Picture src={settings.logo} fallback={<Chick />} />
            {settings.title}
          </button>
          <nav>
            {[
              ["home", "鸡蛋广场"],
              ["mine", "我的鸡窝"],
              ...(user?.admin ? [["admin", "管理后台"]] : []),
            ].map(([key, title]) => (
              <button
                key={key}
                className={tab === key ? "selected" : ""}
                onClick={() => go(key)}
              >
                {title}
              </button>
            ))}
          </nav>
          <div className="flex gap-3 items-center ml-auto">
            {settings.qr && (
              <button
                className="wechat"
                aria-label="关注公众号"
                onClick={() => open("qr")}
              >
                <MessageCircle size={18} />
                <span>公众号</span>
              </button>
            )}
            {user ? (
              <AccountMenu name={user.name}>
                <p>已点亮 {count} 颗鸡蛋</p>
                <button onClick={() => go("mine")}>
                  <Shell size={16} />
                  我的鸡窝
                </button>
                {!!user?.admin && (
                  <button onClick={() => go("admin")}>
                    <Settings size={16} />
                    管理后台
                  </button>
                )}
                <button onClick={() => open("password")}>
                  <KeyRound size={16} />
                  修改密码
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await api("auth/logout", {});
                      setMine({ user: null, lights: {} });
                      go("home");
                    })
                  }
                >
                  <LogOut size={16} />
                  退出登录
                </button>
              </AccountMenu>
            ) : (
              <button className="primary" onClick={() => open("login")}>
                登录 / 注册
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {state === "error" && (
          <div className="empty">
            加载失败，请检查网络与服务配置{" "}
            <button className="muted" onClick={() => refresh()}>
              重试
            </button>
          </div>
        )}
        {tab === "admin" && user?.admin ? (
          <Suspense fallback="正在加载…">
            <Admin refresh={refresh} say={say} />
          </Suspense>
        ) : (
          <>
            <section className="hero">
              <Scene />
              <div className="heroCopy">
                <small>
                  <i /> {mine ? "MY COLLECTION" : "CYBER EGG NEST"} <b>✦</b>
                </small>
                <h1>
                  {mine ? (
                    <>
                      我的<span>鸡窝</span>
                    </>
                  ) : (
                    <>
                      今天，你<span>薅蛋</span>了吗？
                    </>
                  )}
                </h1>
                <p>
                  {mine
                    ? "已收集 " +
                      count +
                      " / " +
                      eggs.length +
                      " 颗鸡蛋，收集率 " +
                      progress +
                      "%"
                    : "发现免费好资源，领取后点亮你的金蛋。"}
                </p>
                {mine ? (
                  <progress value={progress} max="100" />
                ) : (
                  <div className="stats">
                    <span>
                      <img src="/egg.svg" alt="" />
                      <strong>{eggs.length}</strong> 颗鸡蛋
                    </span>{" "}
                    <em />{" "}
                    <span>
                      <Layers size={15} />
                      <strong>{categories.length}</strong> 个分类
                    </span>{" "}
                    {user && (
                      <span className="litStat">
                        <Check size={15} />
                        {count} 已点亮
                      </span>
                    )}
                  </div>
                )}
              </div>
            </section>
            {settings.notice && <p className="notice">{settings.notice}</p>}
            <div className="tools">
              <div className="cats">
                {[{ id: "", name: "全部" }, ...categories].map((c) => {
                  const Icon = icons[c.id] || Layers;
                  return (
                    <button
                      className={cat === c.id ? "active" : ""}
                      key={c.id}
                      onClick={() => filter(c.id)}
                    >
                      <Icon size={16} />
                      {c.name}
                      {mine && (
                        <>
                          {" "}
                          {
                            eggs.filter(
                              (e) =>
                                (!c.id || c.id === e.category) && lights[e.id],
                            ).length
                          }
                          /
                          {
                            eggs.filter((e) => !c.id || c.id === e.category)
                              .length
                          }
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              <label className="search">
                <Search size={18} />
                <input
                  type="search"
                  placeholder="搜索鸡蛋、关键词…"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
            </div>
            <div className="flex justify-between items-center mb-4">
              <h2>
                <i />
                {mine ? "点亮记录" : cat ? name(cat) : "鸡蛋广场"}{" "}
                <small>{list.length}</small>
              </h2>
              <label className="sort">
                <SlidersHorizontal size={15} />
                <select
                  aria-label="筛选排序"
                  value={sort}
                  onChange={(e) => order(e.target.value)}
                >
                  <option value="new">{mine ? "最近点亮" : "最新发布"}</option>
                  <option value="hot">最多点亮</option>
                  <option value="valid">仅看有效</option>
                  <option value="expired">已过期</option>
                  {!mine && <option value="unlit">未点亮</option>}
                </select>
                <ChevronDown size={15} />
              </label>
            </div>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((e) => {
                const Icon = icons[e.category] || Layers;
                return (
                  <article key={e.id} className={lights[e.id] ? "gold" : ""}>
                    <a
                      className="card-link"
                      href={"#egg/" + e.id}
                      onClick={() => {
                        select(e.id);
                        open("detail");
                      }}
                    >
                      <div className="cardBody">
                        <div className="card-heading">
                          <div className={"icon " + e.category}>
                            <Picture
                              src={e.image}
                              fallback={<Icon size={23} />}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3>{e.title}</h3>
                            <small>
                              {name(e.category)} {e.pinned ? " · 置顶" : ""}
                            </small>
                          </div>
                        </div>
                        <p>{e.summary}</p>
                        <div className="tags">
                          {e.tags
                            .split(/[,， ]+/)
                            .filter(Boolean)
                            .slice(0, 3)
                            .map((s, i) => (
                              <span key={i}>{s}</span>
                            ))}
                        </div>
                      </div>
                      <div className="cardFoot">
                        <small>
                          {mine ? (
                            <>
                              <Clock3 size={14} />
                              {new Date(lights[e.id]).toLocaleDateString()}
                            </>
                          ) : (
                            <>
                              <Shell size={14} />
                              {e.total || 0} 人点亮
                            </>
                          )}
                        </small>
                        {expired(e) ? (
                          <small className="red">已过期</small>
                        ) : (
                          <small>
                            查看详情 <ArrowUpRight size={15} />
                          </small>
                        )}
                      </div>
                    </a>
                    {light(e)}
                  </article>
                );
              })}
            </section>
            {!list.length && state !== "error" && (
              <div className="empty">
                <PackageOpen />
                {state === "loading"
                  ? "正在捡鸡蛋…"
                  : q || cat || sort !== "new"
                    ? "没有符合条件的鸡蛋"
                    : mine
                      ? "还没有点亮鸡蛋，去广场看看吧"
                      : "窝主还没发布鸡蛋，敬请期待"}
                {user?.admin && !eggs.length ? (
                  <button className="primary" onClick={() => go("admin")}>
                    去发布鸡蛋
                  </button>
                ) : (
                  (mine || cat || q || sort !== "new") && (
                    <button className="muted" onClick={() => go("home")}>
                      查看全部
                    </button>
                  )
                )}
              </div>
            )}
          </>
        )}
        <footer>{settings.title} · 领取情况由你手动确认</footer>
      </main>
      {modal && (
        <Modal
          close={close}
          actions={
            modal === "detail" && detail
              ? light(detail)
              : submitLabel && (
                  <button
                    type="submit"
                    form="user-form"
                    className="primary"
                    disabled={busy}
                  >
                    {submitLabel}
                  </button>
                )
          }
          title={
            auth
              ? modal === "register"
                ? "创建鸡窝"
                : "欢迎回来"
              : modal === "password"
                ? "修改密码"
                : modal === "qr"
                  ? "关注公众号"
                  : modal === "report"
                    ? "反馈资源失效"
                    : detail?.title || "鸡蛋详情"
          }
        >
          {auth && (
            <form
              id="user-form"
              key={modal}
              onSubmit={(ev) => {
                ev.preventDefault();
                const data = Object.fromEntries(new FormData(ev.currentTarget));
                void run(async () => {
                  await api("auth/" + modal, data);
                  const me = await api<Mine>("me");
                  if (!me.user) throw Error("账号不可用或浏览器未保存登录信息");
                  setMine(me);
                  if (location.hash && detail) open("detail");
                  else close();
                  say("登录成功");
                });
              }}
            >
              <label>
                用户名
                <input
                  name="name"
                  required
                  pattern="[A-Za-z0-9_]{3,24}"
                  autoComplete="username"
                  placeholder="3–24 位字母、数字或下划线"
                />
              </label>
              <label>
                密码
                <input
                  name="password"
                  type="password"
                  minLength={10}
                  maxLength={128}
                  required
                  autoComplete={
                    modal === "login" ? "current-password" : "new-password"
                  }
                  placeholder="至少 10 位"
                />
              </label>
              {modal === "register" && (
                <small>无需邮箱。请保存密码，当前不支持自助找回。</small>
              )}
              <button
                type="button"
                onClick={() => open(modal === "login" ? "register" : "login")}
              >
                {modal === "login" ? "没有账号？立即注册" : "已有账号？去登录"}
              </button>
            </form>
          )}
          {modal === "password" && (
            <form
              id="user-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                const values = Object.fromEntries(
                  new FormData(ev.currentTarget),
                );
                void run(async () => {
                  await api("password", values);
                  close();
                  say("密码已修改，请重新登录");
                  setMine({ user: null, lights: {} });
                  go("home");
                  open("login");
                });
              }}
            >
              <label>
                原密码
                <input
                  required
                  type="password"
                  name="currentPassword"
                  autoComplete="current-password"
                />
              </label>
              <label>
                新密码
                <input
                  required
                  type="password"
                  minLength={10}
                  maxLength={128}
                  name="newPassword"
                  autoComplete="new-password"
                />
              </label>
            </form>
          )}
          {modal === "qr" && (
            <div className="stack items-center">
              <Picture
                src={settings.qr}
                alt="公众号二维码"
                fallback="二维码加载失败"
              />
              <p>微信扫码或长按识别二维码</p>
            </div>
          )}
          {modal === "detail" && detail && (
            <div className="stack">
              <small>
                {name(detail.category)} · {expired(detail) ? "已过期" : "有效"}{" "}
                · {detail.total} 人点亮
              </small>
              <p>{detail.summary}</p>
              {detail.image && (
                <div className="cover">
                  <Picture src={detail.image} />
                </div>
              )}
              <div className="whitespace-pre-wrap">{detail.details}</div>
              {Object.entries({
                免费额度: detail.quota,
                领取条件: detail.requirements,
                信用卡: detail.card,
                地区限制: detail.region,
                有效至: detail.expires,
              }).map(
                ([k, v]) =>
                  v && (
                    <p key={k}>
                      {k}　{v}
                    </p>
                  ),
              )}
              {!expired(detail) && (
                <LinkOut url={detail.url}>
                  前往官网领取 <ArrowUpRight size={17} />
                </LinkOut>
              )}
              {detail.article && (
                <LinkOut url={detail.article}>
                  <BookOpen size={16} />
                  公众号教程
                </LinkOut>
              )}
              <button onClick={() => open(user ? "report" : "login")}>
                <Flag size={15} />
                反馈资源失效
              </button>
            </div>
          )}
          {modal === "report" && (
            <form
              id="user-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                const note = new FormData(ev.currentTarget).get("note");
                void run(async () => {
                  await api("report/" + id, { note });
                  close();
                  say("已通知窝主");
                });
              }}
            >
              <textarea
                required
                maxLength={300}
                placeholder="请描述你遇到的问题"
                name="note"
              />
            </form>
          )}
          {error && (
            <p role="alert" className="red">
              {error}
            </p>
          )}
        </Modal>
      )}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);

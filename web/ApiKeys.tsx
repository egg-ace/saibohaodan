import { useEffect, useState } from "react";
import { BookOpen, Check, Copy, KeyRound } from "lucide-react";
import type { PageInfo } from "../model.ts";
import { api, Modal, LinkOut, Pager } from "./ui.tsx";

type Entry = { id: string; name: string; suffix: string; created: number };
export default function ApiKeys({
  creating,
  close,
}: {
  creating: boolean;
  close: () => void;
}) {
  const [info, setInfo] = useState<PageInfo>(),
    [page, setPage] = useState(1),
    [size, setSize] = useState(20),
    [revision, reload] = useState(0);
  const [keys, setKeys] = useState<Entry[]>(),
    [token, reveal] = useState(""),
    [copied, markCopied] = useState(false),
    [busy, lock] = useState(false),
    [error, warn] = useState("");
  useEffect(() => {
    let active = true;
    api<{ keys: Entry[]; info: PageInfo }>(
      `admin/keys?page=${page}&size=${size}`,
    )
      .then((r) => {
        if (active) {
          setKeys(r.keys);
          setInfo(r.info);
          setPage(r.info.page);
        }
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [page, size, revision]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function dismiss() {
    if (busy) return;
    if (token && !copied && !confirm("关闭后无法再次查看密钥。确认已保存？"))
      return;
    reveal("");
    markCopied(false);
    warn("");
    close();
  }
  const alert = error && (
    <p role="alert" className="red">
      {error}
    </p>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <h3 className="flex gap-2 items-center">
          <KeyRound size={18} />
          开放 API
        </h3>
        <LinkOut url="/muse-api.md">
          <BookOpen size={16} />
          Muse 接口文档 ↗
        </LinkOut>
      </div>
      <p>
        密钥可读取分类和鸡蛋，也可新增、编辑和发布鸡蛋。新鸡蛋默认存为草稿。每个工具建议使用单独的密钥。
      </p>
      {!keys && !error && <p>正在加载密钥…</p>}
      {keys?.length === 0 && <p>还没有密钥。点击「创建密钥」为 Muse 授权。</p>}
      {keys?.map((k) => (
        <div key={k.id} className="line">
          <strong>{k.name}</strong>
          <code>nest_••••{k.suffix}</code>
          <small>{new Date(k.created).toLocaleDateString()} 创建</small>
          <button
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  "撤销「" +
                    k.name +
                    "」后，使用它的工具将无法继续访问。确认撤销？",
                )
              )
                void run(async () => {
                  await api("admin/keys/" + k.id, undefined, "DELETE");
                  reload((n) => n + 1);
                });
            }}
          >
            撤销
          </button>
        </div>
      ))}
      {info && (
        <Pager
          label="密钥分页"
          info={info}
          onChange={(p, n) => {
            setPage(p);
            setSize(n);
          }}
        />
      )}
      {!creating && alert}
      {creating && (
        <Modal
          title={token ? "密钥已创建" : "创建密钥"}
          close={dismiss}
          actions={
            token ? (
              <button className="primary" onClick={dismiss}>
                完成
              </button>
            ) : (
              <button
                form="create-key"
                type="submit"
                className="primary"
                disabled={busy || !keys}
              >
                创建
              </button>
            )
          }
        >
          {token ? (
            <div className="stack">
              <p>
                完整密钥只显示这一次。请把它存入 Muse 的密钥管理或环境变量
                NEST_API_KEY，避免粘贴到聊天和代码中。
              </p>
              <textarea
                aria-label="新密钥"
                className="font-mono"
                readOnly
                rows={3}
                value={token}
                onFocus={(e) => e.target.select()}
              />
              <button
                className="muted"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(token);
                    markCopied(true);
                    warn("");
                  } catch {
                    warn("浏览器未允许复制，请选中上方密钥手动复制。");
                  }
                }}
              >
                {copied ? (
                  <>
                    <Check size={16} />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy size={16} />
                    复制密钥
                  </>
                )}
              </button>
            </div>
          ) : (
            <form
              id="create-key"
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(
                  new FormData(e.currentTarget).get("name"),
                ).trim();
                if (!name) return warn("请填写密钥名称");
                void run(async () => {
                  const { token } = await api<Entry & { token: string }>(
                    "admin/keys",
                    { name },
                  );
                  reveal(token);
                  setPage(1);
                  reload((n) => n + 1);
                });
              }}
            >
              <label>
                密钥名称
                <input
                  required
                  maxLength={40}
                  name="name"
                  defaultValue="Muse"
                  placeholder="例如 Muse"
                />
              </label>
              <p>
                可读写鸡蛋并读取分类。不能删除鸡蛋、管理用户、修改分类或网站设置。
              </p>
            </form>
          )}
          {alert}
        </Modal>
      )}
    </>
  );
}

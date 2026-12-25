import * as D from "@radix-ui/react-dialog";
import type { PageInfo } from "../model.ts";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useState, type ReactNode } from "react";
export async function api<T = any>(
  path: string,
  data?: unknown,
  method = data ? "POST" : "GET",
  signal?: AbortSignal,
): Promise<T> {
  const form = data instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
    signal,
    cache: path === "catalog" ? "default" : "no-store",
    headers: form ? {} : { "Content-Type": "application/json" },
    body: form ? data : JSON.stringify(data),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw Error(json?.error || "连接失败，请稍后重试");
  return json;
}
export function Modal({
  title,
  className = "",
  actions,
  close,
  children,
}: {
  title: string;
  className?: string;
  actions?: ReactNode;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <D.Root open onOpenChange={(v) => !v && close()}>
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content
          className={`modal ${className}`}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            if (!actions) return;
            const field = (
              event.currentTarget as HTMLElement
            ).querySelector<HTMLElement>(
              "form input:not([hidden]), form textarea",
            );
            if (field) {
              event.preventDefault();
              field.focus({ preventScroll: true });
            }
          }}
        >
          <div className="modal-head">
            <D.Title>{title}</D.Title>
            {actions}
            <D.Close aria-label="关闭">
              <X />
            </D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
export function Picture({
  src,
  alt = "",
  fallback = null,
}: {
  src?: string;
  alt?: string;
  fallback?: ReactNode;
}) {
  const [bad, set] = useState("");
  return src && bad !== src ? (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => set(src)}
    />
  ) : (
    <>{fallback}</>
  );
}
export function LinkOut({
  url,
  className,
  children,
}: {
  url: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}

export function Pager({
  info,
  onChange,
  sizes = [20, 50, 100],
  label = "分页",
  disabled = false,
}: {
  info: PageInfo;
  onChange: (page: number, size: number) => void;
  sizes?: number[];
  label?: string;
  disabled?: boolean;
}) {
  const { page, pages, size, total } = info;
  if (total <= sizes[0] && size === sizes[0]) return null;
  const start = Math.max(1, Math.min(page - 1, pages - 2));
  const visible = new Set([1, start, start + 1, start + 2, pages]);
  const numbers = [...visible].filter((n) => n <= pages).sort((a, b) => a - b);
  return (
    <div className="pager" role="navigation" aria-label={label}>
      <span aria-live="polite">
        共 {total} 条 · 第 {page}/{pages} 页
      </span>
      <div className="pager-pages">
        <button
          disabled={disabled || page === 1}
          aria-label="上一页"
          onClick={() => onChange(page - 1, size)}
        >
          <ChevronLeft size={17} />
        </button>
        {numbers.map((n, i) => (
          <span key={n}>
            {i > 0 && n - numbers[i - 1] > 1 && <i aria-hidden="true">…</i>}
            <button
              aria-label={"第 " + n + " 页"}
              aria-current={page === n ? "page" : undefined}
              disabled={disabled}
              onClick={() => onChange(n, size)}
            >
              {n}
            </button>
          </span>
        ))}
        <button
          disabled={disabled || page === pages}
          aria-label="下一页"
          onClick={() => onChange(page + 1, size)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <select
        aria-label="每页条数"
        disabled={disabled}
        value={size}
        onChange={(e) => onChange(1, Number(e.target.value))}
      >
        {sizes.map((n) => (
          <option key={n} value={n}>
            {n} 条 / 页
          </option>
        ))}
      </select>
      {pages > 5 && (
        <form
          className="pager-jump"
          key={page}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(new FormData(e.currentTarget).get("page"));
            if (Number.isInteger(n) && n >= 1 && n <= pages) onChange(n, size);
          }}
        >
          <input
            name="page"
            aria-label="跳转页码"
            type="number"
            min={1}
            max={pages}
            required
            placeholder="页码"
          />
          <button disabled={disabled}>跳转</button>
        </form>
      )}
    </div>
  );
}

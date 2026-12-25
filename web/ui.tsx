import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useState, type ReactNode } from "react";
export async function api<T = any>(
  path: string,
  data?: unknown,
  method = data ? "POST" : "GET",
): Promise<T> {
  const form = data instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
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
  children,
}: {
  url: string;
  children: ReactNode;
}) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

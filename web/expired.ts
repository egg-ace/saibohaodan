import type { Egg } from "../model.ts";
export function expired(e: Egg) {
  return (
    e.status === "expired" ||
    (!!e.expires && Date.parse(e.expires + "T23:59:59.999+08:00") < Date.now())
  );
}

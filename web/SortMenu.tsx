import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";

export function SortMenu({
  mine,
  value,
  onChange,
}: {
  mine: boolean;
  value: string;
  onChange: (key: string) => void;
}) {
  const options = [
    ["new", mine ? "最近点亮" : "最新发布"],
    ["hot", "最多点亮"],
    ["valid", "仅看有效"],
    ["expired", "已过期"],
    ...(mine ? [] : [["unlit", "未点亮"]]),
  ];
  const current = Math.max(
    0,
    options.findIndex(([key]) => key === value),
  );
  const [expanded, setExpanded] = useState(false);
  const [placement, setPlacement] = useState({ above: false, height: 0 });
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  function openMenu() {
    const rect = trigger.current!.getBoundingClientRect();
    const available = window.innerHeight - rect.bottom;
    const above = available < options.length * 44 + 24 && rect.top > available;
    setPlacement({
      above,
      height: Math.max(48, (above ? rect.top : available) - 15),
    });
    setExpanded(true);
  }
  function closeMenu() {
    setExpanded(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!expanded) return;
    const active = menu.current?.querySelector<HTMLButtonElement>(
      '[aria-checked="true"]',
    );
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({ block: "nearest" });
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setExpanded(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [expanded]);
  return (
    <div className="sort" ref={root}>
      <button
        className="sort-trigger"
        ref={trigger}
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-label={"筛选排序，" + options[current][1]}
        aria-controls={expanded ? "egg-sort" : undefined}
        onClick={() => (expanded ? closeMenu() : openMenu())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            openMenu();
          }
        }}
      >
        <SlidersHorizontal size={15} />
        {options[current][1]}
        <ChevronDown size={15} />
      </button>
      {expanded && (
        <div
          id="egg-sort"
          role="menu"
          aria-label="筛选排序"
          ref={menu}
          style={{ maxHeight: placement.height }}
          className={"sort-panel" + (placement.above ? " above" : "")}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              setExpanded(false);
              return;
            }
            if (e.key === "Escape") {
              closeMenu();
              return;
            }
            const items = Array.from(
              e.currentTarget.querySelectorAll("button"),
            );
            const i = items.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            const next: Record<string, number> = {
              ArrowDown: (i + 1) % items.length,
              ArrowUp: (i + items.length - 1) % items.length,
              Home: 0,
              End: items.length - 1,
            };
            if (Object.hasOwn(next, e.key)) {
              e.preventDefault();
              items[next[e.key]].focus();
            }
          }}
        >
          {options.map(([key, title]) => (
            <button
              key={key}
              role="menuitemradio"
              aria-checked={value === key}
              tabIndex={-1}
              onClick={() => {
                closeMenu();
                onChange(key);
              }}
            >
              {title}
              {key === value && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

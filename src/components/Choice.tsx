import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconChevronDown } from "./icons";

type Props<T extends string> = {
  id?: string;
  label: string;
  className?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
};

// A select-only combobox. Keep keyboard focus on the trigger so a surrounding
// dialog's Tab loop continues to work. Highlight and committed value are separate.
export function Choice<T extends string>({ id, label, className, value, options, onChange }: Props<T>) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef({ text: "", time: 0 });
  const selected = options.findIndex((option) => option.value === value);
  const [cursor, setCursor] = useState<number | null>(null);
  const open = cursor !== null && options.length > 0;
  const active = Math.min(cursor ?? Math.max(selected, 0), options.length - 1);

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const list = menu.current!;
    const viewport = window.visualViewport;
    const position = () => {
      const rect = button.getBoundingClientRect();
      const x = (viewport?.offsetLeft ?? 0) + 8;
      const y = (viewport?.offsetTop ?? 0) + 8;
      const width = (viewport?.width ?? document.documentElement.clientWidth) - 16;
      const bottom = y + (viewport?.height ?? window.innerHeight) - 16;
      if (rect.bottom < y || rect.top > bottom || button.disabled) {
        setCursor(null);
        return;
      }
      const w = Math.min(width, Math.max(rect.width, 216));
      list.style.width = w + "px";
      list.style.left = Math.max(x, Math.min(rect.left, x + width - w)) + "px";
      const above = rect.top - y - 6;
      const below = bottom - rect.bottom - 6;
      const height = Math.min(list.scrollHeight + 2, 280);
      const flip = height > below && above > below;
      const h = Math.min(height, flip ? above : below);
      list.style.maxHeight = h + "px";
      list.style.top = (flip ? rect.top - h - 6 : rect.bottom + 6) + "px";
    };
    const outside = (event: PointerEvent) => {
      const node = event.target as Node;
      if (!button.contains(node) && !list.contains(node)) setCursor(null);
    };
    const scroll = (event: Event) => {
      if (event.target !== list) position();
    };
    position();
    const resize = new ResizeObserver(position);
    resize.observe(button);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      resize.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open, options.length]);

  useLayoutEffect(() => {
    const list = menu.current;
    const row = list?.children[active] as HTMLElement | undefined;
    if (!list || !row) return;
    const top = row.offsetTop - 5;
    const bottom = row.offsetTop + row.offsetHeight + 5;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [open, active]);

  function choose(index: number) {
    setCursor(null);
    trigger.current?.focus({ preventScroll: true });
    if (options[index] && index !== selected) onChange(options[index].value);
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event;
    if (event.ctrlKey || event.metaKey) return;
    if (key === "Tab") {
      setCursor(null);
      return;
    }
    if (key === "Escape") {
      if (!open) return;
      setCursor(null);
    } else if (key === "Enter" || key === " ") {
      if (open) choose(active);
      else setCursor(active);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      const delta = key === "ArrowDown" ? 1 : -1;
      setCursor(open ? Math.max(0, Math.min(active + delta, options.length - 1)) : active);
    } else if (key === "Home" || key === "End") {
      setCursor(key === "Home" ? 0 : options.length - 1);
    } else if (key.length === 1 && !event.altKey) {
      const now = performance.now();
      const char = key.toLocaleLowerCase();
      const query = (open && now - search.current.time < 650 ? search.current.text : "") + char;
      const text = query.split("").every((letter) => letter === char) ? char : query;
      search.current = { text, time: now };
      for (let i = 0; i < options.length; i++) {
        const index = (active + i + Number(text.length === 1)) % options.length;
        if (options[index].label.toLocaleLowerCase().startsWith(text)) {
          setCursor(index);
          break;
        }
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <>
      <button
        type="button"
        role="combobox"
        id={id}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? listId + "-" + active : undefined}
        disabled={!options.length}
        className={"choice-trigger " + (className ?? "")}
        ref={trigger}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setCursor(open ? null : active);
        }}
        onKeyDown={keyDown}
        onBlur={() => setCursor(null)}
      >
        <span dir="auto">{options[selected]?.label}</span>
        <IconChevronDown size={16} />
      </button>
      {open &&
        createPortal(
          <div
            id={listId}
            role="listbox"
            aria-label={label}
            className="choice-menu thin-scroll"
            ref={menu}
            onMouseDown={(event) => event.preventDefault()}
          >
            {options.map((option, i) => (
              <div
                key={option.value}
                id={listId + "-" + i}
                role="option"
                aria-selected={i === selected}
                data-active={i === active}
                onClick={() => choose(i)}
              >
                <span dir="auto">{option.label}</span>
                {i === selected && <IconCheck size={16} />}
              </div>
            ))}
          </div>,
          trigger.current?.closest(".sheet-layer") ?? document.body,
        )}
    </>
  );
}

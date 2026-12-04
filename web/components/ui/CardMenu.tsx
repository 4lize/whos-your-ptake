"use client";

import { useEffect, useRef, useState } from "react";
import { DotsIcon } from "@/components/icons";

export type CardAction = { label: string; danger?: boolean; disabled?: boolean; onSelect: () => void };

/**
 * The small "•••" menu on a card (touch and keyboard: the same actions as dragging). A plain list of buttons
 * under a toggle, so Tab walks it; Esc or a click outside closes it.
 */
export function CardMenu({ label, actions }: { label: string; actions: CardAction[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("mousedown", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", click);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div
      ref={box}
      className="relative shrink-0"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex size-10 items-center justify-center rounded-full text-ink hover:bg-tint"
      >
        <DotsIcon size={22} />
      </button>
      {open ? (
        <ul className="absolute right-0 top-11 z-20 w-60 rounded-card border border-line bg-surface p-2 text-left shadow-float">
          {actions.map((a) => (
            <li key={a.label}>
              <button
                type="button"
                disabled={a.disabled}
                onClick={() => {
                  setOpen(false);
                  a.onSelect();
                }}
                className={`block w-full rounded-control px-4 py-2.5 text-left font-medium hover:bg-tint disabled:text-muted disabled:opacity-60 disabled:hover:bg-transparent ${
                  a.danger ? "text-danger" : ""
                }`}
              >
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

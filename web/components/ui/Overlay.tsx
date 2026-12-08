"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Wireframe 002 "Overlay ดำ + Overlay หน้าเขียนโพส": the page dims and a large white box sits on
 * top. Built on the native <dialog> (focus trap, Esc and the backdrop come free).
 */
export function Overlay({
  open,
  onClose,
  label,
  children,
  size = "lg",
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  size?: "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`m-auto max-h-[90vh] rounded-[24px] bg-surface p-0 text-ink shadow-float backdrop:bg-black/40 ${
        size === "lg" ? "w-[min(1020px,94vw)]" : "w-[min(560px,94vw)]"
      }`}
    >
      {open ? <div className="px-6 py-7 sm:px-[85px] sm:py-9">{children}</div> : null}
    </dialog>
  );
}

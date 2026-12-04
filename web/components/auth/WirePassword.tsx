"use client";

import { useState, type ComponentProps } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/icons";
import { t } from "@/lib/client/copy";
import { WireField } from "./AuthCard";

/** Password bar with a show/hide toggle (Figma has no eye glyph; hand-drawn icon, logged). */
export function WirePassword(props: Omit<ComponentProps<typeof WireField>, "type" | "trailing">) {
  const [shown, setShown] = useState(false);
  return (
    <WireField
      {...props}
      type={shown ? "text" : "password"}
      trailing={
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? t.auth.hidePassword : t.auth.showPassword}
          aria-pressed={shown}
          className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-tint hover:text-ink"
        >
          {shown ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
        </button>
      }
    />
  );
}

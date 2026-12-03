"use client";

import { useRef, useState } from "react";

import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * A whole-dinar field that reads like every other amount on the Till: grouped
 * ("16,500") while it is not being typed in, plain digits while it is. The
 * value it shows is always the one in force, in ink — never a grey hint that
 * looks unset.
 *
 * `onChange` hears every keystroke (the Total to ask works the discount out
 * live); `onCommit` hears only a finished edit, on blur or Enter, and only when
 * the text changed (a Basket line's price, so clearing it to retype never
 * snaps back mid-edit).
 */
export function MoneyField({
  value,
  onChange,
  onCommit,
  onDone,
  label,
  id,
  placeholder,
  disabled,
  grouped = true,
  className,
}: {
  /** The amount in force; null shows the field empty. */
  value: number | null;
  onChange?: (digits: string) => void;
  onCommit?: (digits: string) => void;
  /** After Enter: hand focus back (the scan box). */
  onDone?: () => void;
  label?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Group thousands while not editing; off for a quantity. */
  grouped?: boolean;
  className?: string;
}) {
  // null while not editing: the field then shows `value`.
  const [text, setText] = useState<string | null>(null);
  const started = useRef("");
  // Enter finishes the edit and then hands focus away, which blurs: the blur
  // must not commit the same edit a second time.
  const editing = useRef(false);

  const plain = value === null ? "" : String(value);
  const shown = text ?? (value === null ? "" : grouped ? formatInt(value) : plain);

  const finish = () => {
    if (!editing.current) return;
    editing.current = false;
    if (text !== null && text !== started.current) onCommit?.(text);
    setText(null);
  };

  return (
    <input
      id={id}
      aria-label={label}
      inputMode="numeric"
      autoComplete="off"
      disabled={disabled}
      value={shown}
      placeholder={placeholder}
      onFocus={(event) => {
        started.current = plain;
        editing.current = true;
        setText(plain);
        const input = event.target;
        // After React has put the plain digits in.
        requestAnimationFrame(() => input.select());
      }}
      onChange={(event) => {
        const digits = event.target.value.replace(/[^\d]/g, "");
        setText(digits);
        onChange?.(digits);
      }}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        finish();
        onDone?.();
      }}
      className={cn(
        "h-8 rounded-md border bg-background px-2 text-right tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50",
        className,
      )}
    />
  );
}

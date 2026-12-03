import { KIND_LABELS, type Kind } from "@/lib/catalog/kinds";
import { cn } from "@/lib/utils";

/**
 * The Kind, named in words so a hoodie never reads as a shoe. Text, not a
 * colour: the Till keeps its hues for money, warnings and destroying things
 * (DESIGN.md, Admin).
 */
export function KindBadge({ kind, className }: { kind: Kind; className?: string }) {
  return (
    <span
      className={cn(
        "ms-2 rounded border px-1.5 py-px text-[11px] font-medium uppercase tracking-wide text-muted-foreground",
        className,
      )}
    >
      {KIND_LABELS[kind]}
    </span>
  );
}

/** A key-cap hint on a button. Hidden on a touch screen, which has no keys. */
export function Key({ k, className }: { k: string; className?: string }) {
  return (
    <kbd
      className={cn(
        "ms-1 rounded border border-current/40 px-1 font-mono text-[11px] leading-4 [@media(pointer:coarse)]:hidden",
        className,
      )}
    >
      {k}
    </kbd>
  );
}

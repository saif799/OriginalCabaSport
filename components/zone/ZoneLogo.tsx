import { cn } from "@/lib/utils";

/**
 * The Original Zone wordmark: ORIGINAL set open, ZONE knocked out of a solid
 * block. Drawn in currentColor; the knock-out letters take `--oz-knock`, which
 * whoever places the logo sets to the ground behind it.
 *
 * Fixed English in both locales — it is a name, not copy.
 */
export default function ZoneLogo({ className }: { className?: string }) {
  return (
    <span
      dir="ltr"
      className={cn("oz-display inline-flex items-center gap-[0.18em] text-[1.375rem] leading-none", className)}
    >
      <span>Original</span>
      <span className="bg-current px-[0.16em] pb-[0.04em] pt-[0.08em]">
        <span style={{ color: "var(--oz-knock, var(--oz-bg))" }}>Zone</span>
      </span>
    </span>
  );
}

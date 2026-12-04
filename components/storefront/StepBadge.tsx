/**
 * The step number beside the size picker ("1") and the order form ("2"). One
 * component so the two cannot drift apart again: a hairline square, ink
 * numeral, no fill — the steps are wayfinding, not buttons.
 */
export default function StepBadge({ step }: { step: number }) {
  return (
    <span
      className="flex h-[22px] min-w-[22px] translate-y-[3px] items-center justify-center border border-(--sf-line) text-xs font-medium text-(--sf-text)"
      style={{ borderRadius: "var(--sf-radius-sm)" }}
    >
      {step}
    </span>
  );
}

/**
 * The step number beside the size picker ("1") and the order form ("2"). One
 * component so the two cannot drift apart again: a hairline square, ink
 * numeral, no fill — the steps are wayfinding, not buttons. Drawn by `.zf-step`
 * (components/zone-final/zf-product.css).
 */
export default function StepBadge({ step }: { step: number }) {
  return <span className="zf-step">{step}</span>;
}

import Image from "next/image";
import Link from "next/link";
import { formatDZD } from "@/lib/format";
import Ltr from "@/components/storefront/Ltr";

/** More than this and the size line ends in "+N": a hint, never a picker. */
const MAX_SIZES = 6;

export type ZfCardLabels = {
  /** Screen-reader word before the struck price ("Au lieu de"). */
  was: string;
  /** Screen-reader lead-in for the size line. */
  sizes: string;
  oneSize: string;
  more: (count: number) => string;
};

/**
 * The /zone-final product card (zone-alt-c's, plus sizes): one link, photo,
 * name, price, in-stock sizes as tiny chips. No colour count; the colour
 * name only when the look switch asks for it. A
 * sale shows the new price in --oz-sale beside the struck old one, as /home.
 *
 * No hooks, so it renders from the landing's server grid and the catalog's
 * client browser alike; copy arrives as `labels`.
 */
export default function ZfCard({
  href,
  imageUrl,
  imageAlt,
  hoverImageUrl,
  name,
  colour,
  price,
  compareAtPrice,
  sizes,
  oneSize,
  highlighted,
  priority,
  imageSizes,
  labels,
}: {
  href: string;
  imageUrl: string | null;
  imageAlt: string;
  hoverImageUrl?: string | null;
  name: string;
  /** The colour's name; drawn only when the look says so (data-zf-colour). */
  colour?: string;
  price: number;
  compareAtPrice: number | null;
  /** In-stock sizes, in the scale's order. */
  sizes: string[];
  oneSize: boolean;
  /** Sizes the shopper filtered on: drawn in ink, and listed first. */
  highlighted?: readonly string[];
  priority?: boolean;
  /** next/image `sizes` for the grid this card sits in. */
  imageSizes: string;
  labels: ZfCardLabels;
}) {
  // Same emoji strip as /home's cards: some colour names carry a swatch emoji.
  const shade = colour?.replace(/[\p{Extended_Pictographic}\u{1F170}-\u{1F251}]/gu, "").trim();
  const onSale = compareAtPrice != null && compareAtPrice > price;
  const picked = new Set(highlighted ?? []);
  // A filtered size must never fall behind the "+N".
  const ordered = picked.size ? [...sizes.filter((s) => picked.has(s)), ...sizes.filter((s) => !picked.has(s))] : sizes;
  const shown = ordered.slice(0, MAX_SIZES);
  const rest = sizes.length - shown.length;

  return (
    <Link href={href} className="zf-card group">
      <span className="zf-card-img">
        {imageUrl && <Image src={imageUrl} alt={imageAlt} fill priority={priority} sizes={imageSizes} className="oz-zoom" />}
        {hoverImageUrl && <Image className="zf-card-alt" src={hoverImageUrl} alt="" fill sizes={imageSizes} />}
      </span>
      <span className="zf-card-title">
        <span className="zf-card-name">
          <Ltr>{name}</Ltr>
        </span>
        {shade && (
          <span className="zf-card-colour" dir="auto">
            {shade}
          </span>
        )}
      </span>
      <span className="zf-card-price">
        <Ltr className={onSale ? "zf-sale" : undefined}>{formatDZD(price)}</Ltr>
        {onSale && (
          <span className="zf-was">
            <span className="sr-only">{labels.was} </span>
            <Ltr>
              <s>{formatDZD(compareAtPrice!)}</s>
            </Ltr>
          </span>
        )}
      </span>
      {sizes.length > 0 && (
        <span className="zf-sizes">
          <span className="sr-only">{labels.sizes}: </span>
          {oneSize ? (
            <span className="zf-size">{labels.oneSize}</span>
          ) : (
            <>
              {/* Re-sorted back into scale order among the shown ones. */}
              {sizes
                .filter((s) => shown.includes(s))
                .map((s) => (
                  <span key={s} className="zf-size" data-on={picked.has(s) || undefined} dir="ltr">
                    {s}
                  </span>
                ))}
              {rest > 0 && (
                <span className="zf-size zf-size-more" dir="ltr">
                  {labels.more(rest)}
                </span>
              )}
            </>
          )}
        </span>
      )}
    </Link>
  );
}

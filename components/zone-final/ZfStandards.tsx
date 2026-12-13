import { getT } from "@/app/i18n/server";
import type { Locale } from "@/i18n.config";

const POINTS = ["authentic", "delivery", "cod", "swap"] as const;

/** zone-03's "Our standard", pared down: four short points on one ruled row. */
export default async function ZfStandards({ lng }: { lng: Locale }) {
  const { t } = await getT(lng, "home");

  return (
    <section aria-labelledby="zf-std" className="zf-sec">
      <div className="zf-wrap">
        <h2 id="zf-std" className="oz-heading zf-h2">
          <span className="zf-mask">
            <span>{t("zoneFinal.standards.heading")}</span>
          </span>
        </h2>
        <ol className="zf-std zf-reveal">
          {POINTS.map((key, i) => (
            <li key={key} className="zf-std-item">
              <span className="zf-std-n oz-label" dir="ltr" aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="zf-std-title">{t(`zoneFinal.standards.${key}.title`)}</span>
              <span className="zf-std-body">{t(`zoneFinal.standards.${key}.body`)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

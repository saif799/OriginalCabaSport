import Link from "next/link";
import { getT } from "@/app/i18n/server";
import { localePath, type Locale } from "@/i18n.config";
import { BRAND, SOCIAL } from "@/lib/storefront/seo";
import { CATALOG_PATHS } from "@/lib/storefront/catalogs";
import Ltr from "@/components/storefront/Ltr";
import { SOCIAL_ICONS } from "@/components/storefront/SocialIcons";

/**
 * /zone-alt-d's footer (ZdFooter): the catalog doors, how to reach the shop,
 * the wordmark at poster scale. Rebuilt here rather than imported because
 * ZdFooter only styles under .zd's own palette, and this one has to follow
 * the review switch's schemes; it also speaks fr/ar instead of English.
 */
export default async function ZfFooter({ lng }: { lng: Locale }) {
  const { t } = await getT(lng, "home");
  const wa = `https://wa.me/${BRAND.whatsapp}`;
  const catalogs = [
    { href: localePath(lng, CATALOG_PATHS.shoes), label: t("zone.nav.shoes") },
    { href: localePath(lng, CATALOG_PATHS.clothes), label: t("zone.nav.clothes") },
    { href: localePath(lng, CATALOG_PATHS.accessories), label: t("zone.nav.accessories") },
  ];

  // An unset SOCIAL url is dropped, never linked to "#".
  const socials = (["instagram", "facebook", "tiktok"] as const)
    .map((key) => ({ key, href: SOCIAL[key] }))
    .filter((s) => s.href);

  return (
    <footer className="zf-foot">
      <div className="zf-wrap">
        <div className="zf-foot-cols">
          <nav aria-label={t("zone.footer.shop")}>
            <h2 className="zf-foot-h oz-label">{t("zone.footer.shop")}</h2>
            <ul>
              {catalogs.map((c) => (
                <li key={c.label}>
                  <Link href={c.href} className="oz-link">
                    {c.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            <h2 className="zf-foot-h oz-label">{t("zone.footer.contact")}</h2>
            <ul>
              <li>
                <a href={wa} target="_blank" rel="noopener noreferrer" className="oz-link">
                  {t("zone.footer.whatsapp")} <Ltr>+{BRAND.whatsapp}</Ltr>
                </a>
              </li>
            </ul>
            {socials.length > 0 && (
              <div className="zf-foot-social">
                {socials.map(({ key, href }) => {
                  const Icon = SOCIAL_ICONS[key];
                  return (
                    <a
                      key={key}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t(`zone.footer.${key}`)}
                      title={t(`zone.footer.${key}`)}
                    >
                      <Icon aria-hidden width={18} height={18} strokeWidth={1.75} />
                    </a>
                  );
                })}
              </div>
            )}
          </div>
          <div>
            <h2 className="zf-foot-h oz-label">{t("zone.footer.delivery")}</h2>
            <p>{t("zone.footer.deliveryBody")}</p>
          </div>
        </div>
        <p className="oz-display zf-foot-big" dir="ltr" aria-hidden>
          Original Zone
        </p>
        <p className="zf-foot-base oz-label">
          © {new Date().getFullYear()} Original Zone · {t("zone.footer.rights")}
        </p>
      </div>
    </footer>
  );
}

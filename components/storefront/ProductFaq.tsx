import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { getStorefrontFaqs } from "@/lib/storefront/faq";
import { getT } from "@/app/i18n/server";
import type { Locale } from "@/i18n.config";
import type { Kind } from "@/lib/catalog/kinds";

/**
 * The product page's questions: a sentence-case heading over hairline-ruled
 * rows, question in ink, answer in the muted grey. Styles: `.zf-pdp-faq` in
 * components/zone-final/zf-product.css.
 */
export default async function ProductFaq({
  lng,
  kind,
}: {
  lng: Locale;
  kind: Kind;
}) {
  const { t } = await getT(lng, "faq");
  const faqs = await getStorefrontFaqs(lng, kind);

  return (
    <section className="zf-pdp-faq">
      <h2 className="oz-heading zf-pdp-h" style={{ marginBottom: "0.75rem" }}>
        {t("title")}
      </h2>
      <Accordion type="single" collapsible>
        {faqs.map((faq) => (
          <AccordionItem key={faq.id} value={`faq-${faq.id}`}>
            <AccordionTrigger>{faq.question}</AccordionTrigger>
            <AccordionContent>{faq.answer}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}

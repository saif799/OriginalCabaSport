"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Wallet, RotateCcw } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SelectGroup } from "@/components/ui/customSelect";
import { cn } from "@/lib/utils";
import { formatDZD, normalizeDigits } from "@/lib/format";
import { useDeliveryCoverage } from "@/lib/delivery/useDeliveryCoverage";
import type { OrderDraft } from "@/lib/orders/placeOrder";
import { BRAND, SOCIAL } from "@/lib/storefront/seo";
import { trackBeginCheckout } from "@/lib/storefront/analytics";
import { sizeWordContext } from "@/lib/storefront/catalogs";
import type { SizeScale } from "@/lib/catalog/kinds";
import Ltr from "@/components/storefront/Ltr";
import StepBadge from "@/components/storefront/StepBadge";
import CommuneCombobox from "@/components/storefront/CommuneCombobox";
import { Trans, useLocalePath, useT } from "@/app/i18n/client";

type SizeOption = {
  inventoryId: string;
  size: string;
  quantity: number;
  resolvedPrice: number;
};

const PHONE_REGEX = /^0[5-7]\d{8}$/;

/** The fields that can be wrong, in the order they sit on the page — the
 *  first invalid one in this order is the one scrolled to and focused. */
const FIELDS = ["nom_client", "telephone", "code_wilaya", "commune"] as const;
type Field = (typeof FIELDS)[number];
type FieldErrors = Partial<Record<Field, string>>;

/** One caption style for every field label, the delivery-mode label included. */
const FIELD_LABEL =
  "block pb-1.5 text-[11px] font-medium tracking-wider text-(--sf-muted) uppercase";
const FIELD_ERROR = "pt-1.5 text-xs text-(--sf-error)";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Before a size is picked the CTA is still live — it scrolls back to the size
 *  picker — so it reads as an outline action, not a greyed-out dead button. */
const CHOOSE_SIZE_CTA =
  "border border-(--sf-text) bg-transparent text-(--sf-text) hover:bg-(--sf-hover)";

/**
 * Design system §8.2. Fields are 56px tall (`h-14`), each with a visible
 * caption label above it and its error message beneath it (DESIGN.md
 * "Inputs": the message carries the error, never a red border). This is "step
 * 2", after SizeSelector's step 1 (a One Size Product has no step 1, so no
 * step number either); the submit CTA carries the running total so the price
 * is never a surprise on tap. A sticky mobile bar mirrors the same total + CTA
 * while the inline CTA is out of view.
 */
export default function OrderForm({
  shoeId,
  modelName,
  color,
  sizeScale,
  selectedSize,
  headlinePrice,
  onMissingSize,
}: {
  /** Carried only for the Meta pixel — one Meta "product" per colour variant. */
  shoeId: string;
  modelName: string;
  color: string;
  sizeScale: SizeScale;
  /** Already the one size for a One Size Product. */
  selectedSize: SizeOption | null;
  /** The product's headline price, shown on the sticky bar before a size is
   *  picked (a size can carry its own price). */
  headlinePrice: number;
  /** Called instead of blocking submit when no size is picked yet — scrolls
   *  the customer back up to SizeSelector rather than disabling the CTA. */
  onMissingSize: () => void;
}) {
  const { t } = useT("checkout");
  const localeHref = useLocalePath();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const ctaRef = useRef<HTMLButtonElement>(null);
  // The sticky bar mirrors the CTA only while the CTA itself is off-screen, so
  // the page never shows two order buttons at once. Starts hidden: on the first
  // paint the observer has not reported yet, and a bar that flashes in and back
  // out is worse than one that arrives a frame late.
  const [ctaInView, setCtaInView] = useState(true);
  useEffect(() => {
    const cta = ctaRef.current;
    if (!cta) return;
    // No observer (an old browser, jsdom): keep the bar always on, as it was
    // before the observer, rather than never showing it.
    if (typeof IntersectionObserver === "undefined") {
      setCtaInView(false);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setCtaInView(entry.isIntersecting),
      // The bar itself covers the bottom ~72px; a CTA hidden behind it is not
      // "in view".
      { rootMargin: "0px 0px -72px 0px" },
    );
    io.observe(cta);
    return () => io.disconnect();
  }, []);
  const [loading, setLoading] = useState(false);
  // Field errors sit under their field; `formError` is for what no field owns
  // (sold-out size, a failed request) and sits by the CTA, where the customer is.
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const formErrorRef = useRef<HTMLParagraphElement>(null);
  // Bumped on every failed submit so the effect below re-runs even when the
  // same field is invalid twice in a row.
  const [invalidAttempt, setInvalidAttempt] = useState(0);

  const clearFieldError = (field: Field) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  // After the messages have rendered: bring the first invalid field to the
  // middle of the screen (clear of the sticky nav and the sticky order bar)
  // and focus it. A submit from the sticky bar would otherwise change nothing
  // the customer can see.
  useEffect(() => {
    if (!invalidAttempt) return;
    const first = FIELDS.find((f) => fieldErrors[f]);
    if (first) {
      const el = document.getElementById(first);
      el?.scrollIntoView({
        block: "center",
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
      el?.focus({ preventScroll: true });
    } else if (formError) {
      formErrorRef.current?.scrollIntoView({
        block: "nearest",
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
    }
    // Only a new attempt should move the page, not every keystroke that
    // clears an error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidAttempt]);

  const [nomClient, setNomClient] = useState("");
  const [telephone, setTelephone] = useState("");
  const [codeWilaya, setCodeWilaya] = useState("");
  const [commune, setCommune] = useState("");
  const [stopDesk, setStopDesk] = useState<0 | 1>(0);

  // Commune first, mode second: the customer picks any commune the courier
  // serves, and the toggle below adapts to it. Filtering communes by the
  // selected mode instead would hide ~94% of them with no visible cause.
  const {
    wilayas,
    communeNames,
    fee,
    hasTarif,
    homeFee,
    deskFee,
    modeAvailable,
    wilayaSupports,
  } = useDeliveryCoverage("dhd", codeWilaya, stopDesk, {
    communeFilter: "any-mode",
  });

  // Before a commune is picked, fall back to the wilaya: some wilayas have no
  // stop desk at all, and the toggle should never flash as enabled there.
  const deskAvailable = commune
    ? modeAvailable(commune, "desk")
    : wilayaSupports("desk");

  useEffect(() => {
    if (!deskAvailable && stopDesk === 1) setStopDesk(0);
  }, [deskAvailable, stopDesk]);

  // A One Size customer picked no size, so none is named back to them.
  const oneSize = sizeScale === "one-size";
  const sizeContext = sizeWordContext(sizeScale);
  // Only a preselected One Size can be selected and sold out: a sold-out chip
  // cannot be picked.
  const soldOut = selectedSize?.quantity === 0;
  const ready = selectedSize != null && !soldOut;

  const productPrice = selectedSize?.resolvedPrice ?? 0;
  const total = productPrice + fee;
  // Until a wilaya's tarif is in, the fee is 0 and `total` is only the price:
  // every figure says "+ delivery" (or "price") rather than pass it off as
  // the total.
  const feeKnown = codeWilaya !== "" && hasTarif;
  const deliveryLabel =
    stopDesk === 1 ? t("delivery.deskShort") : t("delivery.home");

  // The product name, colour and size are catalog data and go into the message
  // verbatim, so the order stays readable in the shop's inbox whichever
  // language the customer checked out in.
  const productLabel = `${modelName} ${color}`;
  const whatsappMessage = encodeURIComponent(
    selectedSize && !oneSize
      ? t("whatsappMessage.withSize", {
          context: sizeContext,
          product: productLabel,
          size: selectedSize.size,
          total: formatDZD(total),
        })
      : t("whatsappMessage.withoutSize", { product: productLabel }),
  );
  const whatsappUrl = `https://wa.me/${BRAND.whatsapp}?text=${whatsappMessage}`;

  // Radix sets `dir` on its portalled list from its own context (default
  // LTR), not from <html>, so the page direction is handed to it explicitly.
  const [pageDir, setPageDir] = useState<"ltr" | "rtl">("ltr");
  useEffect(() => {
    setPageDir(document.documentElement.dir === "rtl" ? "rtl" : "ltr");
  }, []);

  const handleWilayaChange = (value: string) => {
    setCodeWilaya(value);
    setCommune("");
    clearFieldError("code_wilaya");
  };

  const handleStopDeskChange = (value: 0 | 1) => {
    if (value === 1 && !deskAvailable) return;
    setStopDesk(value);
  };

  // Radio pattern: one tab stop (the checked option); arrows move and select,
  // following the visual direction (ArrowLeft is "next" in RTL) and skipping
  // a disabled option.
  const modeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const handleModeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step =
      e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight")
        ? 1
        : e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft")
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const options: (0 | 1)[] = deskAvailable ? [0, 1] : [0];
    const at = options.indexOf(stopDesk);
    const next = options[(at + step + options.length) % options.length];
    setStopDesk(next);
    modeRefs.current[next]?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!selectedSize) {
      onMissingSize();
      return;
    }
    if (selectedSize.quantity === 0) {
      setFormError(t("errors.sizeOutOfStock", { context: sizeContext }));
      setInvalidAttempt((n) => n + 1);
      return;
    }
    // Every field at once, so the customer fixes the form in one pass rather
    // than meeting the errors one submit at a time.
    // Normalise before validating: an Arabic keyboard emits ٠٦… which the
    // ASCII-only PHONE_REGEX would otherwise reject outright.
    const normalizedPhone = normalizeDigits(telephone.trim());
    const errors: FieldErrors = {};
    if (!nomClient.trim()) errors.nom_client = t("errors.nameRequired");
    if (!PHONE_REGEX.test(normalizedPhone))
      errors.telephone = t("errors.phoneInvalid");
    if (!codeWilaya) errors.code_wilaya = t("errors.wilayaRequired");
    else if (!commune) errors.commune = t("errors.communeRequired");
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setInvalidAttempt((n) => n + 1);
      return;
    }

    // After validation, before the request: a click that bounced off a
    // validation error is not checkout intent. `productPrice`, not `total` —
    // the delivery fee is excluded here exactly as it is from Purchase, so the
    // two events are comparable.
    trackBeginCheckout({
      shoeId,
      contentName: modelName,
      size: selectedSize.size,
      value: selectedSize.resolvedPrice,
    });

    setLoading(true);
    try {
      const produit = `${modelName} ${color} ${selectedSize.size}`;
      const payload: OrderDraft = {
        nom_client: nomClient.trim(),
        telephone: normalizedPhone,
        telephone_2: null,
        // Address is never asked on the storefront — the owner confirms it by phone.
        adresse: "ville",
        commune,
        code_wilaya: codeWilaya,
        montant: String(total),
        remarque: null,
        type: 1,
        stop_desk: stopDesk,
        source: "storefront",
        provider: "dhd",
        produit,
        selectedSizeShoeId: [selectedSize.inventoryId],
        borrowerId: null,
      };
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.orderId) {
        // Locale-prefixed: the bare path would be caught by proxy.ts and
        // bounce an Arabic customer onto the French confirmation page.
        router.push(localeHref(`/order/${data.orderId}/confirm`));
      } else {
        setFormError(data?.error || t("errors.submitFailed"));
        setInvalidAttempt((n) => n + 1);
      }
    } catch {
      setFormError(t("errors.unexpected"));
      setInvalidAttempt((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="sf-body space-y-3"
    >
      <div className="flex items-baseline gap-3 pb-1">
        {!oneSize && (
          <StepBadge step={2} />
        )}
        <h2 className="text-lg font-medium md:text-xl">
          {t("form.heading")}
        </h2>
      </div>

      <div className="space-y-3">
        <div>
          <label htmlFor="nom_client" className={FIELD_LABEL}>
            {t("form.nameLabel")}
          </label>
          <Input
            id="nom_client"
            className="h-14"
            autoComplete="name"
            enterKeyHint="next"
            value={nomClient}
            onChange={(e) => {
              setNomClient(e.target.value);
              clearFieldError("nom_client");
            }}
            aria-invalid={fieldErrors.nom_client ? true : undefined}
            aria-describedby={
              fieldErrors.nom_client ? "nom_client-error" : undefined
            }
          />
          {fieldErrors.nom_client && (
            <p id="nom_client-error" className={FIELD_ERROR}>
              {fieldErrors.nom_client}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="telephone" className={FIELD_LABEL}>
            {t("form.phoneLabel")}
          </label>
          <Input
            id="telephone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            enterKeyHint="next"
            // Digits are an LTR run even on an RTL page; alignment still
            // follows the page direction.
            dir="ltr"
            className="h-14 text-start"
            value={telephone}
            onChange={(e) => {
              setTelephone(e.target.value);
              clearFieldError("telephone");
            }}
            placeholder={t("form.phonePlaceholder")}
            aria-invalid={fieldErrors.telephone ? true : undefined}
            aria-describedby={
              fieldErrors.telephone ? "telephone-error" : "telephone-hint"
            }
          />
          {/* The format hint stays put while typing; an error takes its place
              (the error names the same format). */}
          {fieldErrors.telephone ? (
            <p id="telephone-error" className={FIELD_ERROR}>
              {fieldErrors.telephone}
            </p>
          ) : (
            <p id="telephone-hint" className="pt-1.5 text-xs text-(--sf-muted)">
              {t("form.phoneHint")}
            </p>
          )}
        </div>

        <div className="flex justify-between gap-3">
          <div className="min-w-0 basis-1/2">
            <label htmlFor="code_wilaya" className={FIELD_LABEL}>
              {t("form.wilaya")}
            </label>
            <Select
              value={codeWilaya}
              onValueChange={handleWilayaChange}
              dir={pageDir}
            >
              <SelectTrigger
                id="code_wilaya"
                // shadcn sizes the trigger with data-[size=default]:h-9, which
                // outranks a bare h-14; matched so it stands as tall as the
                // commune field beside it.
                className="h-14 w-full data-[size=default]:h-14"
                aria-invalid={fieldErrors.code_wilaya ? true : undefined}
                aria-describedby={
                  fieldErrors.code_wilaya ? "code_wilaya-error" : undefined
                }
              >
                <SelectValue placeholder={t("form.choose")} />
              </SelectTrigger>
              {/* The list follows the page direction; the code leads (it is
                  what Algerians know a wilaya by, and typing it jumps there),
                  and the name is the courier's own Latin spelling — no Arabic
                  names exist in the coverage data — fenced in an isolate. */}
              <SelectContent className="sf-portal">
                <SelectGroup>
                  {wilayas.map((w) => (
                    <SelectItem key={w.wilayaId} value={String(w.wilayaId)}>
                      <span className="inline-flex min-w-0 items-baseline gap-1.5">
                        <Ltr className="inline-block min-w-[2ch] font-mono text-end tabular-nums">
                          {w.wilayaId}
                        </Ltr>
                        <span aria-hidden>-</span>
                        <Ltr className="truncate">{w.name}</Ltr>
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {fieldErrors.code_wilaya && (
              <p id="code_wilaya-error" className={FIELD_ERROR}>
                {fieldErrors.code_wilaya}
              </p>
            )}
          </div>
          <div className="min-w-0 basis-1/2">
            <label
              id="commune-label"
              htmlFor="commune"
              className={FIELD_LABEL}
            >
              {t("form.commune")}
            </label>
            {/* Searchable: a wilaya can hold dozens of communes. Picks from
                any commune the courier serves; the mode toggle adapts below. */}
            <CommuneCombobox
              id="commune"
              label={t("form.commune")}
              labelId="commune-label"
              value={commune}
              options={communeNames}
              placeholder={t("form.choose")}
              searchPlaceholder={t("form.communeSearch")}
              emptyText={t("form.communeEmpty")}
              disabled={!codeWilaya}
              invalid={!!fieldErrors.commune}
              describedBy={fieldErrors.commune ? "commune-error" : undefined}
              onChange={(value) => {
                setCommune(value);
                clearFieldError("commune");
              }}
            />
            {fieldErrors.commune && (
              <p id="commune-error" className={FIELD_ERROR}>
                {fieldErrors.commune}
              </p>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3 pb-1.5">
            <span className={cn(FIELD_LABEL, "pb-0")}>
              {t("delivery.modeLabel")}
            </span>
            <span className="text-[11px] text-(--sf-muted)">
              {codeWilaya && deskAvailable && hasTarif ? (
                <Trans
                  t={t}
                  i18nKey="delivery.feeHint"
                  values={{
                    homeFee: formatDZD(homeFee),
                    deskFee: formatDZD(deskFee),
                  }}
                  components={[<Ltr key="home" />, <Ltr key="desk" />]}
                />
              ) : (
                ""
              )}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label={t("delivery.modeLabel")}
            className="flex h-14 items-center gap-1 border border-(--sf-line) p-1"
            style={{ borderRadius: "var(--sf-radius)" }}
          >
            <button
              ref={(el) => {
                modeRefs.current[0] = el;
              }}
              type="button"
              role="radio"
              aria-checked={stopDesk === 0}
              tabIndex={stopDesk === 0 ? 0 : -1}
              onKeyDown={handleModeKeyDown}
              onClick={() => handleStopDeskChange(0)}
              className={cn(
                "flex h-full flex-1 items-center justify-center text-sm font-medium transition-colors",
                stopDesk === 0
                  ? "bg-(--sf-ink) text-(--sf-ink-fg)"
                  : "text-(--sf-text) hover:bg-(--sf-hover)",
              )}
              style={{ borderRadius: "var(--sf-radius-sm)" }}
            >
              {t("delivery.home")}
            </button>
            <button
              ref={(el) => {
                modeRefs.current[1] = el;
              }}
              type="button"
              role="radio"
              aria-checked={stopDesk === 1}
              tabIndex={stopDesk === 1 ? 0 : -1}
              disabled={!deskAvailable}
              aria-describedby={
                codeWilaya && !deskAvailable ? "desk-unavailable" : undefined
              }
              onKeyDown={handleModeKeyDown}
              onClick={() => handleStopDeskChange(1)}
              className={cn(
                "flex h-full flex-1 items-center justify-center text-sm font-medium transition-colors",
                !deskAvailable
                  ? "cursor-not-allowed text-(--sf-muted)"
                  : stopDesk === 1
                    ? "bg-(--sf-ink) text-(--sf-ink-fg)"
                    : "text-(--sf-text) hover:bg-(--sf-hover)",
              )}
              style={{ borderRadius: "var(--sf-radius-sm)" }}
            >
              {t("delivery.desk")}
            </button>
          </div>
          {/* The reason sits under the option it explains: the second half of
              the group, which is the desk side in either direction. */}
          {codeWilaya && !deskAvailable && (
            <p
              id="desk-unavailable"
              className="ms-[50%] ps-1 pt-1.5 text-xs text-(--sf-muted)"
            >
              {commune
                ? t("delivery.deskUnavailableCommune")
                : t("delivery.deskUnavailableWilaya")}
            </p>
          )}
        </div>

        <div className="pt-2">
          <h3 className="pb-3 text-sm font-medium text-(--sf-text)">
            {t("summary.heading")}
          </h3>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-(--sf-muted)">{t("summary.price")}</span>
              <Ltr>
                {selectedSize ? formatDZD(productPrice) : t("summary.empty")}
              </Ltr>
            </div>
            <div className="flex justify-between">
              <span className="text-(--sf-muted)">{t("summary.delivery")}</span>
              {codeWilaya ? (
                hasTarif ? (
                  <Ltr>{formatDZD(fee)}</Ltr>
                ) : (
                  <span>{t("summary.calculating")}</span>
                )
              ) : (
                <Ltr>{t("summary.empty")}</Ltr>
              )}
            </div>
            <div className="my-4 border-t border-(--sf-line)" />
            <div className="flex justify-between font-medium">
              <span>{t("summary.total")}</span>
              {!selectedSize ? (
                <Ltr>{t("summary.empty")}</Ltr>
              ) : feeKnown ? (
                <Ltr>{formatDZD(total)}</Ltr>
              ) : (
                <span>
                  <Trans
                    t={t}
                    i18nKey="summary.totalBeforeFee"
                    values={{ price: formatDZD(productPrice) }}
                    components={[<Ltr key="price" />]}
                  />
                </span>
              )}
            </div>
          </div>
        </div>

        {/* By the CTA, not the heading: that is where the customer is looking
            after a tap, and the effect above scrolls it in after a tap on the
            sticky bar. */}
        {formError && (
          <p
            ref={formErrorRef}
            role="alert"
            className="text-center text-xs text-(--sf-error)"
          >
            {formError}
          </p>
        )}

        <button
          ref={ctaRef}
          type="submit"
          disabled={loading || soldOut}
          className={cn(
            "flex w-full items-center justify-center gap-2 py-4 text-sm font-medium transition-colors disabled:pointer-events-none md:text-lg",
            ready
              ? "bg-(--sf-ink) text-(--sf-ink-fg) hover:bg-(--sf-text)"
              : soldOut
                ? "bg-(--sf-line) text-(--sf-muted)"
                : CHOOSE_SIZE_CTA,
          )}
          style={{ borderRadius: "var(--sf-radius)" }}
        >
          {loading ? (
            t("cta.loading")
          ) : soldOut ? (
            t("cta.soldOut")
          ) : ready ? (
            <>
              {/* One flex item, so the button's gap-2 separates the label from
                  the arrow — not the price from the label. */}
              <span>
                {feeKnown ? (
                  <Trans
                    t={t}
                    i18nKey="cta.order"
                    values={{ total: formatDZD(total) }}
                    components={[<Ltr key="total" />]}
                  />
                ) : (
                  <Trans
                    t={t}
                    i18nKey="cta.orderBeforeFee"
                    values={{ price: formatDZD(productPrice) }}
                    components={[<Ltr key="price" />]}
                  />
                )}
              </span>
              {/* Points "forward", which is leftward in RTL. */}
              <ArrowRight
                className="h-4 w-4 rtl:-scale-x-100"
                strokeWidth={1.8}
              />
            </>
          ) : (
            t("cta.chooseSize", { context: sizeContext })
          )}
        </button>

        {/* The CTA's own fine print, held tight under it: how it is paid,
            what if the size is wrong, and what happens after the tap (no
            address is asked here, so say who asks for it, and that nothing is
            paid yet). */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5 text-xs text-(--sf-muted)">
              <Wallet className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />
              {t("reassurance.cod")}
            </span>
            <span className="flex items-center gap-1.5 text-xs text-(--sf-muted)">
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />
              {t("reassurance.exchange", { context: sizeContext })}
            </span>
          </div>
          <p className="text-center text-xs text-balance text-(--sf-muted)">
            {t("reassurance.nextStep")}
          </p>
        </div>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 border border-(--sf-line) py-3.5 text-sm text-(--sf-text) transition-colors hover:bg-(--sf-hover)"
          style={{ borderRadius: "var(--sf-radius)" }}
        >
          {t("cta.whatsapp")}
        </a>

        {/* Evidence, not another claim: a shop you can walk into, and the
            shop's own feed — the feed only once the owner has put a real
            profile URL in SOCIAL. */}
        <div className="space-y-1">
          <p className="text-center text-xs text-balance text-(--sf-muted)">
            {t("reassurance.shop")}
          </p>
          {SOCIAL.instagram && (
            <a
              href={SOCIAL.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-center text-xs text-(--sf-muted) underline underline-offset-4 hover:text-(--sf-text)"
            >
              {t("reassurance.instagram")}
            </a>
          )}
        </div>
      </div>

      {/* Mirrors the CTA above while it is out of view on mobile. `inert`
          keeps the hidden bar out of the tab order and the accessibility tree. */}
      <div
        inert={ctaInView}
        className={cn(
          "sf-glass fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t px-4 py-3 transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] motion-reduce:transition-none lg:hidden",
          ctaInView && "translate-y-full",
        )}
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] text-(--sf-muted)">
              {selectedSize && feeKnown
                ? t("sticky.total")
                : t("sticky.priceBeforeFee")}
            </span>
            <Ltr className="sf-heading text-lg font-medium text-(--sf-accent)">
              {formatDZD(
                !selectedSize
                  ? headlinePrice
                  : feeKnown
                    ? total
                    : productPrice,
              )}
            </Ltr>
          </div>
          <span className="truncate text-[11px] text-(--sf-muted)">
            {!oneSize && (
              <>
                {selectedSize ? (
                  <Trans
                    t={t}
                    i18nKey="sticky.size"
                    context={sizeContext}
                    values={{ size: selectedSize.size }}
                    components={[<Ltr key="size" />]}
                  />
                ) : (
                  t("sticky.noSize", { context: sizeContext })
                )}{" "}
                ·{" "}
              </>
            )}
            {deliveryLabel}
          </span>
        </div>
        <button
          type="button"
          disabled={loading || soldOut}
          onClick={() => formRef.current?.requestSubmit()}
          className={cn(
            "shrink-0 px-5 py-3.5 text-sm font-medium transition-colors disabled:pointer-events-none",
            ready
              ? "bg-(--sf-ink) text-(--sf-ink-fg) hover:bg-(--sf-text)"
              : soldOut
                ? "bg-(--sf-line) text-(--sf-muted)"
                : CHOOSE_SIZE_CTA,
          )}
          style={{ borderRadius: "var(--sf-radius)" }}
        >
          {loading
            ? "…"
            : soldOut
              ? t("cta.soldOut")
              : ready
                ? t("cta.orderShort")
                : t("cta.chooseSizeShort", { context: sizeContext })}
        </button>
      </div>
    </form>
  );
}

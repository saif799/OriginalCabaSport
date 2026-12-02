"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { formatDA } from "@/lib/format";
import { formatShopDay } from "@/lib/shopTime";
import { addLine, basketDiscountForAsk, basketMath } from "@/lib/till/basket";
import type { TillColour, TillSize, TillSizeLine } from "@/lib/till/lookup";
import type { TillSaleView } from "@/lib/till/read";
import { buzz, chime } from "./sounds";
import {
  draftOf,
  freeLine,
  isShort,
  lineFromResume,
  lineFromSize,
  mathOf,
  newBasket,
  pausedOf,
  type BasketState,
  type Customer,
} from "./model";

export type PausedSummary = {
  id: string;
  pausedAt: string;
  pausedBy: string | null;
  pieces: number;
};

export type Confirmed = {
  saleNumber: number;
  shopDay: string;
  label: string;
  /** "Repayment 3 000 DA taken · Debt left 2 000 DA", when one rode along. */
  repayment: string | null;
};

/** A sale in Today's sales, with what voiding it would leave overpaid. */
export type TodaySale = TillSaleView & { repaidBeyondIfVoided?: number };

export type FailedScan = { message: string };

async function request<T>(
  url: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

const post = (url: string, body: unknown) =>
  request(url, { method: "POST", body: JSON.stringify(body) });

/** How often the header counts re-read the server while the page is open. */
const REFRESH_MS = 20_000;
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * Everything the Till screen remembers and does. The server decides every
 * number that is stored; this holds the Basket the seller is building and the
 * lists the header counts (Paused Baskets, today's sales).
 */
export function useTill() {
  const [basket, setBasket] = useState<BasketState>(newBasket);
  const basketRef = useRef(basket);
  basketRef.current = basket;

  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [colour, setColour] = useState<TillColour | null>(null);
  const colourRef = useRef(colour);
  colourRef.current = colour;
  const [sizePicker, setSizePicker] = useState<TillColour | null>(null);
  const [failedScan, setFailedScan] = useState<FailedScan | null>(null);
  const [results, setResults] = useState<TillColour[]>([]);
  const [paused, setPaused] = useState<PausedSummary[]>([]);
  const [today, setToday] = useState<TodaySale[]>([]);
  // The picked Customer's Debt, tagged with whose it is so a slow answer for
  // someone no longer picked is never shown against the new one.
  const [debtOf, setDebtOf] = useState<{ customerId: string; debt: number } | null>(null);
  const [debtVersion, setDebtVersion] = useState(0);
  const customerId = basket.customer?.id ?? null;
  const debt =
    customerId && debtOf?.customerId === customerId ? debtOf.debt : null;
  const debtRef = useRef(debt);
  debtRef.current = debt;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const searchSeq = useRef(0);

  const refresh = useCallback(async () => {
    try {
      // The lookup panel's counts move with every sale and void.
      const shown = colourRef.current;
      const [p, t, c] = await Promise.all([
        request<{ baskets: PausedSummary[] }>("/api/till/paused"),
        request<{ sales: TodaySale[] }>("/api/till/sales/today"),
        shown
          ? request<{ colours: TillColour[] }>(
              `/api/till/products?id=${encodeURIComponent(shown.id)}`,
            )
          : null,
      ]);
      if (c?.ok && c.data.colours[0]) setColour(c.data.colours[0]);
      if (p.ok) setPaused(p.data.baskets);
      if (t.ok) setToday(t.data.sales);
    } catch {
      /* offline: the counts stay as they were */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  // Read the picked Customer's Debt afresh whenever who is picked changes, and
  // when a Repayment was just taken.
  useEffect(() => {
    if (!customerId) return;
    let live = true;
    request<{ debt?: number }>(`/api/customers/${customerId}`)
      .then(({ ok, data }) => {
        if (live && ok && typeof data.debt === "number") {
          setDebtOf({ customerId, debt: data.debt });
        }
      })
      .catch(() => {
        /* offline: the Debt stays unknown and the server still checks */
      });
    return () => {
      live = false;
    };
  }, [customerId, debtVersion]);

  /** A new Basket replaces whatever came before: used by Confirm, Pause, Cancel. */
  const startNew = useCallback(() => {
    setBasket(newBasket());
    setConfirmed(null);
  }, []);

  // ── The box ────────────────────────────────────────────────────────────

  const failScan = useCallback((message: string) => {
    buzz();
    setFailedScan({ message });
  }, []);

  const addSize = useCallback(
    (from: TillColour, size: TillSize) => {
      if (confirmed) setConfirmed(null);
      const base = confirmed ? newBasket() : basketRef.current;
      const line = lineFromSize(from, size);
      const lines = addLine(base.lines, line);
      setBasket({ ...base, lines });

      const merged = lines.find((l) => l.key === line.key)!;
      if (isShort(merged)) {
        toast.warning(
          size.quantity <= 0
            ? `${from.modelName} ${size.size}: none held. Sold anyway.`
            : `${from.modelName} ${size.size}: only ${size.quantity} held.`,
        );
      } else {
        toast(`Added ${from.modelName} · ${from.color} · ${size.size}`);
      }
    },
    [confirmed],
  );

  const pickColour = useCallback(
    (picked: TillColour) => {
      setColour(picked);
      setFailedScan(null);
      setResults([]);
      if (picked.sizes.length === 0) {
        toast.error(`${picked.modelName} ${picked.color} has no sizes yet.`);
      } else if (picked.sizeScale === "one-size" && picked.sizes.length === 1) {
        addSize(picked, picked.sizes[0]);
      } else {
        setSizePicker(picked);
      }
    },
    [addSize],
  );

  const scan = useCallback(
    async (raw: string) => {
      const value = raw.trim();
      if (!value) return;
      setResults([]);
      if (!/^\d{6}$/.test(value)) {
        failScan(`"${value}" is not a Product Code.`);
        return;
      }
      try {
        const { ok, data } = await request<{ colours: TillColour[] }>(
          `/api/till/products?code=${value}`,
        );
        const found = ok ? data.colours[0] : undefined;
        if (found) pickColour(found);
        else failScan(`No item has the code ${value}.`);
      } catch {
        failScan("Could not reach the server. Scan again.");
      }
    },
    [failScan, pickColour],
  );

  /** Live name search; `query` empty clears the list. */
  const search = useCallback(async (query: string) => {
    const seq = ++searchSeq.current;
    const q = query.trim();
    if (!q || /^\d+$/.test(q)) {
      setResults([]);
      return;
    }
    try {
      const { ok, data } = await request<{ colours: TillColour[] }>(
        `/api/till/products?q=${encodeURIComponent(q)}`,
      );
      // A slower, older answer must not overwrite a newer one.
      if (seq === searchSeq.current && ok) setResults(data.colours);
    } catch {
      /* the list just stays as it was */
    }
  }, []);

  const openColourById = useCallback(
    async (id: string) => {
      try {
        const { ok, data } = await request<{ colours: TillColour[] }>(
          `/api/till/products?id=${encodeURIComponent(id)}`,
        );
        if (ok && data.colours[0]) {
          setColour(data.colours[0]);
          setFailedScan(null);
        }
      } catch {
        toast.error("Could not open that colour.");
      }
    },
    [],
  );

  // ── The Basket ─────────────────────────────────────────────────────────

  const update = useCallback((change: (b: BasketState) => BasketState) => {
    setBasket((b) => change(b));
  }, []);

  const setQuantity = useCallback(
    (key: string, quantity: number) => {
      if (!Number.isFinite(quantity)) return;
      const next = Math.max(1, Math.floor(quantity));
      update((b) => ({
        ...b,
        lines: b.lines.map((l) => (l.key === key ? { ...l, quantity: next } : l)),
      }));
      const line = basketRef.current.lines.find((l) => l.key === key);
      if (line && line.held !== null && next > line.held) {
        toast.warning(`${line.label} ${line.detail}: only ${line.held} held.`);
      }
    },
    [update],
  );

  /** "" charges the List Price again; a number is the price typed. */
  const setPrice = useCallback(
    (key: string, text: string) => {
      const typed = text.trim() === "" ? null : Math.floor(Number(text));
      if (typed !== null && !Number.isFinite(typed)) return;
      update((b) => ({
        ...b,
        lines: b.lines.map((l) =>
          l.key === key ? { ...l, chargedPrice: typed } : l,
        ),
      }));
    },
    [update],
  );

  const removeLine = useCallback(
    (key: string) =>
      update((b) => ({ ...b, lines: b.lines.filter((l) => l.key !== key) })),
    [update],
  );

  const addFree = useCallback(
    (name: string, price: number, quantity: number) => {
      const base = confirmed ? newBasket() : basketRef.current;
      setConfirmed(null);
      setFailedScan(null);
      setBasket({ ...base, lines: [...base.lines, freeLine(name, price, quantity)] });
      toast(`Added free line: ${name.trim()}`);
    },
    [confirmed],
  );

  /** Typing the Total to ask works the Basket Discount out; "" removes it. */
  const setAsk = useCallback(
    (text: string) => {
      update((b) => {
        const ask = text.trim() === "" ? null : Math.floor(Number(text));
        if (ask === null || !Number.isFinite(ask)) {
          return { ...b, askText: text.trim() === "" ? "" : b.askText, basketDiscount: 0 };
        }
        const { subtotal } = basketMath({
          lines: b.lines,
          basketDiscount: 0,
          payment: "cash",
          cash: 0,
          hasCustomer: false,
        });
        return {
          ...b,
          askText: text,
          basketDiscount: basketDiscountForAsk(subtotal, ask),
        };
      });
    },
    [update],
  );

  const setPayment = useCallback(
    (payment: BasketState["payment"]) => update((b) => ({ ...b, payment })),
    [update],
  );
  const setCash = useCallback(
    (cash: number) => update((b) => ({ ...b, cash: Math.max(0, Math.floor(cash) || 0) })),
    [update],
  );
  /** A new Customer starts with no extra cash typed: it was for the last one's Debt. */
  const setCustomer = useCallback(
    (picked: (Customer & { debt?: number }) | null) => {
      const customer = picked
        ? { id: picked.id, name: picked.name, phone: picked.phone }
        : null;
      if (picked && typeof picked.debt === "number") {
        setDebtOf({ customerId: picked.id, debt: picked.debt });
      }
      update((b) =>
        b.customer?.id === customer?.id
          ? { ...b, customer }
          : { ...b, customer, repayment: 0 },
      );
    },
    [update],
  );
  const setRepayment = useCallback(
    (amount: number) =>
      update((b) => ({ ...b, repayment: Math.max(0, Math.floor(amount) || 0) })),
    [update],
  );
  const reloadDebt = useCallback(() => setDebtVersion((v) => v + 1), []);

  // ── Confirm, Pause, Cancel ─────────────────────────────────────────────

  const confirm = useCallback(async () => {
    if (busyRef.current) return;
    const current = basketRef.current;
    const problems = mathOf(current, debtRef.current).problems;
    if (problems.length > 0) {
      toast.error(problems[0].message);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const { ok, status, data } = await post("/api/till/sales", draftOf(current));
      const body = data as {
        error?: string;
        reason?: string;
        message?: string;
        problems?: { message: string }[];
        fresh?: { inventoryId: string; listPrice: number | null }[];
        sale?: { saleNumber: number; shopDay: string };
        repayment?: { amount: number; debt: number } | null;
        oversold?: { inventoryId: string; requested: number; taken: number }[];
      };
      if (ok && body.sale) {
        chime();
        setConfirmed({
          saleNumber: body.sale.saleNumber,
          shopDay: body.sale.shopDay,
          label: `Sale ${body.sale.saleNumber} of ${formatShopDay(body.sale.shopDay)}`,
          repayment: body.repayment
            ? `Repayment ${formatDA(body.repayment.amount)} taken · Debt left ${formatDA(body.repayment.debt)}`
            : null,
        });
        for (const over of body.oversold ?? []) {
          const line = current.lines.find((l) => l.inventoryId === over.inventoryId);
          toast.warning(
            `${line ? `${line.label} ${line.detail}` : "A piece"} sold ${over.requested}, the count held ${over.taken}. Fix the count.`,
            { duration: 12_000 },
          );
        }
        setBasket(newBasket());
        void refresh();
      } else if (status === 409 && body.fresh) {
        const fresh = new Map(body.fresh.map((f) => [f.inventoryId, f.listPrice]));
        setBasket((b) => ({
          ...b,
          lines: b.lines.map((l) =>
            l.inventoryId && fresh.has(l.inventoryId)
              ? { ...l, listPrice: fresh.get(l.inventoryId) ?? null }
              : l,
          ),
        }));
        toast.error("A price changed since it was added. Check the new prices, then confirm again.");
      } else {
        toast.error(
          body.problems?.[0]?.message ?? body.message ?? body.error ?? "The sale was not recorded.",
        );
      }
    } catch {
      // Same id on the retry, so a sale that did land is returned, not doubled.
      toast.error("Connection lost. Press Confirm again: it will not be recorded twice.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [refresh]);

  const pause = useCallback(async () => {
    const current = basketRef.current;
    if (current.lines.length === 0) {
      toast("Nothing to pause.");
      return;
    }
    try {
      const { ok, data } = await post("/api/till/paused", pausedOf(current));
      if (!ok) throw new Error((data as { error?: string }).error);
      startNew();
      toast("Basket paused");
      void refresh();
    } catch {
      toast.error("Could not pause the Basket.");
    }
  }, [refresh, startNew]);

  const cancel = useCallback(() => {
    startNew();
    toast("Basket cancelled");
  }, [startNew]);

  const resume = useCallback(
    async (id: string) => {
      try {
        const { ok, status, data } = await post(`/api/till/paused/${id}/resume`, {});
        const body = data as {
          error?: string;
          basketDiscount: number;
          payment: BasketState["payment"];
          cash: number;
          customer: Customer | null;
          lines: (
            | { freeName: string; quantity: number; chargedPrice: number | null }
            | { quantity: number; chargedPrice: number | null; size: TillSizeLine }
          )[];
          dropped: number;
          id: string;
        };
        if (!ok) {
          toast.error(
            status === 404
              ? "Already resumed or cancelled on another Till."
              : (body.error ?? "Could not resume the Basket."),
          );
          void refresh();
          return;
        }
        // An open Basket is set aside in the resumed one's place, not lost.
        const open = basketRef.current;
        if (open.lines.length > 0) {
          const parked = await post("/api/till/paused", pausedOf(open));
          if (!parked.ok) {
            // The resumed Basket is already off the shelf: put it back rather
            // than lose either of the two.
            await post("/api/till/paused", {
              id: body.id,
              basket: {
                lines: body.lines.map((line) =>
                  "size" in line
                    ? { inventoryId: line.size.inventoryId, quantity: line.quantity, chargedPrice: line.chargedPrice }
                    : line,
                ),
                basketDiscount: body.basketDiscount,
                payment: body.payment,
                cash: body.cash,
                customerId: body.customer?.id ?? null,
              },
            });
            toast.error("The open Basket could not be paused, so nothing was resumed.");
            void refresh();
            return;
          }
        }
        const lines = body.lines.map((line) =>
          "size" in line
            ? lineFromResume(line)
            : { ...freeLine(line.freeName, line.chargedPrice ?? 0, line.quantity), chargedPrice: line.chargedPrice },
        );
        setConfirmed(null);
        setBasket({
          id: body.id,
          lines,
          basketDiscount: body.basketDiscount,
          // The field shows the total as charged while a discount stands.
          askText: "",
          payment: body.payment,
          cash: body.cash,
          customer: body.customer,
          repayment: 0,
          repaymentId: crypto.randomUUID(),
        });
        if (body.dropped > 0) {
          toast.warning(`${body.dropped} line(s) dropped: that size no longer exists.`);
        } else {
          toast("Basket resumed");
        }
        void refresh();
      } catch {
        toast.error("Could not resume the Basket.");
      }
    },
    [refresh],
  );

  const discardPaused = useCallback(
    async (id: string) => {
      try {
        const { ok, data } = await request<{ error?: string }>(`/api/till/paused/${id}`, {
          method: "DELETE",
        });
        toast(ok ? "Paused Basket cancelled" : (data.error ?? "Could not cancel it."));
      } catch {
        toast.error("Could not cancel it.");
      }
      void refresh();
    },
    [refresh],
  );

  const voidSale = useCallback(
    async (id: string) => {
      try {
        const { ok, data } = await post(`/api/till/sales/${id}/void`, {});
        toast(
          ok
            ? "Sale voided: pieces back in stock"
            : ((data as { error?: string }).error ?? "Could not void the sale."),
        );
      } catch {
        toast.error("Could not void the sale.");
      }
      void refresh();
    },
    [refresh],
  );

  return {
    basket,
    confirmed,
    colour,
    sizePicker,
    failedScan,
    results,
    paused,
    today,
    busy,
    /** The picked Customer's Debt; null with no Customer, or while it loads. */
    debt,
    math: mathOf(basket, debt),
    actions: {
      scan,
      search,
      pickColour,
      addSize,
      openColourById,
      closeSizePicker: () => setSizePicker(null),
      clearFailedScan: () => setFailedScan(null),
      setQuantity,
      setPrice,
      removeLine,
      addFree,
      setAsk,
      setPayment,
      setCash,
      setCustomer,
      setRepayment,
      reloadDebt,
      confirm,
      pause,
      cancel,
      resume,
      discardPaused,
      voidSale,
      refresh,
      startNew,
    },
  };
}

export type Till = ReturnType<typeof useTill>;

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, HandCoins, Keyboard, Pause, PlusSquare, Tags } from "lucide-react";

import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { CustomerPicker } from "@/components/customers/CustomerPicker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Toaster } from "@/components/ui/sonner";
import { formatDA } from "@/lib/format";
import { formatShopDay } from "@/lib/shopTime";
import { cn } from "@/lib/utils";
import { BasketTable, DoneCard } from "./BasketTable";
import { ItemBox } from "./ItemBox";
import { ItemPanel } from "./ItemPanel";
import { Key } from "./KindBadge";
import { ConfirmButton, PaymentPanel } from "./PaymentPanel";
import { RepaymentDialog } from "./RepaymentDialog";
import { SizeDialog } from "./SizeDialog";
import { FreeLineDialog, PausedDialog, TodaysSalesDialog, linesOf, todayCount } from "./TillDialogs";
import { TILL_TOASTER, toast } from "./toast";
import { useTill, type PausedSummary, type TodaySale } from "./useTill";

type Layout = "cockpit" | "counter";
const LAYOUT_KEY = "till-layout";
const LAYOUTS: { value: Layout; label: string; title: string }[] = [
  { value: "cockpit", label: "Cockpit", title: "The scanned item and its sizes beside the Basket" },
  { value: "counter", label: "Counter", title: "A wide Basket; sizes are asked in a pop-up" },
];

/** True while the keyboard is writing into something, so a digit is not a scan. */
function isEditable(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.isContentEditable ||
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  );
}

const SHORTCUTS: [string, string][] = [
  ["Scan, or 6 digits + Enter", "Add the item on the Label"],
  ["Digits typed anywhere", "Land in the scan box"],
  ["A name, ↑ ↓, Enter", "Pick a match (Enter alone takes the only one)"],
  ["A size + Enter", "Pick the size of the item waiting on one (\"42\", \"xl\")"],
  ["Esc", "Close the match list, stop waiting on a size, or close a pop-up"],
  ["F1", "Confirm the sale"],
  ["F2", "Pause the Basket"],
  ["F3", "Paused Baskets"],
  ["F4", "Throw the Basket away (F4 again to be sure)"],
  ["?", "This list"],
];

/**
 * The Till: whoever is signed in rings up Till Sales here. The server decides
 * every stored number; this screen holds the Basket and the keyboard.
 *
 * Keyboard: the scan box always owns focus (after every click, pop-up and
 * toast), digits typed anywhere land in it, and F1 Confirm / F2 Pause /
 * F3 Paused list / F4 Throw away work without Chrome opening Help or Find.
 * "?" lists them all.
 *
 * It does not render through AdminPage: it is a full-width working screen with
 * its own toolbar, not a titled page of content (see till/page.tsx).
 */
export function TillScreen({
  sellerName,
  today,
}: {
  sellerName: string;
  /** The shop day, `YYYY-MM-DD`. */
  today: string;
}) {
  const till = useTill();
  const { actions } = till;
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [layout, setLayoutState] = useState<Layout>("cockpit");
  const [freeOpen, setFreeOpen] = useState(false);
  const [freeCode, setFreeCode] = useState<string | undefined>(undefined);
  const [pausedOpen, setPausedOpen] = useState(false);
  const [todayOpen, setTodayOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [repaymentOpen, setRepaymentOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [cancelAsk, setCancelAsk] = useState(false);
  const [voidAsk, setVoidAsk] = useState<TodaySale | null>(null);
  const [discardAsk, setDiscardAsk] = useState<PausedSummary | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LAYOUT_KEY);
      if (saved === "cockpit" || saved === "counter") setLayoutState(saved);
    } catch {
      /* storage blocked: the default */
    }
  }, []);

  const setLayout = (next: Layout) => {
    setLayoutState(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      /* storage blocked */
    }
  };

  // The Cockpit asks for a size in its own panel and box; only the Counter
  // pops the sizes up (they are nowhere else on its screen).
  const sizePopup = layout === "counter" ? till.sizePicker : null;
  const awaitingSize = layout === "cockpit" ? till.sizePicker : null;

  const dialogOpen =
    sizePopup !== null ||
    freeOpen ||
    pausedOpen ||
    todayOpen ||
    customerOpen ||
    repaymentOpen ||
    keysOpen ||
    cancelAsk ||
    voidAsk !== null ||
    discardAsk !== null;
  const dialogOpenRef = useRef(dialogOpen);
  dialogOpenRef.current = dialogOpen;

  const focusScan = useCallback(() => inputRef.current?.focus(), []);

  /** Closing any pop-up puts focus back in the box, never on a button. */
  const closeFocus = useCallback(
    (event: Event) => {
      event.preventDefault();
      focusScan();
    },
    [focusScan],
  );

  const openFreeLine = (code?: string) => {
    setFreeCode(code);
    setFreeOpen(true);
  };

  // The box takes focus back after every click, and digits typed anywhere land
  // in it. Both stand down while a pop-up is open or something else is being
  // typed into: a digit in the Customer picker must never reach the box.
  useEffect(() => {
    const onClick = () => {
      setTimeout(() => {
        if (!dialogOpenRef.current && !isEditable(document.activeElement)) focusScan();
      }, 0);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (dialogOpenRef.current || isEditable(event.target as Element)) return;
      if (event.key === "?") {
        event.preventDefault();
        setKeysOpen(true);
      } else if (/^\d$/.test(event.key)) {
        focusScan();
      }
    };
    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [focusScan]);

  // F1–F4, in the capture phase with preventDefault so Chrome's Help (F1) and
  // Find (F3) never open — and always prevented, even with a pop-up open, since
  // the Customer picker stops keys only in the bubble phase. They act only when
  // no pop-up is open, except F4 inside the throw-away question, which confirms it.
  const handlers = useRef({ confirm: () => {}, pause: () => {}, list: () => {}, cancel: () => {} });
  handlers.current = {
    // A price or quantity still being typed commits on blur: take focus off it
    // and let that land before Confirm reads the Basket, or F1 would charge the
    // number from before the keystroke.
    confirm: () => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      setTimeout(() => {
        void actions.confirm();
        focusScan();
      }, 0);
    },
    pause: () => void actions.pause(),
    list: () => {
      void actions.refresh();
      setPausedOpen(true);
    },
    cancel: () => {
      if (cancelAsk) {
        setCancelAsk(false);
        actions.cancel();
        focusScan();
      } else if (till.basket.lines.length === 0) {
        toast("The Basket is empty.");
      } else {
        setCancelAsk(true);
      }
    },
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const which = { F1: "confirm", F2: "pause", F3: "list", F4: "cancel" }[event.key] as
        | "confirm"
        | "pause"
        | "list"
        | "cancel"
        | undefined;
      if (!which) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const cancelQuestion = which === "cancel" && cancelAskRef.current;
      if (dialogOpenRef.current && !cancelQuestion) return;
      handlers.current[which]();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const cancelAskRef = useRef(cancelAsk);
  cancelAskRef.current = cancelAsk;

  const basketPanel = (dense?: boolean) =>
    till.confirmed ? (
      <DoneCard confirmed={till.confirmed} onNew={actions.startNew} />
    ) : (
      <BasketTable till={till} onDone={focusScan} dense={dense} />
    );
  // Once a sale is recorded the recap stands alone: no live Confirm beside it
  // until the next scan starts a new Basket.
  const payment = till.confirmed ? null : (
    <PaymentPanel
      till={till}
      onPickCustomer={() => setCustomerOpen(true)}
      onCancel={() => handlers.current.cancel()}
    />
  );
  const itemBox = (
    <ItemBox
      till={till}
      inputRef={inputRef}
      onFreeLine={openFreeLine}
      awaitingSize={awaitingSize}
      onCancelSize={actions.closeSizePicker}
    />
  );
  const liveToday = till.today.filter((sale) => !sale.voided).length;
  // On a wide screen the side panel is capped at the viewport and scrolls
  // inside, its Confirm pinned to its foot (PaymentPanel) — hence no bottom
  // padding while the payment is in it. The cap is measured from where the
  // panel starts before the page scrolls (below the header and title, ~9rem),
  // not from where it sticks, or Confirm starts out below the fold.
  const aside = cn(
    "h-fit min-w-0 rounded-md border p-4",
    "lg:sticky lg:top-20 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto",
    payment && "lg:pb-0",
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-medium tracking-tight">Till</h1>
          <p className="text-sm text-muted-foreground">
            Selling as <span className="font-medium text-foreground">{sellerName}</span> ·{" "}
            {formatShopDay(today)}
          </p>
        </div>
        {/* One quiet row: every tool here is a door, none outranks the sale. */}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => openFreeLine()}>
            <PlusSquare className="size-4" />
            Free line
          </Button>
          <Button variant="outline" onClick={() => handlers.current.list()}>
            <Pause className="size-4" />
            Paused <Count n={till.paused.length} />
            <Key k="F3" />
          </Button>
          <Button variant="outline" onClick={() => setRepaymentOpen(true)}>
            <HandCoins className="size-4" />
            Repayment
          </Button>
          <Button variant="outline" onClick={() => setTodayOpen(true)}>
            <CalendarDays className="size-4" />
            Today&apos;s sales <Count n={liveToday} />
          </Button>
          {/* A new tab, so an open Basket stays where it is (issue #48). */}
          <Button variant="outline" asChild>
            <a href="/admin/till/labels" target="_blank" rel="noopener">
              <Tags className="size-4" />
              Labels
            </a>
          </Button>
          <div
            className="flex rounded-md border p-0.5 text-xs"
            role="radiogroup"
            aria-label="Layout"
          >
            {LAYOUTS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={layout === option.value}
                title={`${option.title} (remembered on this browser)`}
                onClick={() => setLayout(option.value)}
                className={cn(
                  "rounded px-2.5 py-1.5 transition-colors",
                  layout === option.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="[@media(pointer:coarse)]:hidden"
            onClick={() => setKeysOpen(true)}
          >
            <Keyboard className="size-4" />
          </Button>
        </div>
      </div>

      {layout === "cockpit" ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_minmax(420px,560px)]">
          <main className="min-w-0 space-y-4">
            {itemBox}
            <ItemPanel till={till} awaitingSize={awaitingSize !== null} />
          </main>
          <aside className={cn(aside, "space-y-4")}>
            {basketPanel(true)}
            {payment}
          </aside>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="min-w-0 space-y-4">
            {itemBox}
            {basketPanel()}
          </div>
          {payment && <aside className={aside}>{payment}</aside>}
        </div>
      )}

      {/* Below lg the side panel stacks under the item, a long scroll away:
          Confirm rides at the foot of the screen instead, once there is
          something to sell. */}
      {payment && till.basket.lines.length > 0 && (
        <div className="sticky bottom-0 z-20 -mx-4 mt-4 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:-mx-8 md:px-8 lg:hidden">
          <ConfirmButton till={till} />
        </div>
      )}

      <Toaster id={TILL_TOASTER} position="top-center" />

      <SizeDialog
        colour={sizePopup}
        onClose={() => {
          actions.closeSizePicker();
          focusScan();
        }}
        onPick={(size) => {
          if (till.sizePicker) actions.addSize(till.sizePicker, size);
          actions.closeSizePicker();
          focusScan();
        }}
        onScan={(code) => {
          actions.closeSizePicker();
          focusScan();
          void actions.scan(code);
        }}
      />

      <FreeLineDialog
        open={freeOpen}
        code={freeCode}
        onOpenChange={setFreeOpen}
        onCloseAutoFocus={closeFocus}
        onAdd={actions.addFree}
      />
      <PausedDialog
        open={pausedOpen}
        onOpenChange={setPausedOpen}
        onCloseAutoFocus={closeFocus}
        paused={till.paused}
        onResume={(id) => void actions.resume(id)}
        onDiscard={setDiscardAsk}
      />
      <TodaysSalesDialog
        open={todayOpen}
        onOpenChange={setTodayOpen}
        onCloseAutoFocus={closeFocus}
        sales={till.today}
        onVoid={(sale) => setVoidAsk(sale)}
      />
      <CustomerPicker
        open={customerOpen}
        onOpenChange={setCustomerOpen}
        onPick={(customer) => {
          actions.setCustomer(customer);
          setCustomerOpen(false);
        }}
        onCloseAutoFocus={closeFocus}
      />

      <RepaymentDialog
        open={repaymentOpen}
        onOpenChange={setRepaymentOpen}
        onCloseAutoFocus={closeFocus}
        onTaken={(customerId) => {
          if (till.basket.customer?.id === customerId) actions.reloadDebt();
          // Today's void warnings read the Customer's Repayments: re-read them.
          void actions.refresh();
        }}
      />

      <Dialog open={keysOpen} onOpenChange={setKeysOpen}>
        <DialogContent className="sm:max-w-lg" onCloseAutoFocus={closeFocus}>
          <DialogHeader>
            <DialogTitle>Keyboard</DialogTitle>
            <DialogDescription>
              The scan box always has the keyboard back after a click or a pop-up.
            </DialogDescription>
          </DialogHeader>
          <dl className="divide-y text-sm">
            {SHORTCUTS.map(([keys, does]) => (
              <div key={keys} className="flex justify-between gap-4 py-2">
                <dt className="font-mono font-medium">{keys}</dt>
                <dd className="text-right text-muted-foreground">{does}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelAsk}
        onOpenChange={setCancelAsk}
        title="Throw this Basket away?"
        description="Nothing is recorded. Press F4 again to throw it away, Esc to keep it."
        confirmLabel="Throw it away"
        cancelLabel="Keep it"
        destructive
        onConfirm={() => {
          actions.cancel();
          focusScan();
        }}
      />
      <ConfirmDialog
        open={discardAsk !== null}
        onOpenChange={(open) => !open && setDiscardAsk(null)}
        title={`Throw away ${discardAsk?.customerName ? `${discardAsk.customerName}'s` : "this"} paused Basket?`}
        description={
          discardAsk
            ? `${discardAsk.items.join(" · ") || `${discardAsk.pieces} pieces`}${
                discardAsk.total !== null ? ` — ${formatDA(discardAsk.total)}` : ""
              }. Paused by ${discardAsk.pausedBy ?? "someone"}: their customer may still be coming back. Nothing is recorded.`
            : undefined
        }
        confirmLabel="Throw it away"
        cancelLabel="Keep it"
        destructive
        onConfirm={() => {
          if (discardAsk) void actions.discardPaused(discardAsk.id);
          setDiscardAsk(null);
        }}
      />
      <ConfirmDialog
        open={voidAsk !== null}
        onOpenChange={(open) => !open && setVoidAsk(null)}
        title={voidAsk ? `Void sale ${voidAsk.saleNumber} of ${formatShopDay(voidAsk.shopDay)}?` : "Void this sale?"}
        description={voidAsk ? <VoidSummary sale={voidAsk} /> : undefined}
        confirmLabel="Void sale"
        cancelLabel="Keep sale"
        destructive
        onConfirm={() => {
          if (voidAsk) void actions.voidSale(voidAsk.id);
          setVoidAsk(null);
        }}
      />
    </div>
  );
}

/** A count beside a toolbar label: ink when there is something, quiet at 0. */
function Count({ n }: { n: number }) {
  return (
    <span
      className={cn(
        "min-w-5 rounded px-1.5 text-xs tabular-nums",
        n > 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
      )}
    >
      {n}
    </span>
  );
}

/** What voiding undoes, restated before it is done: lines, money, Debt. */
function VoidSummary({ sale }: { sale: TodaySale }) {
  return (
    <span className="block space-y-1.5">
      <span className="block text-foreground">{linesOf(sale)}</span>
      <span className="block">
        {sale.total === null
          ? "No price recorded."
          : `${formatDA(sale.total)}${
              sale.creditPart > 0
                ? ` — ${formatDA(sale.cash ?? 0)} cash + ${formatDA(sale.creditPart)} credit`
                : " in cash"
            }.`}
      </span>
      {sale.customer && sale.creditPart > 0 && (
        <span className="block text-amber-700">
          {sale.customer.name}&apos;s Debt drops by {formatDA(sale.creditPart)}.
        </span>
      )}
      <span className="block">
        The sale stays on record, marked as voided, and its pieces go back in stock.
      </span>
      {sale.repaidBeyondIfVoided ? (
        <span className="block font-medium text-amber-700">
          This Customer has repaid {formatDA(sale.repaidBeyondIfVoided)} more than they would
          then owe: cash may be due back.
        </span>
      ) : null}
    </span>
  );
}

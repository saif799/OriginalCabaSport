"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CalendarDays,
  HandCoins,
  ListChecks,
  PauseCircle,
  PlusSquare,
} from "lucide-react";

import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { CustomerPicker } from "@/components/customers/CustomerPicker";
import { Button } from "@/components/ui/button";
import { formatDA } from "@/lib/format";
import { formatShopDay } from "@/lib/shopTime";
import { cn } from "@/lib/utils";
import { BasketTable } from "./BasketTable";
import { ItemBox } from "./ItemBox";
import { ItemPanel } from "./ItemPanel";
import { PaymentPanel } from "./PaymentPanel";
import { RepaymentDialog } from "./RepaymentDialog";
import { SizeDialog } from "./SizeDialog";
import { FreeLineDialog, PausedDialog, TodaysSalesDialog } from "./TillDialogs";
import { useTill, type TodaySale } from "./useTill";

type Layout = "cockpit" | "counter";
const LAYOUT_KEY = "till-layout";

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

/**
 * The Till: whoever is signed in rings up Till Sales here. The server decides
 * every stored number; this screen holds the Basket and the keyboard.
 *
 * Keyboard: the scan box always owns focus (after every click, pop-up and
 * toast), digits typed anywhere land in it, and F1 Confirm / F2 Pause /
 * F3 Paused list / F4 Cancel work without Chrome opening Help or Find.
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
  const [pausedOpen, setPausedOpen] = useState(false);
  const [todayOpen, setTodayOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [repaymentOpen, setRepaymentOpen] = useState(false);
  const [cancelAsk, setCancelAsk] = useState(false);
  const [voidAsk, setVoidAsk] = useState<TodaySale | null>(null);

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

  const dialogOpen =
    till.sizePicker !== null ||
    freeOpen ||
    pausedOpen ||
    todayOpen ||
    customerOpen ||
    repaymentOpen ||
    cancelAsk ||
    voidAsk !== null;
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
      if (!/^\d$/.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (dialogOpenRef.current || isEditable(event.target as Element)) return;
      focusScan();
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
  // no pop-up is open, except F4 inside the Cancel question, which confirms it.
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

  const basketPanel = (
    <BasketTable till={till} onDone={focusScan} />
  );
  const payment = (
    <PaymentPanel
      till={till}
      onPickCustomer={() => setCustomerOpen(true)}
      onCancel={() => handlers.current.cancel()}
    />
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-4 md:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">Till</h1>
          <p className="text-sm text-muted-foreground">
            Selling as <span className="font-medium text-foreground">{sellerName}</span> ·{" "}
            {formatShopDay(today)}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setFreeOpen(true)}>
            <PlusSquare className="size-4" />
            Free line
          </Button>
          <Button variant="outline" size="sm" onClick={() => handlers.current.list()}>
            <PauseCircle className="size-4" />
            Paused ({till.paused.length})
            <kbd className="rounded bg-muted px-1 text-xs">F3</kbd>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setRepaymentOpen(true)}>
            <HandCoins className="size-4" />
            Repayment
          </Button>
          <Button variant="outline" size="sm" onClick={() => setTodayOpen(true)}>
            <CalendarDays className="size-4" />
            Today&apos;s sales ({till.today.length})
          </Button>
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group" aria-label="Layout">
            {(["cockpit", "counter"] as Layout[]).map((option) => (
              <Button
                key={option}
                size="sm"
                variant={layout === option ? "default" : "ghost"}
                className={cn("capitalize", layout !== option && "text-muted-foreground")}
                onClick={() => setLayout(option)}
              >
                <ListChecks className={cn("size-4", option === "counter" && "hidden")} />
                {option}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {layout === "cockpit" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(320px,2fr)_3fr]">
          <div className="space-y-4">
            <ItemBox till={till} inputRef={inputRef} onFreeLine={() => setFreeOpen(true)} />
            <ItemPanel till={till} />
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
            {basketPanel}
            {payment}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[3fr_minmax(320px,1.2fr)]">
          <div className="space-y-4">
            <ItemBox till={till} inputRef={inputRef} onFreeLine={() => setFreeOpen(true)} />
            {basketPanel}
          </div>
          {payment}
        </div>
      )}

      <SizeDialog
        colour={till.sizePicker}
        onClose={() => {
          actions.closeSizePicker();
          focusScan();
        }}
        onPick={(size) => {
          if (till.sizePicker) actions.addSize(till.sizePicker, size);
          actions.closeSizePicker();
          focusScan();
        }}
      />

      <FreeLineDialog
        open={freeOpen}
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
        onDiscard={(id) => void actions.discardPaused(id)}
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

      <ConfirmDialog
        open={cancelAsk}
        onOpenChange={setCancelAsk}
        title="Throw this Basket away?"
        description="Nothing is recorded. Press F4 again to confirm, Esc to keep it."
        confirmLabel="Cancel the Basket"
        cancelLabel="Keep it"
        destructive
        onConfirm={() => {
          actions.cancel();
          focusScan();
        }}
      />
      <ConfirmDialog
        open={voidAsk !== null}
        onOpenChange={(open) => !open && setVoidAsk(null)}
        title={voidAsk ? `Void sale ${voidAsk.saleNumber} of ${formatShopDay(voidAsk.shopDay)}?` : "Void this sale?"}
        description={
          voidAsk?.repaidBeyondIfVoided
            ? `The sale stays on record, marked as voided, and its pieces go back in stock. This Customer has repaid ${formatDA(voidAsk.repaidBeyondIfVoided)} more than they now owe: cash may be due back.`
            : "The sale stays on record, marked as voided, and its pieces go back in stock."
        }
        confirmLabel="Void it"
        destructive
        onConfirm={() => {
          if (voidAsk) void actions.voidSale(voidAsk.id);
          setVoidAsk(null);
        }}
      />
    </div>
  );
}

"use client";

import { forwardRef, useEffect, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import Ltr from "@/components/storefront/Ltr";
import { useZfPortal } from "@/components/zone-final/portal";

/** Phone-width: the bottom sheet, not the popover. Guarded because jsdom
 *  (the component tests) has no matchMedia; the shared useIsMobile is not. */
function usePhoneWidth() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);
  return phone;
}

/** Case- and accent-blind, so "bejaia" finds "Béjaïa". */
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Names that start with what was typed rank above names that contain it. */
const filterCommunes = (value: string, search: string) => {
  const q = fold(search);
  if (!q) return 1;
  const v = fold(value);
  if (v.startsWith(q)) return 1;
  return v.includes(q) ? 0.5 : 0;
};

type Props = {
  id: string;
  /** The visible field label, reused as the sheet title on mobile. */
  label: string;
  labelId: string;
  value: string;
  options: string[];
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onChange: (value: string) => void;
};

/**
 * The commune picker: a field-shaped trigger that opens a type-ahead list —
 * a popover under the field on desktop, a bottom sheet on a phone (thumb
 * reach, and the search box stays above the keyboard). Commune names are
 * courier data in Latin script, so each one sits in an LTR isolate; the chrome
 * around them follows the page direction.
 *
 * The trigger carries `data-slot="select-trigger"` on purpose: it is the same
 * field as the wilaya Select beside it, so it takes the same storefront skin
 * from globals.css (hairline, focus ring, and the placeholder colour keyed on
 * `data-placeholder`).
 */
export default function CommuneCombobox(props: Props) {
  const [open, setOpen] = useState(false);
  const portal = useZfPortal();
  const isMobile = usePhoneWidth();

  const choose = (name: string) => {
    props.onChange(name);
    setOpen(false);
  };

  const list = (
    <CommuneList
      {...props}
      sheet={isMobile}
      onPick={choose}
    />
  );

  const trigger = <Trigger {...props} open={open} />;

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent
          {...portal.attrs}
          className={cn("sf-portal flex h-[85dvh] max-h-[85dvh] flex-col", portal.fonts)}
        >
          <DrawerHeader className="shrink-0 border-b border-(--oz-line) px-4 pb-3">
            <DrawerTitle className="oz-heading text-start text-xl">{props.label}</DrawerTitle>
          </DrawerHeader>
          {list}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        {...portal.attrs}
        align="start"
        className={cn("sf-portal w-(--radix-popover-trigger-width) min-w-64 p-0", portal.fonts)}
      >
        {list}
      </PopoverContent>
    </Popover>
  );
}

const Trigger = forwardRef<
  HTMLButtonElement,
  Props & { open: boolean } & Omit<
      React.ButtonHTMLAttributes<HTMLButtonElement>,
      keyof Props | "open"
    >
>(function Trigger(
  {
    id,
    labelId,
    value,
    placeholder,
    disabled,
    invalid,
    describedBy,
    open,
    // Not DOM attributes.
    label: _label,
    options: _options,
    searchPlaceholder: _searchPlaceholder,
    emptyText: _emptyText,
    onChange: _onChange,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      id={id}
      disabled={disabled}
      aria-expanded={open}
      // The label names the field and the button's own text says what is
      // picked, so a screen reader hears both.
      aria-labelledby={`${labelId} ${id}`}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
      className="flex h-12 w-full min-w-0 items-center justify-between gap-2 border px-3 outline-none disabled:cursor-not-allowed disabled:opacity-50"
      {...rest}
      // After the spread: the Popover/Drawer trigger passes its own data-slot.
      data-slot="select-trigger"
      data-placeholder={value ? undefined : ""}
    >
      <span className="min-w-0 truncate">
        {value ? <Ltr>{value}</Ltr> : placeholder}
      </span>
      <ChevronDown
        className="size-4 shrink-0 text-(--oz-mute)"
        strokeWidth={1.5}
        aria-hidden
      />
    </button>
  );
});

function CommuneList({
  value,
  options,
  searchPlaceholder,
  emptyText,
  sheet,
  onPick,
}: Props & { sheet: boolean; onPick: (name: string) => void }) {
  return (
    <Command
      filter={filterCommunes}
      className={cn(
        "bg-transparent text-(--oz-ink)",
        "**:data-[slot=command-input-wrapper]:h-12 **:data-[slot=command-input-wrapper]:border-(--oz-line)",
        sheet && "min-h-0 flex-1",
      )}
    >
      <CommandInput
        autoFocus
        placeholder={searchPlaceholder}
        // 16px: iOS zooms the page into any smaller input on focus.
        className="text-base placeholder:text-(--oz-mute)"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <CommandList
        className={cn(
          sheet
            ? "max-h-none min-h-0 flex-1 pb-[env(safe-area-inset-bottom)]"
            : "max-h-72",
        )}
      >
        <CommandEmpty className="py-6 text-center text-sm text-(--oz-mute)">
          {emptyText}
        </CommandEmpty>
        <CommandGroup>
          {options.map((name) => (
            <CommandItem
              key={name}
              value={name}
              onSelect={() => onPick(name)}
              className="min-h-11 justify-between rounded-none px-3 py-2.5 text-sm data-[selected=true]:bg-(--oz-stone) data-[selected=true]:text-(--oz-ink)"
            >
              <Ltr>{name}</Ltr>
              {name === value && (
                <Check
                  className="size-4 text-(--oz-ink)"
                  strokeWidth={1.8}
                  aria-hidden
                />
              )}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

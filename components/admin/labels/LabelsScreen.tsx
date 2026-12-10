"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronsUpDown, Printer, ScanBarcode, Trash2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { KindBadge } from "@/components/admin/till/KindBadge";
import { buzz } from "@/components/admin/till/sounds";
import type { Kind } from "@/lib/catalog/kinds";
import { formatDA } from "@/lib/format";
import type { BatchRefusal } from "@/lib/labels/batch";
import {
  MAX_COPIES_PER_LINE,
  batchProblem,
  startingCopies,
} from "@/lib/labels/copies";
import type { TillColour } from "@/lib/till/lookup";
import { cn } from "@/lib/utils";

export type BatchEntry = { colour: TillColour; copies: number };
export type ModelOption = { id: string; modelName: string; kind: Kind; archived: boolean };

const CODE = /^\d{6}$/;
const DIGITS = /^\d+$/;
const SEARCH_DEBOUNCE_MS = 250;
const FLASH_MS = 1200;

const piecesOf = (colour: TillColour) =>
  colour.sizes.reduce((sum, size) => sum + Math.max(0, size.quantity), 0);
const printable = (entry: BatchEntry) => entry.colour.productCode !== null;

async function lookup(query: string): Promise<TillColour[] | null> {
  try {
    const res = await fetch(`/api/till/products?${query}`);
    if (!res.ok) return null;
    return ((await res.json()) as { colours: TillColour[] }).colours;
  } catch {
    return null;
  }
}

function refusalMessage(refusal: BatchRefusal | undefined): string {
  if (!refusal) return "The Labels could not be made. Try again.";
  switch (refusal.kind) {
    case "invalid":
      return refusal.message;
    case "unknown-colour":
      return "A colour in the batch no longer exists. Remove it and print again.";
    case "no-product-code":
      return `No Product Code yet, so no Label: ${refusal.colours
        .map((c) => `${c.modelName} — ${c.color}`)
        .join(", ")}.`;
  }
}

/**
 * The Labels page's screen. The batch lives here only: printing keeps it, so a
 * roll that ran out can print it again, and Clear empties it.
 */
export function LabelsScreen({
  models,
  initial,
  notice,
}: {
  models: ModelOption[];
  initial: BatchEntry[];
  notice: string | null;
}) {
  const [batch, setBatch] = useState<BatchEntry[]>(initial);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const boxRef = useRef<HTMLInputElement>(null);

  // The last PDF stays reachable through its link until the next one.
  useEffect(() => () => {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  }, [pdfUrl]);

  useEffect(() => {
    if (!flashId) return;
    const timer = setTimeout(() => setFlashId(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flashId]);

  const inBatch = (id: string) => batch.some((entry) => entry.colour.id === id);

  /** Adds a colour at its pieces in stock; one already there keeps its count. */
  const add = (colour: TillColour) => {
    setProblem(null);
    if (inBatch(colour.id)) {
      setFlashId(colour.id);
      return;
    }
    const copies = startingCopies(colour.sizes.map((size) => size.quantity));
    setBatch((current) =>
      current.some((entry) => entry.colour.id === colour.id)
        ? current
        : [...current, { colour, copies }],
    );
    setFlashId(colour.id);
  };

  const remove = (id: string) =>
    setBatch((current) => current.filter((entry) => entry.colour.id !== id));

  const setCopies = (id: string, copies: number) =>
    setBatch((current) =>
      current.map((entry) => (entry.colour.id === id ? { ...entry, copies } : entry)),
    );

  const toPrint = batch.filter(printable);
  const total = toPrint.reduce(
    (sum, entry) => sum + (Number.isFinite(entry.copies) ? entry.copies : 0),
    0,
  );
  const countProblem =
    toPrint.length === 0 ? null : batchProblem(toPrint.map(({ copies }) => ({ copies })));

  const print = async () => {
    if (toPrint.length === 0 || countProblem) return;
    setPrinting(true);
    setProblem(null);
    try {
      const res = await fetch("/api/till/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: toPrint.map((entry) => ({ shoeId: entry.colour.id, copies: entry.copies })),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { refusal?: BatchRefusal };
        setProblem(refusalMessage(data.refusal));
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      setPdfUrl(url);
      const frame = frameRef.current;
      if (!frame) {
        window.open(url, "_blank");
        return;
      }
      frame.onload = () => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } catch {
          window.open(url, "_blank");
        }
      };
      frame.src = url;
    } catch {
      setProblem("The Labels could not be made. Check the connection and try again.");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <p className="rounded-md border bg-muted/30 px-3 py-2 text-sm">{notice}</p>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <h2 className="text-sm font-medium">Scan or search</h2>
          <ColourBox inputRef={boxRef} onPick={add} />
        </div>
        <div className="space-y-2">
          <h2 className="text-sm font-medium">Or tick a Model&apos;s colours</h2>
          <ModelColours models={models} isTicked={inBatch} onTick={add} onUntick={remove} />
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">
            Batch <span className="text-muted-foreground">({batch.length})</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              disabled={batch.length === 0}
              onClick={() => {
                setBatch([]);
                setProblem(null);
                boxRef.current?.focus();
              }}
            >
              Clear
            </Button>
            <Button
              disabled={toPrint.length === 0 || countProblem !== null || printing}
              onClick={() => void print()}
            >
              <Printer className="size-4" />
              {printing ? "Making the Labels…" : `Print ${total} label${total === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>

        {(problem ?? countProblem) && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-amber-500 px-3 py-2 text-sm text-amber-700"
          >
            <XCircle className="mt-0.5 size-4 shrink-0" />
            {problem ?? countProblem}
          </p>
        )}
        {pdfUrl && !problem && (
          <p className="text-sm text-muted-foreground">
            No print dialog?{" "}
            <a href={pdfUrl} target="_blank" rel="noreferrer" className="underline">
              Open the Labels PDF
            </a>{" "}
            and print it from there, at 100% with no margins.
          </p>
        )}

        {batch.length === 0 ? (
          <div className="rounded-md border p-8 text-center text-sm text-muted-foreground">
            No colours yet. Scan a Label, type its 6 digits or a name, or tick a Model&apos;s
            colours.
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>In stock</TableHead>
                  <TableHead className="w-32">Labels</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {batch.map((entry) => (
                  <BatchRow
                    key={entry.colour.id}
                    entry={entry}
                    flash={flashId === entry.colour.id}
                    onCopies={(copies) => setCopies(entry.colour.id, copies)}
                    onRemove={() => remove(entry.colour.id)}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {/* Chrome's PDF viewer loads here and its print() opens the dialog. Not
          display:none: Chrome does not load a PDF into a frame it won't lay out. */}
      <iframe
        ref={frameRef}
        title="Labels to print"
        aria-hidden
        tabIndex={-1}
        className="invisible fixed right-0 bottom-0 size-0 border-0"
      />
    </div>
  );
}

function ColourName({ colour }: { colour: TillColour }) {
  return (
    <span>
      <span className="font-medium">{colour.modelName}</span> <span>— {colour.color}</span>
      <KindBadge kind={colour.kind} />
      {colour.archived && <span className="ms-2 text-xs text-muted-foreground">archived</span>}
    </span>
  );
}

function Price({ price }: { price: number | null }) {
  return price === null ? (
    <span className="text-amber-700">no price</span>
  ) : (
    <span className="tabular-nums">{formatDA(price)}</span>
  );
}

function BatchRow({
  entry,
  flash,
  onCopies,
  onRemove,
}: {
  entry: BatchEntry;
  flash: boolean;
  onCopies: (copies: number) => void;
  onRemove: () => void;
}) {
  const { colour, copies } = entry;
  const coded = printable(entry);
  return (
    <TableRow className={cn("transition-colors duration-700", flash && "bg-accent")}>
      <TableCell>
        <ColourName colour={colour} />
      </TableCell>
      <TableCell className="font-mono text-xs">
        {coded ? colour.productCode : <span className="text-amber-700">no Product Code yet</span>}
      </TableCell>
      <TableCell>
        <Price price={colour.price} />
      </TableCell>
      <TableCell className="tabular-nums">{piecesOf(colour)}</TableCell>
      <TableCell>
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_COPIES_PER_LINE}
          step={1}
          disabled={!coded}
          aria-label={`Labels for ${colour.modelName} ${colour.color}`}
          value={Number.isFinite(copies) ? copies : ""}
          onChange={(event) => onCopies(event.target.valueAsNumber)}
          className="h-9 w-24 tabular-nums"
        />
      </TableCell>
      <TableCell>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove ${colour.modelName} ${colour.color}`}
          className="text-destructive"
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

/**
 * The Till's box rules: exactly six digits and Enter is a Product Code (what a
 * scanner types), letters search by Model and colour name.
 */
function ColourBox({
  inputRef,
  onPick,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (colour: TillColour) => void;
}) {
  const [value, setValue] = useState("");
  const [results, setResults] = useState<TillColour[]>([]);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const listId = useId();
  const searchSeq = useRef(0);

  const search = async (query: string): Promise<TillColour[] | null> => {
    const seq = ++searchSeq.current;
    const q = query.trim();
    if (!q || DIGITS.test(q)) {
      setResults([]);
      return [];
    }
    const found = await lookup(`q=${encodeURIComponent(q)}`);
    if (seq !== searchSeq.current) return null;
    setResults(found ?? []);
    setActive(0);
    return found;
  };

  useEffect(() => {
    const timer = setTimeout(() => void search(value), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // `value` is the only thing that should re-run the search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const fail = (message: string) => {
    buzz();
    setFailed(message);
  };

  const pick = (colour: TillColour) => {
    searchSeq.current++;
    setValue("");
    setResults([]);
    setFailed(null);
    onPick(colour);
    inputRef.current?.focus();
  };

  const submit = async () => {
    const typed = value.trim();
    if (!typed) return;
    if (DIGITS.test(typed)) {
      setValue("");
      if (!CODE.test(typed)) return fail(`"${typed}" is not a Product Code: it has 6 digits.`);
      const found = await lookup(`code=${typed}`);
      if (found === null) return fail("The lookup failed. Check the connection and try again.");
      if (found.length === 0) return fail(`No colour has the Product Code ${typed}.`);
      return pick(found[0]);
    }
    if (results.length > 0) return pick(results[Math.min(active, results.length - 1)]);
    const found = await search(typed);
    if (found === null) return;
    if (found.length === 1) pick(found[0]);
    else if (found.length === 0) fail(`Nothing matches "${typed}".`);
  };

  const open = results.length > 0;
  return (
    <div className="space-y-2">
      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          autoFocus
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label="Scan or search"
          placeholder="Scan a Label, type its 6 digits, or type a name"
          value={value}
          className="h-12 ps-11"
          onChange={(event) => {
            setValue(event.target.value);
            setFailed(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && open) {
              event.preventDefault();
              setActive((i) => (i + 1) % results.length);
            } else if (event.key === "ArrowUp" && open) {
              event.preventDefault();
              setActive((i) => (i - 1 + results.length) % results.length);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              setResults([]);
            } else if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
        />
        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Matches"
            className="absolute z-20 mt-1 max-h-80 w-full divide-y overflow-auto rounded-md border bg-popover shadow-md"
          >
            {results.map((colour, index) => (
              <li
                key={colour.id}
                role="option"
                aria-selected={index === active}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm",
                  index === active ? "bg-accent" : "hover:bg-accent/60",
                )}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(colour);
                }}
                onMouseEnter={() => setActive(index)}
              >
                <ColourName colour={colour} />
                {colour.productCode !== null && (
                  <span className="font-mono text-xs text-muted-foreground">
                    {colour.productCode}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {failed && (
        <p role="alert" className="flex items-center gap-2 text-sm text-amber-700">
          <XCircle className="size-4 shrink-0" />
          {failed}
        </p>
      )}
    </div>
  );
}

/** Pick a Model, then tick its colours (archived ones too) into the batch. */
function ModelColours({
  models,
  isTicked,
  onTick,
  onUntick,
}: {
  models: ModelOption[];
  isTicked: (id: string) => boolean;
  onTick: (colour: TillColour) => void;
  onUntick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState<ModelOption | null>(null);
  const [colours, setColours] = useState<TillColour[] | null>(null);
  const [failed, setFailed] = useState(false);

  const choose = async (next: ModelOption) => {
    setModel(next);
    setOpen(false);
    setColours(null);
    setFailed(false);
    const found = await lookup(`model=${encodeURIComponent(next.id)}`);
    if (found === null) setFailed(true);
    else setColours(found);
  };

  const allTicked = colours !== null && colours.length > 0 && colours.every((c) => isTicked(c.id));

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="h-12 w-full justify-between font-normal"
          >
            {model ? model.modelName : <span className="text-muted-foreground">Pick a Model</span>}
            <ChevronsUpDown className="size-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
          <Command>
            <CommandInput placeholder="Search Models…" />
            <CommandList>
              <CommandEmpty>No Model matches.</CommandEmpty>
              {models.map((option) => (
                <CommandItem
                  key={option.id}
                  value={`${option.modelName} ${option.id}`}
                  onSelect={() => void choose(option)}
                >
                  <Check
                    className={cn("size-4", model?.id === option.id ? "opacity-100" : "opacity-0")}
                  />
                  <span className="min-w-0 flex-1 truncate">{option.modelName}</span>
                  <KindBadge kind={option.kind} />
                  {option.archived && (
                    <span className="text-xs text-muted-foreground">archived</span>
                  )}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {model && failed && (
        <p className="text-sm text-amber-700">The colours could not be loaded. Pick the Model again.</p>
      )}
      {model && !failed && colours === null && (
        <p className="text-sm text-muted-foreground">Loading colours…</p>
      )}
      {colours !== null && colours.length === 0 && (
        <p className="text-sm text-muted-foreground">This Model has no colours.</p>
      )}
      {colours !== null && colours.length > 0 && (
        <div className="rounded-md border">
          <div className="flex items-center justify-between border-b px-3 py-2 text-sm">
            <span className="text-muted-foreground">
              {colours.length} colour{colours.length === 1 ? "" : "s"}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                allTicked
                  ? colours.forEach((c) => onUntick(c.id))
                  : colours.filter((c) => !isTicked(c.id)).forEach(onTick)
              }
            >
              {allTicked ? "Untick all" : "Tick all"}
            </Button>
          </div>
          <ul className="max-h-72 divide-y overflow-auto">
            {colours.map((colour) => {
              const ticked = isTicked(colour.id);
              return (
                <li key={colour.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent/60">
                    <Checkbox
                      checked={ticked}
                      onCheckedChange={(checked) =>
                        checked ? onTick(colour) : onUntick(colour.id)
                      }
                    />
                    <span className="min-w-0 flex-1">
                      {colour.color}
                      {colour.archived && (
                        <span className="ms-2 text-xs text-muted-foreground">archived</span>
                      )}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {colour.productCode ?? "no code"}
                    </span>
                    <Price price={colour.price} />
                    <span className="whitespace-nowrap text-end text-xs text-muted-foreground tabular-nums">
                      {piecesOf(colour)} in stock
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

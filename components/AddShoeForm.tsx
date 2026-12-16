"use client";

import type React from "react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  Copy,
  EyeOff,
  History,
  Plus,
  TriangleAlert,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  KindToggle,
  SizeScaleSelect,
  WebsiteVisibilityToggle,
} from "@/components/admin/KindScaleSelect";
import {
  cleanColorName,
  colorKey,
  isNearColour,
} from "@/lib/arrivals/colorKey";
import {
  gridSizes,
  linePieces,
  parseDraft,
  type CartLine,
  type CreatedColour,
  type ModelColour,
  lineCostPayload,
} from "@/lib/arrivals/form";
import {
  DEFAULT_SCALE,
  KIND_LABELS,
  ONE_SIZE,
  SIZE_SCALE_LABELS,
  parseSize,
  type Kind,
  type SizeScale,
} from "@/lib/catalog/kinds";
import {
  DEFAULT_WEBSITE_VISIBILITY,
  WEBSITE_VISIBILITY_LABELS,
  type WebsiteVisibility,
} from "@/lib/catalog/listing";
import { formatDA } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Key, KindBadge } from "@/components/admin/till/KindBadge";
import AddedShoeCard from "./addedShoeCard";

type Model = {
  id: string;
  modelName: string;
  basePrice: number;
  compareAtPrice: number | null;
  /** The Model's Cost: pre-fills a new colour's line (ADR-0017). */
  cost: number | null;
  archived: boolean;
  kind: Kind;
  sizeScale: SizeScale;
  websiteVisibility: WebsiteVisibility;
};

// Whether a colour is new or existing is a fact the form derives from what was
// picked, never a mode the owner chooses.
type ColourPick =
  | { kind: "existing"; shoeId: string }
  | { kind: "new"; color: string };

// What was saved, kept as it was sent: the receipt is checked against the
// supplier's invoice, so it must show the lines, not just their count.
type Saved = {
  at: number;
  reference: string;
  note: string;
  lines: CartLine[];
  pieces: number;
  created: CreatedColour[];
};

const DRAFT_KEY = "ocs:arrivage-draft:v1";

const newLineKey = (modelId: string, color: string) =>
  `new:${modelId}:${colorKey(color)}`;
const existingLineKey = (shoeId: string) => `shoe:${shoeId}`;
const lineKeyFor = (modelId: string, pick: ColourPick) =>
  pick.kind === "existing"
    ? existingLineKey(pick.shoeId)
    : newLineKey(modelId, pick.color);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function quantitiesOf(line: CartLine | undefined): Record<string, string> {
  if (!line) return {};
  return Object.fromEntries(
    line.sizes.map((s) => [s.size, String(s.quantity)]),
  );
}

// The grid only ever holds digits (see `digitsOnly`), so this is a plain read,
// not a coercion: "" is 0, "007" is 7.
function toQuantity(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * What a size box keeps of an edit. A piece count is a whole number: a minus
 * sign or a decimal point refuses the edit outright (so a pasted "2.5" does
 * not quietly become 25), anything else that is not a digit — a space, a
 * letter — is dropped.
 */
function digitsOnly(raw: string, previous: string): string {
  if (/[-.,]/.test(raw)) return previous;
  return raw.replace(/\D/g, "");
}

/** A single size this large is worth a second look before saving. */
const LARGE_QUANTITY = 10;

const draftTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

type Warning = { key: string; text: string };

/** Each message sits under its own field; `form` is the panel's, by its button. */
type NewModelErrors = {
  name?: string;
  basePrice?: string;
  compareAtPrice?: string;
  form?: string;
};

/**
 * Focuses the field and brings its message into the middle of the screen
 * once it renders: on a phone the message under a low field would otherwise
 * sit behind the sticky Save bar.
 */
function revealFieldError(fieldId: string | null, errorId = `${fieldId}-error`) {
  requestAnimationFrame(() => {
    if (fieldId) document.getElementById(fieldId)?.focus({ preventScroll: true });
    // A jump, not a glide: the reader is waiting on the message.
    document.getElementById(errorId)?.scrollIntoView({ block: "center" });
  });
}

/**
 * A field's error, under the field it is about. The field names it in
 * aria-describedby and sets aria-invalid; the message goes once the field
 * changes.
 */
function FieldError({ id, children }: { id: string; children: string }) {
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-1.5 text-xs text-pretty text-destructive"
    >
      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
      {children}
    </p>
  );
}

type NewModel = {
  name: string;
  basePrice: string;
  compareAtPrice: string;
  /** Null until the owner picks: nothing is assumed to be Shoes. */
  kind: Kind | null;
  sizeScale: SizeScale;
  websiteVisibility: WebsiteVisibility;
};

// Scale and visibility are placeholders here; picking the Kind sets both.
const EMPTY_NEW_MODEL: NewModel = {
  name: "",
  basePrice: "",
  compareAtPrice: "",
  kind: null,
  sizeScale: DEFAULT_SCALE.shoes,
  websiteVisibility: DEFAULT_WEBSITE_VISIBILITY.shoes,
};

/** An arrivage already saved, which this form adds lines to (ADR-0018). */
export type AppendTo = { id: string; name: string };

export default function AddShoeForm({ appendTo }: { appendTo?: AppendTo } = {}) {
  const router = useRouter();
  // Adding to a saved arrivage keeps its own draft, apart from a new one's.
  const draftKey = appendTo ? `${DRAFT_KEY}:${appendTo.id}` : DRAFT_KEY;
  const [models, setModels] = useState<Model[]>([]);
  const [modelsState, setModelsState] = useState<
    "loading" | "ready" | "failed"
  >("loading");
  const [model, setModel] = useState<Model | null>(null);
  // Tagged with the model they belong to, so one model's colours can never be
  // shown under another while a request is in flight.
  const [loadedColours, setLoadedColours] = useState<{
    modelId: string;
    list: ModelColour[];
  } | null>(null);
  const [pick, setPick] = useState<ColourPick | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [extraSizes, setExtraSizes] = useState<string[]>([]);
  const [sizeDraft, setSizeDraft] = useState("");

  const [cart, setCart] = useState<CartLine[]>([]);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [draftRestored, setDraftRestored] = useState(false);
  // A draft found on load, until the owner says Continue or Discard. `savedAt`
  // is null for a draft written before the time was kept.
  const [restoredDraft, setRestoredDraft] = useState<{
    savedAt: number | null;
  } | null>(null);

  const [modelOpen, setModelOpen] = useState(false);
  const [colourOpen, setColourOpen] = useState(false);
  const [colourSearch, setColourSearch] = useState("");
  const [showNewModel, setShowNewModel] = useState(false);
  // Kind is asked only here, and pre-selects the Size Scale (ADR-0012) and
  // the Website Visibility (#25).
  const [newModel, setNewModel] = useState<NewModel>(EMPTY_NEW_MODEL);
  const [addingModel, setAddingModel] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  // Page-level only: the models or a Model's colours did not load. A
  // field's own error sits beside that field (see the three below).
  const [loadError, setLoadError] = useState("");
  const [newModelErrors, setNewModelErrors] = useState<NewModelErrors>({});
  const [sizeError, setSizeError] = useState("");
  const [lineError, setLineError] = useState("");
  // A field's message goes as soon as that field changes.
  const clearNewModelErrors = (...keys: (keyof NewModelErrors)[]) =>
    setNewModelErrors((prev) => {
      if (!keys.some((k) => prev[k])) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  // A failed save stays on screen beside Save, with Retry, until the next try.
  const [saveError, setSaveError] = useState("");
  // Kept after the review closes, so the list does not empty mid-animation.
  const [review, setReview] = useState<Warning[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);

  const colourTriggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const receiptRef = useRef<HTMLHeadingElement>(null);
  const modelTriggerRef = useRef<HTMLButtonElement>(null);
  const focusModelOnReturn = useRef(false);
  const focusGridOnClose = useRef(false);
  const coloursRequest = useRef("");

  const fetchModels = useCallback(async () => {
    try {
      const res = await fetch("/api/models");
      if (!res.ok) throw new Error(String(res.status));
      setModels(await res.json());
      setModelsState("ready");
    } catch (err) {
      console.error("Failed to fetch models:", err);
      setModelsState("failed");
      setLoadError("Could not load the models. Reload the page.");
    }
  }, []);

  // One request per model selection. Stock figures and picker contents are
  // always read from the server — the draft never restores them.
  const fetchColours = useCallback(async (modelId: string) => {
    coloursRequest.current = modelId;
    try {
      const res = await fetch(
        `/api/shoes?modelId=${encodeURIComponent(modelId)}`,
      );
      if (!res.ok) throw new Error(String(res.status));
      const list: ModelColour[] = await res.json();
      if (coloursRequest.current === modelId) {
        setLoadedColours({ modelId, list });
      }
    } catch (err) {
      console.error("Failed to fetch colours:", err);
      if (coloursRequest.current === modelId) {
        setLoadError(
          "Could not load this model's colours. Pick the model again.",
        );
      }
    }
  }, []);

  useEffect(() => {
    fetchModels();
  }, [fetchModels]);

  // The draft is read after mount, not during render: the server has no
  // localStorage, and rendering it straight away would mismatch on hydration.
  useEffect(() => {
    try {
      const draft = parseDraft(window.localStorage.getItem(draftKey));
      if (draft && (draft.cart.length > 0 || draft.reference || draft.note)) {
        setCart(draft.cart);
        setReference(draft.reference);
        setNote(draft.note);
        setRestoredDraft({ savedAt: draft.savedAt });
      }
    } catch {
      // Private mode or blocked storage: the page works without a draft.
    }
    setDraftRestored(true);
  }, []);

  useEffect(() => {
    if (!draftRestored) return;
    try {
      if (cart.length === 0 && !reference && !note) {
        window.localStorage.removeItem(draftKey);
      } else {
        window.localStorage.setItem(
          draftKey,
          JSON.stringify({ cart, reference, note, savedAt: Date.now() }),
        );
      }
    } catch {
      // Same as above — losing the autosave must not break entry.
    }
  }, [draftRestored, draftKey, cart, reference, note]);

  const colours = useMemo(
    () =>
      model && loadedColours?.modelId === model.id ? loadedColours.list : [],
    [model, loadedColours],
  );
  const coloursLoading = !!model && loadedColours?.modelId !== model.id;

  const pickedColour =
    pick?.kind === "existing"
      ? colours.find((c) => c.id === pick.shoeId)
      : undefined;
  const pickedName =
    pick?.kind === "new" ? pick.color : (pickedColour?.color ?? "");
  const lineKey = model && pick ? lineKeyFor(model.id, pick) : null;
  const stagedLine = lineKey ? cart.find((l) => l.key === lineKey) : undefined;

  // Colours this arrivage will create for the selected model.
  const stagedNewColours = useMemo(
    () =>
      model
        ? cart.filter(
            (l) =>
              l.mode === "new" &&
              l.modelId === model.id &&
              !colours.some((c) => colorKey(c.color) === colorKey(l.color)),
          )
        : [],
    [cart, model, colours],
  );

  const searchKey = colorKey(colourSearch);
  const matches = (name: string) => colorKey(name).includes(searchKey);
  // Six digits is a Product Code (ADR-0016), the number on the Label: it finds
  // the colour that holds it, never a colour by that name.
  const typedCode = /^\d{6}$/.test(colourSearch.trim())
    ? Number(colourSearch.trim())
    : null;
  // The exact name leads the list, so Enter on "red" picks Red and not the
  // Dark Red that merely contains it.
  const exactFirst = <T extends { color: string }>(list: T[]) =>
    [...list].sort(
      (a, b) =>
        Number(colorKey(b.color) === searchKey) -
        Number(colorKey(a.color) === searchKey),
    );
  const visibleColours =
    typedCode !== null
      ? colours.filter((c) => c.productCode === typedCode)
      : exactFirst(colours.filter((c) => matches(c.color)));
  // A colour this arrivage creates has no Product Code until it is saved.
  const visibleStaged =
    typedCode !== null
      ? []
      : exactFirst(stagedNewColours.filter((l) => matches(l.color)));
  const stagedLeads = visibleStaged.some(
    (l) => colorKey(l.color) === searchKey,
  );
  // Offered only when the name is not already a colour of this model, in the
  // table or in this arrivage: typing an existing name selects that colour.
  const offerNew =
    typedCode === null &&
    searchKey !== "" &&
    !colours.some((c) => colorKey(c.color) === searchKey) &&
    !stagedNewColours.some((l) => colorKey(l.color) === searchKey);
  // Near misses the substring search cannot catch — "Blak" for "Black /
  // Black". Offered as "Did you mean" above "New colour", so a typo lands on
  // the colour the model already has instead of creating a second one.
  const nearColours = offerNew
    ? colours.filter(
        (c) => !matches(c.color) && isNearColour(colourSearch, c.color),
      )
    : [];
  const nearStaged = offerNew
    ? stagedNewColours.filter(
        (l) => !matches(l.color) && isNearColour(colourSearch, l.color),
      )
    : [];
  // Any existing colour in the list sits above "New colour", so cmdk's first
  // item — the Enter target — is never the one that creates a colour while
  // something close exists.
  const newIsRisky =
    offerNew &&
    visibleColours.length +
      visibleStaged.length +
      nearColours.length +
      nearStaged.length >
      0;

  // The grid follows the Model's Size Scale: Shoe EU is open (+ size), a
  // fixed scale shows all of its sizes, One Size is a single box.
  const scale: SizeScale = model?.sizeScale ?? "shoe-eu";
  const sizes = useMemo(() => {
    const known = colours.flatMap((c) => c.sizes.map((s) => s.size));
    const staged = model
      ? cart
          .filter((l) => l.modelId === model.id)
          .flatMap((l) => l.sizes.map((s) => s.size))
      : [];
    return gridSizes(scale, { known, staged, extra: extraSizes });
  }, [colours, cart, model, scale, extraSizes]);

  const stockBySize = useMemo(
    () => new Map(pickedColour?.sizes.map((s) => [s.size, s.quantity])),
    [pickedColour],
  );

  const linePiecesTotal = sizes.reduce(
    (sum, size) => sum + toQuantity(quantities[size]),
    0,
  );
  const totalPieces = cart.reduce((sum, l) => sum + linePieces(l), 0);

  // The line staged just before the one in the grid: an arrivage is often the
  // same size run in several colours, so its pattern can be copied across.
  // Only sizes this Model's scale has; an empty grid only, never over typing.
  const lastLine = [...cart].reverse().find((l) => l.key !== lineKey);
  const repeatSizes =
    pick && lastLine && linePiecesTotal === 0
      ? lastLine.sizes.filter(
          (s) =>
            sizes.includes(s.size) ||
            (scale === "shoe-eu" && parseSize("shoe-eu", s.size) === s.size),
        )
      : [];

  // The grid as the line it would stage, or null when no piece is typed.
  const gridLine = (): CartLine | null => {
    if (!model || !pick || !lineKey || !pickedName) return null;
    const lineSizes = sizes
      .map((size) => ({ size, quantity: toQuantity(quantities[size]) }))
      .filter((s) => s.quantity > 0);
    if (lineSizes.length === 0) return null;
    // A staged line keeps the Cost typed on it; a new one starts from the
    // catalog's: the colour's (a new colour's is its Model's), and each size's
    // own where it has one (ADR-0017).
    const prefill = pickedColour ? pickedColour.cost : (model.cost ?? null);
    const ownCosts = Object.fromEntries(
      (pickedColour?.sizes ?? []).flatMap((s) =>
        s.cost != null && s.cost !== prefill ? [[s.size, String(s.cost)]] : [],
      ),
    );
    return {
      key: lineKey,
      mode: pick.kind,
      modelId: model.id,
      modelName: model.modelName,
      color: pickedName,
      ...(pick.kind === "existing" ? { shoeId: pick.shoeId } : {}),
      ...(pickedColour?.archived ? { archived: true } : {}),
      sizes: lineSizes,
      cost: stagedLine?.cost ?? (prefill === null ? "" : String(prefill)),
      sizeCosts: stagedLine?.sizeCosts ?? ownCosts,
    };
  };

  // Before the grid is switched to another Model, colour or line, whatever is
  // typed in it is staged rather than thrown away, with Undo. Returns the cart
  // as it now stands, for a caller that reads it in the same event.
  const keepTypedPieces = (): CartLine[] => {
    const line = gridLine();
    if (!line) return cart;
    const before = cart.find((l) => l.key === line.key);
    const unchanged =
      before &&
      before.sizes.length === line.sizes.length &&
      before.sizes.every(
        (s, i) =>
          s.size === line.sizes[i].size && s.quantity === line.sizes[i].quantity,
      );
    if (unchanged) return cart;

    const next = before
      ? cart.map((l) => (l.key === line.key ? line : l))
      : [...cart, line];
    setCart(next);
    toast(
      `${before ? "Updated" : "Added"} ${line.modelName} — ${line.color} (${plural(linePieces(line), "piece")})`,
      {
        action: {
          label: "Undo",
          onClick: () =>
            setCart((prev) =>
              before
                ? prev.map((l) => (l.key === line.key ? before : l))
                : prev.filter((l) => l.key !== line.key),
            ),
        },
      },
    );
    return next;
  };

  const selectModel = (next: Model) => {
    keepTypedPieces();
    // Picking a Model is answering the panel's question too.
    setShowNewModel(false);
    setModel(next);
    setModelOpen(false);
    setPick(null);
    setQuantities({});
    setExtraSizes([]);
    setColourSearch("");
    setLoadError("");
    setLineError("");
    setSizeError("");
    setSizeDraft("");
    fetchColours(next.id);
  };

  // Picking a colour that is already staged loads its line into the grid: the
  // grid is the editor, and submitting replaces the line.
  const selectColour = (next: ColourPick) => {
    if (!model) return;
    const key = lineKeyFor(model.id, next);
    const nextCart = keepTypedPieces();
    setPick(next);
    setQuantities(quantitiesOf(nextCart.find((l) => l.key === key)));
    setColourSearch("");
    setLineError("");
    setSizeDraft("");
    setSizeError("");
    focusGridOnClose.current = true;
    setColourOpen(false);
  };

  const editLine = (line: CartLine) => {
    const lineModel = models.find((m) => m.id === line.modelId);
    if (!lineModel) {
      toast.error(`${line.modelName} is no longer in the model list`);
      return;
    }
    // The line already in the grid: reloading it would wipe what is typed.
    if (line.key !== lineKey) keepTypedPieces();
    else {
      gridRef.current?.querySelector("input")?.focus();
      return;
    }
    if (model?.id !== lineModel.id) {
      setModel(lineModel);
      setExtraSizes([]);
      fetchColours(lineModel.id);
    }
    setPick(
      line.mode === "existing" && line.shoeId
        ? { kind: "existing", shoeId: line.shoeId }
        : { kind: "new", color: line.color },
    );
    setQuantities(quantitiesOf(line));
    setLineError("");
    setSizeDraft("");
    setSizeError("");
    requestAnimationFrame(() => {
      gridRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      gridRef.current?.querySelector("input")?.focus();
    });
  };

  const handleAddModel = async () => {
    const name = newModel.name.trim();
    const kind = newModel.kind;
    if (!name || !kind || addingModel) return;

    const basePrice = newModel.basePrice.trim();
    const compareAtPrice = newModel.compareAtPrice.trim();
    const priceErrors: NewModelErrors = {
      ...(basePrice && !/^\d+$/.test(basePrice)
        ? { basePrice: "Whole DA only, like 8500." }
        : {}),
      ...(compareAtPrice && !/^\d+$/.test(compareAtPrice)
        ? { compareAtPrice: "Whole DA only, like 9900." }
        : {}),
    };
    if (priceErrors.basePrice || priceErrors.compareAtPrice) {
      setNewModelErrors(priceErrors);
      revealFieldError(
        priceErrors.basePrice ? "new-model-price" : "new-model-compare",
      );
      return;
    }
    setNewModelErrors({});

    setAddingModel(true);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelName: name,
          kind,
          sizeScale: newModel.sizeScale,
          websiteVisibility: newModel.websiteVisibility,
          ...(basePrice ? { basePrice: Number(basePrice) } : {}),
          ...(Number(compareAtPrice) > 0
            ? { compareAtPrice: Number(compareAtPrice) }
            : {}),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        // Duplicate names are rejected server-side (409); without this the
        // button just did nothing and the name looked accepted. That one
        // belongs to the name; anything else to the panel.
        const message = data?.error || "The model was not added.";
        if (res.status === 409) {
          setNewModelErrors({ name: message });
          revealFieldError("new-model-name");
        } else {
          setNewModelErrors({ form: message });
          revealFieldError(null, "new-model-form-error");
        }
        return;
      }

      setModels((prev) => [...prev, data]);
      setNewModel(EMPTY_NEW_MODEL);
      setShowNewModel(false);
      selectModel(data);
    } catch {
      setNewModelErrors({
        form: "No answer from the server — check the connection and try again.",
      });
      revealFieldError(null, "new-model-form-error");
    } finally {
      setAddingModel(false);
    }
  };

  // Only Shoe EU is open; a fixed scale already shows every size it has.
  const addSize = () => {
    const size = parseSize("shoe-eu", sizeDraft);
    if (!size) {
      setSizeError("A size is a number, like 42 or 36.5.");
      return;
    }
    // Rendered before focus moves, not a frame later: the next digit a fast
    // typist enters must land in the new box, not in this one.
    flushSync(() => {
      setSizeError("");
      setSizeDraft("");
      if (!sizes.includes(size)) setExtraSizes((prev) => [...prev, size]);
    });
    document.getElementById(`arrivage-size-${size}`)?.focus();
  };

  const repeatLastSizes = () => {
    if (repeatSizes.length === 0) return;
    const missing = repeatSizes
      .map((s) => s.size)
      .filter((size) => !sizes.includes(size));
    flushSync(() => {
      if (missing.length > 0) setExtraSizes((prev) => [...prev, ...missing]);
      setQuantities(
        Object.fromEntries(repeatSizes.map((s) => [s.size, String(s.quantity)])),
      );
      setLineError("");
    });
    // On the first copied size, to adjust; Enter stages the line as it is.
    document.getElementById(`arrivage-size-${repeatSizes[0].size}`)?.focus();
  };

  // Stage the grid as this colour's line. Nothing hits the DB until "Save
  // arrivage" — the whole cart is committed as one shipment.
  const handleSubmitLine = (e: React.FormEvent) => {
    e.preventDefault();
    setLineError("");

    if (!model) {
      setLineError("Select a model first.");
      return;
    }
    if (!pick || !lineKey || !pickedName) {
      setLineError("Pick a colour first.");
      return;
    }
    const line = gridLine();
    if (!line) {
      setLineError(
        stagedLine
          ? "Enter at least one piece, or remove the line with ×."
          : "Enter a quantity for at least one size.",
      );
      return;
    }

    // Replaced where it stands, never summed: correcting a typo and adding a
    // size are the same gesture.
    setCart((prev) =>
      prev.some((l) => l.key === line.key)
        ? prev.map((l) => (l.key === line.key ? line : l))
        : [...prev, line],
    );

    // Keep the model for the next colour; clear the rest.
    setPick(null);
    setQuantities({});
    setSizeDraft("");
    setSizeError("");
    colourTriggerRef.current?.focus();
  };

  /** Retypes a staged line's Cost, or one size's. Digits only, like a quantity. */
  const setLineCost = (key: string, size: string | null, raw: string) =>
    setCart((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        if (size === null) return { ...l, cost: digitsOnly(raw, l.cost ?? "") };
        const typed = digitsOnly(raw, l.sizeCosts?.[size] ?? "");
        return { ...l, sizeCosts: { ...l.sizeCosts, [size]: typed } };
      }),
    );

  const removeLine = (key: string) => {
    const index = cart.findIndex((l) => l.key === key);
    if (index === -1) return;
    const line = cart[index];
    setCart((prev) => prev.filter((l) => l.key !== key));
    toast(`Removed ${line.modelName} — ${line.color}`, {
      action: {
        label: "Undo",
        onClick: () =>
          setCart((prev) =>
            prev.some((l) => l.key === line.key)
              ? prev
              : [...prev.slice(0, index), line, ...prev.slice(index)],
          ),
      },
    });
  };

  const discardDraft = () => {
    const before = { cart, reference, note };
    setCart([]);
    setReference("");
    setNote("");
    setSaveError("");
    setRestoredDraft(null);
    toast("Arrivage discarded", {
      action: {
        label: "Undo",
        onClick: () => {
          setCart(before.cart);
          setReference(before.reference);
          setNote(before.note);
        },
      },
    });
  };

  // An arrivage cannot be undone once saved, so what is out of the ordinary
  // is named before it goes: colours it will create, a large count on one
  // size, something archived it will bring back, a Model with no price.
  const reviewWarnings = (lines: CartLine[]): Warning[] => {
    const warnings: Warning[] = [];
    const seenModels = new Set<string>();
    for (const line of lines) {
      const name = `${line.modelName} — ${line.color}`;
      if (line.mode === "new") {
        warnings.push({
          key: `new:${line.key}`,
          text: `${name} is a new colour: saving creates it.`,
        });
      }
      if (line.archived) {
        warnings.push({
          key: `archived:${line.key}`,
          text: `${name} is archived: saving brings it back.`,
        });
      }
      for (const s of line.sizes) {
        if (s.quantity >= LARGE_QUANTITY) {
          warnings.push({
            key: `large:${line.key}:${s.size}`,
            text:
              s.size === ONE_SIZE
                ? `${name}: ${s.quantity} pieces.`
                : `${name}: ${s.quantity} pieces of size ${s.size}.`,
          });
        }
      }
      if (seenModels.has(line.modelId)) continue;
      seenModels.add(line.modelId);
      const lineModel = models.find((m) => m.id === line.modelId);
      if (lineModel?.archived) {
        warnings.push({
          key: `model-archived:${line.modelId}`,
          text: `${line.modelName} is archived: saving brings it back.`,
        });
      }
      if (lineModel && lineModel.basePrice <= 0) {
        warnings.push({
          key: `unpriced:${line.modelId}`,
          text: `${line.modelName} has no price: hidden from the storefront until priced in Products.`,
        });
      }
    }
    return warnings;
  };

  // A clean arrivage saves straight away; one with anything unusual is shown
  // back first. Pieces still typed in the grid are part of what the owner
  // means to save: they are staged first, and the review names them, since
  // the line was never seen in the list.
  const handleSaveArrivage = () => {
    if (saving) return;
    const typed = gridLine();
    const next = keepTypedPieces();
    if (next.length === 0) return;
    const warnings = reviewWarnings(next);
    if (next !== cart && typed) {
      warnings.unshift({
        key: `typed:${typed.key}`,
        text: `${typed.modelName} — ${typed.color} (${plural(linePieces(typed), "piece")}) was still in the grid: it is now a line of this arrivage.`,
      });
    }
    if (warnings.length > 0) {
      setReview(warnings);
      setReviewOpen(true);
      return;
    }
    saveArrivage();
  };

  // Ctrl+Enter (⌘+Enter on a Mac) is Save arrivage from anywhere in the form,
  // through the same review. Captured first, so the grid's Enter does not also
  // stage the line; left alone while a picker or the review is open, and on
  // the receipt.
  const saveShortcut = useRef<(e: KeyboardEvent) => void>(() => {});
  saveShortcut.current = (e) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
    if (saved || reviewOpen || modelOpen || colourOpen || showNewModel) return;
    e.preventDefault();
    e.stopPropagation();
    handleSaveArrivage();
  };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => saveShortcut.current(e);
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);
  const [modKey, setModKey] = useState("Ctrl");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.userAgent)) setModKey("⌘");
  }, []);

  const saveArrivage = async () => {
    if (cart.length === 0 || saving) return;
    setReviewOpen(false);
    setSaving(true);
    setSaveError("");

    const lines = cart.map((l) => {
      const { cost, sizes } = lineCostPayload(l);
      return l.mode === "existing"
        ? { mode: "existing" as const, shoeId: l.shoeId, cost, sizes }
        : {
            mode: "new" as const,
            modelId: l.modelId,
            color: l.color,
            cost,
            sizes,
          };
    });

    try {
      const res = await fetch("/api/arrivals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          appendTo
            ? { arrivalId: appendTo.id, lines }
            : {
                reference: reference.trim() || undefined,
                note: note.trim() || undefined,
                lines,
              },
        ),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const message = data?.error || `The server refused it (${res.status}).`;
        setSaveError(message);
        toast.error("Arrivage not saved");
        return;
      }

      if (appendTo) {
        // Back to the arrivage, which now lists the new lines.
        setCart([]);
        setRestoredDraft(null);
        try {
          window.localStorage.removeItem(draftKey);
        } catch {
          // Blocked storage: nothing to clear.
        }
        toast.success(`${plural(totalPieces, "piece")} added to ${appendTo.name}`);
        router.push("/admin/arrivals");
        router.refresh();
        return;
      }

      setSaved({
        at: Date.now(),
        reference: reference.trim(),
        note: note.trim(),
        lines: cart,
        pieces: totalPieces,
        created: Array.isArray(data?.created) ? data.created : [],
      });
      setCart([]);
      setReference("");
      setNote("");
      // The entry form folds away behind the receipt: nothing of the old
      // Model stays live beside "saved".
      setModel(null);
      setPick(null);
      setQuantities({});
      setExtraSizes([]);
      setShowNewModel(false);
      setRestoredDraft(null);
      // The save changed stock, may have created colours and may have
      // unarchived some: the Model list is stale.
      fetchModels();
    } catch {
      setSaveError("No answer from the server — check the connection.");
      toast.error("Arrivage not saved");
    } finally {
      setSaving(false);
    }
  };

  // The receipt replaces the form, and the button that was just pressed goes
  // with it (on a phone, the whole bar): move the reader and focus to it.
  // "Start another" sends it back to the Model picker the same way.
  useEffect(() => {
    if (!saved) {
      if (focusModelOnReturn.current) modelTriggerRef.current?.focus();
      focusModelOnReturn.current = false;
      return;
    }
    receiptRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    receiptRef.current?.focus({ preventScroll: true });
  }, [saved]);

  const startAnother = () => {
    setSaved(null);
    setModel(null);
    setPick(null);
    setQuantities({});
    setExtraSizes([]);
    setLineError("");
    setSizeError("");
    setSizeDraft("");
    focusModelOnReturn.current = true;
  };

  const priceEmpty =
    newModel.basePrice.trim() === "" || Number(newModel.basePrice) === 0;

  const liveModels = models.filter((m) => !m.archived);
  const archivedModels = models.filter((m) => m.archived);
  const modelItem = (m: Model) => (
    <CommandItem
      key={m.id}
      value={m.id}
      keywords={[m.modelName]}
      onSelect={() => selectModel(m)}
    >
      <span className="min-w-0 truncate">{m.modelName}</span>
      <KindBadge kind={m.kind} className="ms-auto shrink-0" />
      <Check
        className={cn("shrink-0", model?.id === m.id ? "opacity-100" : "opacity-0")}
      />
    </CommandItem>
  );

  const stagedItems = visibleStaged.map((l) => (
    <CommandItem
      key={l.key}
      value={l.key}
      onSelect={() => selectColour({ kind: "new", color: l.color })}
    >
      <span className="min-w-0 truncate">{l.color}</span>
      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
        this arrivage
      </span>
    </CommandItem>
  ));

  return (
    <div className="w-full">
      {appendTo && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <p className="min-w-48 flex-1 text-pretty">
            Adding to <span className="font-medium">{appendTo.name}</span>: the
            lines you save join that arrivage.
          </p>
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/arrivals">Back to Arrivages</Link>
          </Button>
        </div>
      )}
      {restoredDraft && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border bg-card p-3 text-sm"
        >
          <History className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="min-w-48 flex-1 text-pretty">
            {restoredDraft.savedAt
              ? `Draft from ${draftTime.format(restoredDraft.savedAt)} restored`
              : "Unsaved draft restored"}
            {cart.length > 0 && (
              <span className="text-muted-foreground tabular-nums">
                {" · "}
                {plural(cart.length, "colour")} · {plural(totalPieces, "piece")}
              </span>
            )}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRestoredDraft(null)}
            >
              Continue
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={discardDraft}
            >
              Discard draft
            </Button>
          </div>
        </div>
      )}

      {saved ? (
        <ArrivageReceipt
          saved={saved}
          headingRef={receiptRef}
          error={loadError}
          onStartAnother={startAnother}
        />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        {/* ── Entry form ─────────────────────────────────────────────── */}
        <div className="min-w-0 space-y-6">
          {loadError && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label id="arrivage-model-label">Model</Label>
            <div className="flex min-w-0 gap-2">
              <Popover open={modelOpen} onOpenChange={setModelOpen}>
                <PopoverTrigger asChild>
                  <Button
                    ref={modelTriggerRef}
                    variant="outline"
                    role="combobox"
                    aria-expanded={modelOpen}
                    aria-labelledby="arrivage-model-label"
                    className="min-w-0 flex-1 justify-between"
                  >
                    <span className="min-w-0 truncate">
                      {model ? model.modelName : "Select a model…"}
                    </span>
                    <ChevronsUpDown className="shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-[var(--radix-popover-trigger-width)] p-0"
                >
                  {/* Matched on the name alone — the value is the id, which
                      must not turn "ad" into a hit on every uuid. */}
                  <Command
                    className="rounded-md"
                    filter={(_value, search, keywords) =>
                      colorKey(keywords?.[0] ?? "").includes(colorKey(search))
                        ? 1
                        : 0
                    }
                  >
                    <CommandInput placeholder="Search models…" />
                    <CommandList>
                      {/* Until the list arrives, "no model by that name" would
                          be a false answer. */}
                      {modelsState === "ready" ? (
                        <CommandEmpty>No model by that name.</CommandEmpty>
                      ) : (
                        <p
                          role="status"
                          className="py-6 text-center text-sm text-muted-foreground"
                        >
                          {modelsState === "loading"
                            ? "Loading models…"
                            : "The models did not load. Reload the page."}
                        </p>
                      )}
                      {liveModels.length > 0 && (
                        <CommandGroup>{liveModels.map(modelItem)}</CommandGroup>
                      )}
                      {/* Last and apart: picking one brings it back on save. */}
                      {archivedModels.length > 0 && (
                        <CommandGroup heading="Archived">
                          {archivedModels.map(modelItem)}
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              <Button
                type="button"
                onClick={() => {
                  setShowNewModel((open) => !open);
                  setNewModelErrors({});
                }}
                variant="outline"
                className="shrink-0"
                aria-expanded={showNewModel}
              >
                <Plus />
                New model
              </Button>
            </div>

            {model && !showNewModel && (
              <p className="text-xs text-muted-foreground">
                <KindBadge kind={model.kind} className="ms-0 me-1.5" />
                {SIZE_SCALE_LABELS[model.sizeScale]}
                {" · "}
                {model.basePrice > 0 ? (
                  <>
                    Price {formatDA(model.basePrice)}
                    {model.compareAtPrice != null &&
                      ` · compare-at ${formatDA(model.compareAtPrice)}`}
                  </>
                ) : (
                  "No price yet — hidden from the storefront until priced in Products."
                )}
                {model.websiteVisibility === "store-only" && (
                  <>
                    {" · "}
                    <span className="text-amber-700">
                      Store only: not on the website.
                    </span>
                  </>
                )}
                {model.archived &&
                  " · Archived: saving this arrivage brings it back."}
              </p>
            )}

            {showNewModel && (
              <div
                className="space-y-3 rounded-md border bg-card p-3"
                onKeyDown={(e) => {
                  // Enter in a field adds the model. On the buttons it must
                  // stay a click — Enter on Cancel cancels.
                  if (
                    e.key === "Enter" &&
                    e.target instanceof HTMLInputElement
                  ) {
                    e.preventDefault();
                    handleAddModel();
                  }
                }}
              >
                {/* Kind first and unpicked: it decides the sizes, and
                    whether the Model can reach Borrowers and the gallery
                    (ADR-0012), so it is never assumed. */}
                <div className="space-y-1.5">
                  <Label id="new-model-kind-label">Kind</Label>
                  <KindToggle
                    labelledBy="new-model-kind-label"
                    describedBy="new-model-kind-hint"
                    autoFocus
                    className="w-full"
                    value={newModel.kind}
                    onChange={(kind) => {
                      // The Kind pre-selects the scale and the website
                      // switch; the hint below says so, and the owner can
                      // still change either.
                      setNewModel({
                        ...newModel,
                        kind,
                        sizeScale: DEFAULT_SCALE[kind],
                        websiteVisibility: DEFAULT_WEBSITE_VISIBILITY[kind],
                      });
                      clearNewModelErrors("form");
                    }}
                  />
                  <p
                    id="new-model-kind-hint"
                    className="text-xs text-pretty text-muted-foreground"
                  >
                    {newModel.kind
                      ? `${KIND_LABELS[newModel.kind]} start on the ${
                          SIZE_SCALE_LABELS[DEFAULT_SCALE[newModel.kind]]
                        } scale and ${
                          WEBSITE_VISIBILITY_LABELS[
                            DEFAULT_WEBSITE_VISIBILITY[newModel.kind]
                          ]
                        }. Change either below.`
                      : "Pick one first: it sets the sizes, and only Shoes can be lent to Borrowers."}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-model-name">New model name</Label>
                  <Input
                    id="new-model-name"
                    placeholder="e.g. Air Force 1, Tech Fleece Hoodie"
                    enterKeyHint="done"
                    aria-invalid={!!newModelErrors.name}
                    aria-describedby={
                      newModelErrors.name ? "new-model-name-error" : undefined
                    }
                    value={newModel.name}
                    onChange={(e) => {
                      setNewModel({ ...newModel, name: e.target.value });
                      clearNewModelErrors("name", "form");
                    }}
                  />
                  {newModelErrors.name && (
                    <FieldError id="new-model-name-error">
                      {newModelErrors.name}
                    </FieldError>
                  )}
                </div>
                {newModel.kind && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="new-model-scale">Sizes</Label>
                      <SizeScaleSelect
                        id="new-model-scale"
                        className="w-full"
                        value={newModel.sizeScale}
                        onChange={(sizeScale) =>
                          setNewModel({ ...newModel, sizeScale })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label id="new-model-website-label">Website</Label>
                      <WebsiteVisibilityToggle
                        labelledBy="new-model-website-label"
                        value={newModel.websiteVisibility}
                        onChange={(websiteVisibility) =>
                          setNewModel({ ...newModel, websiteVisibility })
                        }
                      />
                      {newModel.websiteVisibility === "store-only" && (
                        <p className="flex items-start gap-1.5 text-xs text-pretty text-amber-700">
                          <EyeOff className="mt-px h-3.5 w-3.5 shrink-0" />
                          Not on the website: sold in the shop and in orders
                          you enter only.
                        </p>
                      )}
                    </div>
                  </>
                )}
                {/* Text with a digit keypad, not type="number": a number box
                    takes "8.5" and "1e3", and on iOS shows the punctuation
                    keyboard. Whole DA is digits only. */}
                <div className="grid grid-cols-2 items-start gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="new-model-price">Price (DA)</Label>
                    <Input
                      id="new-model-price"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      autoComplete="off"
                      placeholder="optional"
                      className="tabular-nums"
                      aria-invalid={!!newModelErrors.basePrice}
                      aria-describedby={
                        [
                          newModelErrors.basePrice && "new-model-price-error",
                          priceEmpty && "new-model-price-hint",
                        ]
                          .filter(Boolean)
                          .join(" ") || undefined
                      }
                      value={newModel.basePrice}
                      onChange={(e) => {
                        setNewModel({ ...newModel, basePrice: e.target.value });
                        clearNewModelErrors("basePrice", "form");
                      }}
                    />
                    {newModelErrors.basePrice && (
                      <FieldError id="new-model-price-error">
                        {newModelErrors.basePrice}
                      </FieldError>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="new-model-compare">Compare-at (DA)</Label>
                    <Input
                      id="new-model-compare"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      autoComplete="off"
                      placeholder="optional"
                      className="tabular-nums"
                      aria-invalid={!!newModelErrors.compareAtPrice}
                      aria-describedby={
                        newModelErrors.compareAtPrice
                          ? "new-model-compare-error"
                          : undefined
                      }
                      value={newModel.compareAtPrice}
                      onChange={(e) => {
                        setNewModel({
                          ...newModel,
                          compareAtPrice: e.target.value,
                        });
                        clearNewModelErrors("compareAtPrice", "form");
                      }}
                    />
                    {newModelErrors.compareAtPrice && (
                      <FieldError id="new-model-compare-error">
                        {newModelErrors.compareAtPrice}
                      </FieldError>
                    )}
                  </div>
                </div>
                {priceEmpty && (
                  <p
                    id="new-model-price-hint"
                    className="text-xs text-muted-foreground"
                  >
                    Without a price the model is hidden from the storefront
                    until you price it.
                  </p>
                )}
                {newModelErrors.form && (
                  <FieldError id="new-model-form-error">
                    {newModelErrors.form}
                  </FieldError>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setShowNewModel(false);
                      setNewModelErrors({});
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={handleAddModel}
                    aria-describedby={
                      newModelErrors.form ? "new-model-form-error" : undefined
                    }
                    disabled={
                      !newModel.kind || !newModel.name.trim() || addingModel
                    }
                  >
                    {addingModel ? "Adding…" : "Add model"}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* While a new Model is being made, the colour and grid below still
              belong to the old one: inert until the panel closes, so only the
              panel is live. What is typed in the grid stays put, and is
              staged when the new Model is added (selectModel). */}
          <div
            inert={showNewModel}
            className={cn(
              "space-y-6 transition-opacity",
              showNewModel && "opacity-40",
            )}
          >
          <div className="space-y-2">
            <Label id="arrivage-colour-label">Colour</Label>
            <Popover
              open={colourOpen}
              onOpenChange={(open) => {
                setColourOpen(open);
                if (!open) setColourSearch("");
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  ref={colourTriggerRef}
                  variant="outline"
                  role="combobox"
                  aria-expanded={colourOpen}
                  aria-labelledby="arrivage-colour-label"
                  disabled={!model}
                  className="w-full justify-between"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 truncate">
                      {pick
                        ? pickedName || "…"
                        : model
                          ? "Pick or type a colour…"
                          : "Select a model first"}
                    </span>
                    {pick?.kind === "new" && (
                      <Badge
                        variant="outline"
                        className="border-amber-500 text-amber-700"
                      >
                        new colour
                      </Badge>
                    )}
                    {pickedColour?.archived && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        (archived)
                      </span>
                    )}
                  </span>
                  <ChevronsUpDown className="shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-[var(--radix-popover-trigger-width)] p-0"
                onCloseAutoFocus={(e) => {
                  // After a pick, focus belongs in the grid, not back on the
                  // trigger.
                  if (!focusGridOnClose.current) return;
                  focusGridOnClose.current = false;
                  e.preventDefault();
                  gridRef.current?.querySelector("input")?.focus();
                }}
              >
                {/* Filtered by hand: cmdk's fuzzy match knows nothing about
                    colorKey, and the "new colour" entry must follow the same
                    rule the route uses to decide what a duplicate is. */}
                <Command shouldFilter={false} className="rounded-md">
                  <CommandInput
                    placeholder="Search, new colour or Product Code…"
                    value={colourSearch}
                    onValueChange={setColourSearch}
                  />
                  <CommandList>
                    {coloursLoading ? (
                      <div className="py-6 text-center text-sm text-muted-foreground">
                        Loading colours…
                      </div>
                    ) : (
                      <>
                        {!offerNew &&
                          visibleColours.length === 0 &&
                          visibleStaged.length === 0 && (
                            <div className="px-4 py-6 text-center text-sm text-pretty text-muted-foreground">
                              {typedCode !== null
                                ? `No colour of ${model?.modelName ?? "this model"} has Product Code ${typedCode}.`
                                : "No colours yet — type a name to add one."}
                            </div>
                          )}
                        {(visibleColours.length > 0 ||
                          visibleStaged.length > 0) && (
                          <CommandGroup>
                            {stagedLeads && stagedItems}
                            {visibleColours.map((c) => {
                              const staged = cart.some(
                                (l) => l.key === existingLineKey(c.id),
                              );
                              return (
                                <CommandItem
                                  key={c.id}
                                  value={existingLineKey(c.id)}
                                  onSelect={() =>
                                    selectColour({
                                      kind: "existing",
                                      shoeId: c.id,
                                    })
                                  }
                                >
                                  <span className="min-w-0 truncate">
                                    {c.color}
                                  </span>
                                  {c.archived && (
                                    <span className="shrink-0 text-xs text-muted-foreground">
                                      (archived)
                                    </span>
                                  )}
                                  {typedCode !== null && (
                                    <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                                      {c.productCode}
                                    </span>
                                  )}
                                  {staged && (
                                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                      this arrivage
                                    </span>
                                  )}
                                </CommandItem>
                              );
                            })}
                            {!stagedLeads && stagedItems}
                          </CommandGroup>
                        )}
                        {(nearColours.length > 0 || nearStaged.length > 0) && (
                          <CommandGroup heading="Did you mean">
                            {nearColours.map((c) => (
                              <CommandItem
                                key={c.id}
                                value={`near:${existingLineKey(c.id)}`}
                                onSelect={() =>
                                  selectColour({
                                    kind: "existing",
                                    shoeId: c.id,
                                  })
                                }
                              >
                                <span className="min-w-0 truncate">
                                  {c.color}
                                </span>
                                {c.archived && (
                                  <span className="shrink-0 text-xs text-muted-foreground">
                                    (archived)
                                  </span>
                                )}
                              </CommandItem>
                            ))}
                            {nearStaged.map((l) => (
                              <CommandItem
                                key={l.key}
                                value={`near:${l.key}`}
                                onSelect={() =>
                                  selectColour({ kind: "new", color: l.color })
                                }
                              >
                                <span className="min-w-0 truncate">
                                  {l.color}
                                </span>
                                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                  this arrivage
                                </span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        )}
                        {offerNew && (
                          <CommandGroup>
                            <CommandItem
                              value="__new-colour__"
                              className={cn(
                                newIsRisky &&
                                  "text-amber-700 data-[selected=true]:text-amber-700 [&_svg]:text-amber-700",
                              )}
                              onSelect={() =>
                                selectColour({
                                  kind: "new",
                                  color: cleanColorName(colourSearch),
                                })
                              }
                            >
                              <Plus />
                              <span className="min-w-0 truncate">
                                New colour “{cleanColorName(colourSearch)}”
                              </span>
                            </CommandItem>
                          </CommandGroup>
                        )}
                      </>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          {/* Enter anywhere in the grid submits the line. */}
          <form onSubmit={handleSubmitLine} className="space-y-4">
            <fieldset
              disabled={!pick}
              aria-describedby={lineError ? "arrivage-line-error" : undefined}
              className="min-w-0 space-y-2"
            >
              <legend className="flex w-full items-baseline justify-between text-sm font-medium">
                <span>{scale === "one-size" ? "Pieces" : "Pieces per size"}</span>
                <span className="text-xs font-normal tabular-nums text-muted-foreground">
                  {plural(linePiecesTotal, "piece")}
                </span>
              </legend>

              {/* As many columns as fit, each at least a thumb wide: five
                  across a phone, a dozen across a desk, never a gutter. */}
              <div
                ref={gridRef}
                className="grid grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-x-2 gap-y-3"
              >
                {sizes.map((size) => {
                  const stock = stockBySize.get(size);
                  // An id is one token: "One Size" must not split in two.
                  const stockId = `arrivage-stock-${size.replace(/\s+/g, "-")}`;
                  return (
                    <div
                      key={size}
                      className={cn(
                        "flex min-w-0 flex-col items-center gap-1",
                        size === ONE_SIZE && "col-span-2",
                      )}
                    >
                      <Label
                        htmlFor={`arrivage-size-${size}`}
                        className="text-xs tabular-nums"
                      >
                        {size}
                      </Label>
                      {/* Digit keypad on a phone. Enter adds the line, so
                          the key says "done", not "next". */}
                      <Input
                        id={`arrivage-size-${size}`}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        enterKeyHint="done"
                        autoComplete="off"
                        aria-describedby={pickedColour ? stockId : undefined}
                        value={quantities[size] ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setQuantities((prev) => ({
                            ...prev,
                            [size]: digitsOnly(raw, prev[size] ?? ""),
                          }));
                          setLineError("");
                        }}
                        onFocus={(e) => e.target.select()}
                        className={cn(
                          "h-11 px-1 text-center tabular-nums lg:h-9",
                          toQuantity(quantities[size]) > 0 && "border-primary",
                        )}
                      />
                      {pickedColour && (
                        <>
                          <span
                            aria-hidden
                            className="text-[11px] whitespace-nowrap tabular-nums text-muted-foreground"
                          >
                            {stock == null ? "new" : `now ${stock}`}
                          </span>
                          <span id={stockId} className="sr-only">
                            {stock == null
                              ? "This colour does not have this size yet."
                              : `${stock} in stock now.`}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Shoe EU only, the one open scale: a size is a number and may
                  be a half (36.5), hence the decimal keypad. Its own row under
                  the grid, so it never wraps alone and leaves a gap in it. */}
              {(scale === "shoe-eu" || repeatSizes.length > 0) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {scale === "shoe-eu" && (
                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor="arrivage-add-size"
                        className="text-xs font-normal text-muted-foreground"
                      >
                        Another size
                      </Label>
                      <Input
                        id="arrivage-add-size"
                        inputMode="decimal"
                        enterKeyHint="next"
                        autoComplete="off"
                        placeholder="46"
                        aria-invalid={!!sizeError}
                        aria-describedby={
                          sizeError ? "arrivage-add-size-error" : undefined
                        }
                        value={sizeDraft}
                        onChange={(e) => {
                          setSizeDraft(e.target.value);
                          setSizeError("");
                        }}
                        onKeyDown={(e) => {
                          // Enter here adds the size; it must not submit the line.
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addSize();
                          }
                        }}
                        className="h-11 w-20 px-1 text-center tabular-nums lg:h-9"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-11 shrink-0 lg:size-9"
                        onClick={addSize}
                        aria-label="Add size"
                      >
                        <Plus />
                      </Button>
                    </div>
                  )}
                  {repeatSizes.length > 0 && lastLine && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={repeatLastSizes}
                      className="ms-auto h-11 min-w-0 max-w-full text-muted-foreground lg:h-9"
                    >
                      <Copy />
                      <span className="min-w-0 truncate">
                        Same sizes as {lastLine.color}
                      </span>
                    </Button>
                  )}
                </div>
              )}

              {sizeError && (
                <FieldError id="arrivage-add-size-error">{sizeError}</FieldError>
              )}

              <p className="text-xs text-muted-foreground">
                {!pick
                  ? "Pick a colour to enter what arrived."
                  : pickedColour
                    ? "Under each size: what is in stock now, or “new” when this colour does not have the size yet. Empty sizes are not added."
                    : "Empty sizes are not added."}
              </p>
            </fieldset>

            {lineError && (
              <FieldError id="arrivage-line-error">{lineError}</FieldError>
            )}

            <Button
              type="submit"
              variant="outline"
              className="h-11 w-full lg:h-9"
              disabled={!pick}
              aria-describedby={lineError ? "arrivage-line-error" : undefined}
            >
              {stagedLine ? <Check /> : <Plus />}
              {stagedLine ? "Update line" : "Add to arrivage"}
            </Button>
          </form>
          </div>
        </div>

        {/* ── The arrivage ───────────────────────────────────────────── */}
        {/* Totals, reference, note and Save sit at the top and never move;
            the lines grow below them, so a new line cannot push Save away
            from where the last click found it. */}
        <aside aria-label="Current arrivage" className="min-w-0 space-y-4 lg:sticky lg:top-20">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Current arrivage</h2>
            <span className="text-sm tabular-nums text-muted-foreground">
              {plural(cart.length, "colour")} · {plural(totalPieces, "piece")}
            </span>
          </div>

          {!appendTo && (
          <div className="space-y-2">
            <div className="space-y-1.5">
              <Label htmlFor="arrivage-reference">Reference</Label>
              <Input
                id="arrivage-reference"
                placeholder="optional"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="arrivage-note">Note</Label>
              <Input
                id="arrivage-note"
                placeholder="supplier, invoice… (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>
          )}

          <div className="flex gap-2">
            <Button
              type="button"
              onClick={handleSaveArrivage}
              disabled={saving || cart.length === 0}
              aria-keyshortcuts="Control+Enter Meta+Enter"
              className="flex-1"
            >
              {saving ? "Saving…" : "Save arrivage"}
              {!saving && (
                <Key k={`${modKey} ↵`} className="hidden lg:inline" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={discardDraft}
              disabled={saving || (cart.length === 0 && !reference && !note)}
            >
              Discard
            </Button>
          </div>

          {/* Under Save, not above it: a failed save must not move the
              button the next click is aimed at. */}
          {saveError && cart.length > 0 && (
            <Alert variant="destructive" aria-live="assertive">
              <AlertCircle />
              <AlertDescription className="gap-2">
                <p>
                  <span className="font-medium">Arrivage not saved.</span>{" "}
                  {saveError}
                  {/[.!?]$/.test(saveError) ? "" : "."} Nothing was added to
                  stock; the lines are still
                  here.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={saveArrivage}
                  disabled={saving}
                >
                  {saving ? "Retrying…" : "Retry save"}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {cart.length > 0 ? (
            // Scrolls on its own on desktop, so the column never outgrows
            // the window.
            <ul
              aria-label="Lines"
              className="space-y-2 border-t pt-4 lg:max-h-[calc(100dvh-27rem)] lg:min-h-28 lg:overflow-y-auto lg:p-0.5 lg:pt-4"
            >
              {cart.map((line) => (
                <li key={line.key}>
                  <AddedShoeCard
                    modelName={line.modelName}
                    color={line.color}
                    sizes={line.sizes}
                    isNew={line.mode === "new"}
                    active={line.key === lineKey}
                    onSelect={() => editLine(line)}
                    onRemove={() => removeLine(line.key)}
                    costSlot={
                      <LineCost
                        line={line}
                        onChange={(size, raw) => setLineCost(line.key, size, raw)}
                      />
                    }
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border border-dashed p-4 text-sm text-pretty text-muted-foreground">
              Nothing staged yet. Build the shipment colour by colour, then
              save it as one arrivage.
            </p>
          )}
        </aside>
      </div>
      )}

      {/* Phone: the arrivage is below the fold, so its totals and Save ride
          along the bottom edge. */}
      {cart.length > 0 && (
        <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8 lg:hidden">
          <div className="min-w-0">
            <p className="text-sm font-medium tabular-nums">
              {plural(cart.length, "colour")} · {plural(totalPieces, "piece")}
            </p>
            {/* The Reference sits above the lines, far up the page: the bar
                shows it, or offers a way to it, before Save. */}
            {reference.trim() ? (
              <p className="truncate text-xs text-muted-foreground">
                Reference{" "}
                <span className="text-foreground">{reference.trim()}</span>
              </p>
            ) : (
              <button
                type="button"
                className="-my-1 py-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                onClick={() => {
                  const field = document.getElementById("arrivage-reference");
                  field?.scrollIntoView({ block: "center", behavior: "smooth" });
                  field?.focus({ preventScroll: true });
                }}
              >
                Add a reference
              </button>
            )}
          </div>
          <Button
            type="button"
            className="shrink-0"
            onClick={saveError ? saveArrivage : handleSaveArrivage}
            disabled={saving}
          >
            {saving ? "Saving…" : saveError ? "Retry save" : "Save arrivage"}
          </Button>
        </div>
      )}

      <AlertDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Check this arrivage before saving</AlertDialogTitle>
            <AlertDialogDescription>
              {plural(cart.length, "colour")} · {plural(totalPieces, "piece")}.
              A saved arrivage cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-[50dvh] space-y-2 overflow-y-auto text-sm">
            {review.map((w) => (
              <li key={w.key} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span className="min-w-0 break-words">{w.text}</span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={saveArrivage}>
              Save arrivage
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const savedTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * The end of an arrivage: every saved line as it went to stock, to tick off
 * against the supplier's invoice, and the next step for each new colour.
 * It replaces the entry form, so "saved" is the only thing on the page.
 */
function ArrivageReceipt({
  saved,
  headingRef,
  error,
  onStartAnother,
}: {
  saved: Saved;
  headingRef: React.Ref<HTMLHeadingElement>;
  error: string;
  onStartAnother: () => void;
}) {
  // A created colour is matched back to its line by Model and colour name,
  // the same identity the cart keys new lines on.
  const remaining = [...saved.created];
  const photoFor = (line: CartLine): CreatedColour | undefined => {
    if (line.mode !== "new") return undefined;
    const i = remaining.findIndex(
      (c) =>
        c.modelName === line.modelName &&
        colorKey(c.color) === colorKey(line.color),
    );
    return i === -1 ? undefined : remaining.splice(i, 1)[0];
  };
  const rows = saved.lines.map((line) => ({ line, created: photoFor(line) }));

  return (
    <section
      role="status"
      aria-labelledby="arrivage-receipt-heading"
      className="max-w-3xl space-y-5"
    >
      {error && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 space-y-1">
          <h2
            id="arrivage-receipt-heading"
            ref={headingRef}
            tabIndex={-1}
            className="scroll-mt-24 text-lg font-semibold outline-none"
          >
            Arrivage saved
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">
            Added to stock at {savedTime.format(saved.at)}
            {saved.reference && (
              <>
                {" · "}Reference{" "}
                <span className="text-foreground">{saved.reference}</span>
              </>
            )}
          </p>
          {saved.note && (
            <p className="text-sm text-pretty break-words">{saved.note}</p>
          )}
        </div>
      </div>

      <div className="rounded-md border bg-card text-card-foreground">
        <ul className="divide-y">
          {rows.map(({ line, created }) => {
            const pieces = linePieces(line);
            return (
              <li
                key={line.key}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 p-3"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words text-sm font-medium">
                      {line.modelName} — {line.color}
                    </span>
                    {line.mode === "new" && (
                      <Badge
                        variant="outline"
                        className="shrink-0 border-amber-500 text-amber-700"
                      >
                        new colour
                      </Badge>
                    )}
                  </div>
                  <ul
                    aria-label="Sizes"
                    className="mt-2 flex flex-wrap gap-1.5"
                  >
                    {line.sizes.map((s) => (
                      <li
                        key={s.size}
                        className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums"
                      >
                        {s.size}
                        <span className="text-muted-foreground">×</span>
                        {s.quantity}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {created && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/admin/products/${created.shoeId}/edit`}>
                        <Camera />
                        Add photos
                      </Link>
                    </Button>
                  )}
                  <span className="w-20 text-right text-sm tabular-nums">
                    {plural(pieces, "piece")}
                  </span>
                </div>
              </li>
            );
          })}

          {/* A created colour the lines did not name (renamed on the way
              in) still gets its photo link. */}
          {remaining.map((c) => (
            <li
              key={c.shoeId}
              className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
            >
              <span className="min-w-0 break-words">
                {c.modelName} — {c.color}{" "}
                <span className="text-muted-foreground">(new colour)</span>
              </span>
              <Button asChild variant="outline" size="sm">
                <Link href={`/admin/products/${c.shoeId}/edit`}>
                  <Camera />
                  Add photos
                </Link>
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t bg-muted/40 px-3 py-2.5 text-sm font-medium tabular-nums">
          <span>{plural(saved.lines.length, "colour")}</span>
          <span>{plural(saved.pieces, "piece")}</span>
        </div>
      </div>

      {saved.created.length > 0 && (
        <p className="text-sm text-pretty text-muted-foreground">
          New colours have no photograph yet, so they stay off the storefront
          until one is added.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onStartAnother}>
          <Plus />
          Start another arrivage
        </Button>
        <Button asChild variant="outline">
          <Link href="/admin/arrivals">View arrivages</Link>
        </Button>
      </div>
    </section>
  );
}

/**
 * A staged line's Cost per piece (ADR-0017): one box for the colour, and a
 * box per size for a size that cost something else. Blank is allowed: those
 * pieces get no cost and the catalog keeps its own.
 */
function LineCost({
  line,
  onChange,
}: {
  line: CartLine;
  onChange: (size: string | null, raw: string) => void;
}) {
  const hasOwn = line.sizes.some((s) => (line.sizeCosts?.[s.size] ?? "") !== "");
  const [open, setOpen] = useState(hasOwn);
  const lineCost = line.cost ?? "";
  return (
    <div className="space-y-2 border-t px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Cost
          <Input
            inputMode="numeric"
            className="h-7 w-24 text-sm tabular-nums"
            placeholder="no cost"
            value={lineCost}
            onChange={(e) => onChange(null, e.target.value)}
            aria-label={`Cost per piece of ${line.modelName} ${line.color}`}
          />
          DA
        </label>
        {lineCost !== "" && line.sizes.length > 1 && (
          <button
            type="button"
            className="text-xs text-muted-foreground underline-offset-2 hover:underline"
            onClick={() => {
              // Back to one Cost for the line: the sizes' own go.
              if (open || hasOwn) for (const sz of line.sizes) onChange(sz.size, "");
              setOpen(!(open || hasOwn));
            }}
            aria-expanded={open || hasOwn}
          >
            {open || hasOwn ? "Same Cost for every size" : "A size cost something else"}
          </button>
        )}
      </div>
      {lineCost !== "" && line.sizes.length > 1 && (open || hasOwn) && (
        <div className="flex flex-wrap gap-2">
          {line.sizes.map((s) => (
            <label key={s.size} className="flex items-center gap-1 text-xs text-muted-foreground">
              {s.size}
              <Input
                inputMode="numeric"
                className="h-7 w-20 text-sm tabular-nums"
                placeholder={lineCost}
                value={line.sizeCosts?.[s.size] ?? ""}
                onChange={(e) => onChange(s.size, e.target.value)}
                aria-label={`Cost of size ${s.size}`}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

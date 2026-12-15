import type { ReactNode } from "react";
import { X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { ArrivalSize } from "@/lib/arrivals/form";
import { cn } from "@/lib/utils";

export interface AddedShoeCardProps {
  modelName: string;
  color: string;
  /** Each size with its own quantity, in the order they should read. */
  sizes: ArrivalSize[];
  /** The arrivage will create this colour. */
  isNew?: boolean;
  /** This line is the one loaded in the form. */
  active?: boolean;
  onSelect: () => void;
  onRemove: () => void;
  /** Under the line: its Cost boxes. */
  costSlot?: ReactNode;
}

/** One line of the arrivage: a colour and what arrived of it, size by size. */
export default function AddedShoeCard({
  modelName,
  color,
  sizes,
  isNew,
  active,
  onSelect,
  onRemove,
  costSlot,
}: AddedShoeCardProps) {
  const pieces = sizes.reduce((sum, s) => sum + s.quantity, 0);

  return (
    <div
      className={cn(
        "w-full min-w-0 rounded-md border bg-card text-card-foreground shadow-xs transition-colors",
        isNew && !active && "border-amber-500",
        active && "border-primary ring-1 ring-primary/40",
      )}
    >
    <div className="flex w-full min-w-0 items-start gap-1">
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Edit ${color}, ${modelName}`}
        aria-current={active ? "true" : undefined}
        className="min-w-0 flex-1 rounded-md p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex min-w-0 items-center gap-2">
          {/* The colour leads: within one arrivage it is what tells the
              lines apart, and the Model often repeats. */}
          <span className="truncate text-sm font-medium">{color}</span>
          {isNew && (
            // Amber: saving creates this colour, so a typo here becomes a
            // second Product beside the real one.
            <Badge
              variant="outline"
              className="shrink-0 border-amber-500 text-amber-700"
            >
              new colour
            </Badge>
          )}
          <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
            {pieces} piece{pieces === 1 ? "" : "s"}
          </span>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{modelName}</p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {sizes.map((s) => (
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
      </button>

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${modelName} ${color} from the arrivage`}
        className="m-1.5 shrink-0 rounded-md p-1.5 text-muted-foreground outline-none transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
    {costSlot}
    </div>
  );
}

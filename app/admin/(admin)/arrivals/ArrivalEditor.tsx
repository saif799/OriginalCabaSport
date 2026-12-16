"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type EditableLine = {
  id: string;
  received: number;
  size: string;
  currentStock: number;
  color: string;
  modelName: string;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What a correction that took pieces back out tells the person who made it. */
function reportFloored(floored: unknown) {
  if (typeof floored === "number" && floored > 0) {
    toast.warning(
      `${plural(floored, "piece")} had already left stock: stock stopped at 0.`,
    );
  }
}

/**
 * Corrects an arrivage recorded wrongly (ADR-0018): its reference and note,
 * how many of each size it received, its lines, or the whole of it. Every
 * change is saved on its own and moves stock by the difference.
 */
export function ArrivalEditor({
  arrivalId,
  reference,
  note,
  lines,
  canDelete,
  canAddLines,
  onChanged,
  onDone,
}: {
  arrivalId: string;
  reference: string | null;
  note: string | null;
  lines: EditableLine[];
  /** The Owner's password Session: deleting an arrivage is theirs alone. */
  canDelete: boolean;
  /** Holds Add Stock too, which is where lines are added. */
  canAddLines: boolean;
  /** After any write: reload the arrivage. */
  onChanged: () => Promise<void>;
  onDone: () => void;
}) {
  const router = useRouter();
  const [details, setDetails] = useState({ reference: reference ?? "", note: note ?? "" });
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((line) => [line.id, String(line.received)])),
  );
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<EditableLine | null>(null);
  const [deleting, setDeleting] = useState(false);

  const send = async (
    method: "PATCH" | "DELETE",
    body?: Record<string, unknown>,
  ): Promise<{ floored?: number } | null> => {
    setBusy(true);
    try {
      const res = await fetch(`/api/arrivals/${arrivalId}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || `The server refused it (${res.status}).`);
        return null;
      }
      return data;
    } catch {
      toast.error("No answer from the server — check the connection.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveDetails = async () => {
    const changed =
      details.reference.trim() !== (reference ?? "") || details.note.trim() !== (note ?? "");
    if (!changed) return;
    const data = await send("PATCH", { op: "details", ...details });
    if (!data) return;
    toast.success("Arrivage saved");
    await onChanged();
    router.refresh();
  };

  const saveQuantity = async (line: EditableLine) => {
    const text = quantities[line.id]?.trim() ?? "";
    const quantity = Number(text);
    if (text === "" || quantity === line.received) {
      setQuantities((prev) => ({ ...prev, [line.id]: String(line.received) }));
      return;
    }
    const data = await send("PATCH", { op: "set-quantity", itemId: line.id, quantity });
    if (!data) {
      setQuantities((prev) => ({ ...prev, [line.id]: String(line.received) }));
      return;
    }
    toast.success(`${line.modelName} ${line.color}, size ${line.size}: ${quantity} received`);
    reportFloored(data.floored);
    await onChanged();
    router.refresh();
  };

  const confirmRemove = async () => {
    if (!removing) return;
    const line = removing;
    const data = await send("PATCH", { op: "remove-line", itemId: line.id });
    setRemoving(null);
    if (!data) return;
    toast.success(`Removed ${line.modelName} ${line.color}, size ${line.size}`);
    reportFloored(data.floored);
    await onChanged();
    router.refresh();
  };

  const confirmDelete = async () => {
    const data = await send("DELETE");
    setDeleting(false);
    if (!data) return;
    toast.success("Arrivage deleted");
    reportFloored(data.floored);
    onDone();
    router.refresh();
  };

  const pieces = lines.reduce((sum, line) => sum + line.received, 0);

  return (
    <div className="space-y-3 rounded-md border bg-background p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`ref-${arrivalId}`}>Reference</Label>
          <Input
            id={`ref-${arrivalId}`}
            value={details.reference}
            onChange={(e) => setDetails((d) => ({ ...d, reference: e.target.value }))}
            onBlur={saveDetails}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            disabled={busy}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`note-${arrivalId}`}>Note</Label>
          <Input
            id={`note-${arrivalId}`}
            value={details.note}
            onChange={(e) => setDetails((d) => ({ ...d, note: e.target.value }))}
            onBlur={saveDetails}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            disabled={busy}
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Changing what was received moves stock by the difference. Taking pieces
        back out stops at 0 if some have already left.
      </p>

      {lines.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Size</TableHead>
              <TableHead className="w-28">Received</TableHead>
              <TableHead>Current stock</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell>
                  <div className="font-medium truncate">{line.modelName}</div>
                  <div className="text-xs text-muted-foreground truncate">{line.color}</div>
                </TableCell>
                <TableCell>{line.size}</TableCell>
                <TableCell>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    aria-label={`Received, size ${line.size}`}
                    className="h-8 w-20 tabular-nums"
                    value={quantities[line.id] ?? ""}
                    onChange={(e) =>
                      setQuantities((prev) => ({ ...prev, [line.id]: e.target.value }))
                    }
                    onBlur={() => saveQuantity(line)}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    disabled={busy}
                  />
                </TableCell>
                <TableCell className="tabular-nums">{line.currentStock}</TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-destructive"
                    aria-label={`Remove size ${line.size} of ${line.modelName} ${line.color}`}
                    onClick={() => setRemoving(line)}
                    disabled={busy}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {canAddLines && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/add-shoes?arrival=${arrivalId}`}>
                <Plus className="size-4" />
                Add lines
              </Link>
            </Button>
          )}
          {canDelete && (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={() => setDeleting(true)}
              disabled={busy}
            >
              <Trash2 className="size-4" />
              Delete arrivage
            </Button>
          )}
        </div>
        <Button size="sm" onClick={onDone} disabled={busy}>
          Done
        </Button>
      </div>

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this line?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing &&
                `${plural(removing.received, "piece")} of ${removing.modelName} ${removing.color}, size ${removing.size}, go back out of stock (${removing.currentStock} in stock now; it stops at 0).`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRemove} disabled={busy}>
              Remove line
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this arrivage?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  {plural(pieces, "piece")} go back out of stock. A size that has
                  already sold stops at 0. The stock history keeps the trace.
                </p>
                {lines.length > 0 && (
                  <ul className="max-h-48 overflow-y-auto text-sm">
                    {lines.map((line) => (
                      <li key={line.id}>
                        −{line.received} {line.modelName} {line.color}, size {line.size}
                        <span className="text-muted-foreground">
                          {" "}
                          ({line.currentStock} in stock)
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={busy}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Delete arrivage
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

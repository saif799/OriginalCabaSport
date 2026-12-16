"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, ListChecks, Pencil, Tags } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { historyHref } from "@/app/admin/(admin)/history/params";
import { formatDA } from "@/lib/format";
import type { ArrivalCostLine } from "@/lib/arrivals/costs";
import { ArrivalCostEditor } from "./ArrivalCostEditor";
import { ArrivalEditor } from "./ArrivalEditor";

export type ArrivalSummary = {
  id: string;
  reference: string | null;
  note: string | null;
  createdAt: string | Date;
  variantCount: number;
  totalPairs: number;
  /** Σ pieces × Arrivage Cost; null when no size has a Cost. */
  totalCost: number | null;
  /** No size left blank. */
  complete: boolean;
};

type ArrivalItem = {
  id: string;
  received: number;
  /** This size's Arrivage Cost; null when left blank. */
  cost: number | null;
  inventoryId: string;
  size: string;
  currentStock: number;
  shoeId: string;
  color: string;
  modelName: string;
};

type ArrivalDetail = ArrivalSummary & {
  items: ArrivalItem[];
  costLines: ArrivalCostLine[];
};

function formatDateTime(value: string | Date) {
  return new Date(value).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ArrivalsList({
  arrivals,
  canPrintLabels,
  canDelete,
  canAddLines,
}: {
  arrivals: ArrivalSummary[];
  /** Holds the Till too, so the Labels page will open for them. */
  canPrintLabels: boolean;
  /** The Owner's password Session: deleting an arrivage is theirs alone. */
  canDelete: boolean;
  /** Holds Add Stock too, where lines are added to an arrivage. */
  canAddLines: boolean;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, ArrivalDetail>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const router = useRouter();

  const load = async (id: string) => {
    const res = await fetch(`/api/arrivals/${id}`);
    if (res.ok) {
      const data: ArrivalDetail = await res.json();
      setDetails((prev) => ({ ...prev, [id]: data }));
    }
  };

  const toggle = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (!details[id]) {
      setLoadingId(id);
      try {
        await load(id);
      } catch {
        // leave the row expanded with the loading/empty state
      } finally {
        setLoadingId(null);
      }
    }
  };

  if (arrivals.length === 0) {
    return (
      <div className="rounded-md border p-8 text-center text-muted-foreground">
        No arrivages yet. Add stock to record your first shipment.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10" />
            <TableHead>Arrivage</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Variants</TableHead>
            <TableHead>Pieces</TableHead>
            <TableHead>Total Cost</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {arrivals.map((a, index) => {
            const number = arrivals.length - index;
            const isOpen = expandedId === a.id;
            const detail = details[a.id];
            return (
              <Fragment key={a.id}>
                <TableRow
                  className="cursor-pointer"
                  onClick={() => toggle(a.id)}
                >
                  <TableCell>
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">
                      {a.reference || `Arrivage #${number}`}
                    </div>
                    {a.note && (
                      <div className="text-xs text-muted-foreground">
                        {a.note}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {formatDateTime(a.createdAt)}
                  </TableCell>
                  <TableCell>{a.variantCount}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{a.totalPairs}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {a.totalCost === null ? (
                      <span className="text-sm text-muted-foreground">No costs</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums">{formatDA(a.totalCost)}</span>
                        {!a.complete && (
                          <Badge
                            variant="outline"
                            className="text-amber-700"
                            title="Some lines have no Cost: this is not the whole bill"
                          >
                            incomplete
                          </Badge>
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>

                {isOpen && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={6} className="bg-muted/30 p-0">
                      {loadingId === a.id && !detail ? (
                        <div className="p-4 text-sm text-muted-foreground">
                          Loading…
                        </div>
                      ) : detail && correctingId === a.id ? (
                        <div className="p-3">
                          <ArrivalEditor
                            key={detail.items.map((i) => `${i.id}=${i.received}`).join()}
                            arrivalId={a.id}
                            reference={detail.reference}
                            note={detail.note}
                            lines={detail.items}
                            canDelete={canDelete}
                            canAddLines={canAddLines}
                            onChanged={() => load(a.id)}
                            onDone={() => setCorrectingId(null)}
                          />
                        </div>
                      ) : detail ? (
                        <div className="space-y-2 p-3">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingId(null);
                                setCorrectingId(a.id);
                              }}
                            >
                              <ListChecks className="size-4" />
                              Edit
                            </Button>
                            {editingId !== a.id && detail.items.length > 0 && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingId(a.id)}
                              >
                                <Pencil className="size-4" />
                                Correct costs
                              </Button>
                            )}
                            {canPrintLabels && detail.items.length > 0 && (
                              <Button variant="outline" size="sm" asChild>
                                <Link href={`/admin/till/labels?arrival=${a.id}`}>
                                  <Tags className="size-4" />
                                  Print labels
                                </Link>
                              </Button>
                            )}
                          </div>
                          {editingId === a.id && (
                            <ArrivalCostEditor
                              arrivalId={a.id}
                              lines={detail.costLines}
                              onCancel={() => setEditingId(null)}
                              onSaved={async () => {
                                setEditingId(null);
                                await load(a.id);
                                router.refresh();
                              }}
                            />
                          )}
                          {detail.items.length === 0 ? (
                            <div className="p-2 text-sm text-muted-foreground">
                              No items in this arrivage.
                            </div>
                          ) : (
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Product</TableHead>
                                <TableHead>Size</TableHead>
                                <TableHead>Received</TableHead>
                                <TableHead>Cost</TableHead>
                                <TableHead>Current stock</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {detail.items.map((item) => (
                                <TableRow key={item.id}>
                                  <TableCell>
                                    <div className="flex items-center gap-2">
                                      {/* Into the stock history, with this colour picked. */}
                                      <Link
                                        href={historyHref({ shoeIds: [item.shoeId] })}
                                        className="min-w-0 hover:underline"
                                        title="See this colour's stock history"
                                      >
                                        <div className="font-medium truncate">
                                          {item.modelName}
                                        </div>
                                        <div className="text-xs text-muted-foreground truncate">
                                          {item.color}
                                        </div>
                                      </Link>
                                    </div>
                                  </TableCell>
                                  <TableCell>{item.size}</TableCell>
                                  <TableCell>+{item.received}</TableCell>
                                  <TableCell className="whitespace-nowrap tabular-nums">
                                    {item.cost === null ? (
                                      <span className="text-muted-foreground">no cost</span>
                                    ) : (
                                      formatDA(item.cost)
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <Badge
                                      variant={
                                        item.currentStock === 0
                                          ? "destructive"
                                          : "outline"
                                      }
                                    >
                                      {item.currentStock} in stock
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                          )}
                        </div>
                      ) : (
                        <div className="p-4 text-sm text-muted-foreground">
                          No items in this arrivage.
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

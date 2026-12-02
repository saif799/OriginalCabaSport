"use client";

import { useEffect, useState } from "react";
import { Download, Flag, Search } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatDA } from "@/lib/format";
import { formatShopDay } from "@/lib/shopTime";
import { useUrlParams } from "@/lib/hooks/useUrlParams";
import type { TillSaleLineView, TillSaleView } from "@/lib/till/read";
import type { DateMode } from "./params";

interface StoreSalesTableProps {
  data: TillSaleView[];
  /** Rows matching the current filters, not the row count of this page. */
  total: number;
  page: number;
  pageCount: number;
  query: string;
  dateMode: DateMode;
  from: string;
  to: string;
  /** "owner", an Employee's id, or "" for everyone. */
  seller: string;
  withFreeLines: boolean;
  sellers: { value: string; label: string }[];
  soldToday: number;
}

function time(value: string | Date) {
  return new Date(value).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function lineName(line: TillSaleLineView) {
  if (line.freeName !== null) return line.freeName;
  return `${line.modelName} ${line.color} ${line.size}`;
}

/** The Charged Price, with the List Price under it where they differ. */
function Price({ line }: { line: TillSaleLineView }) {
  if (line.chargedPrice === null) {
    return <span className="text-muted-foreground">no price</span>;
  }
  const differs = line.listPrice !== null && line.listPrice !== line.chargedPrice;
  return (
    <span className="whitespace-nowrap tabular-nums">
      {formatDA(line.chargedPrice)}
      {differs && (
        <span className="ml-1 text-xs text-muted-foreground line-through">
          {formatDA(line.listPrice!)}
        </span>
      )}
    </span>
  );
}

export function StoreSalesTable({
  data,
  total,
  page,
  pageCount,
  query,
  dateMode,
  from,
  to,
  seller,
  withFreeLines,
  sellers,
  soldToday,
}: StoreSalesTableProps) {
  const { isPending, setParams } = useUrlParams();
  const [search, setSearch] = useState(query);

  useEffect(() => {
    if (search === query) return;
    const timer = setTimeout(() => {
      setParams({ q: search || null, page: null }, "replace");
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query, setParams]);

  /** Exports the rows on screen only — the rest of the result set is in the database. */
  const exportCsv = () => {
    const header = [
      "Sale",
      "Day",
      "Time",
      "Seller",
      "Customer",
      "Customer phone",
      "Lines",
      "Basket discount",
      "Total",
      "Cash",
      "Credit",
      "Free lines",
      "Voided",
      "Voided by",
    ];
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const money = (n: number | null) => (n === null ? "" : String(n));
    const lines = data.map((sale) =>
      [
        String(sale.saleNumber),
        sale.shopDay,
        new Date(sale.createdAt).toISOString(),
        sale.seller ?? "",
        sale.customer?.name ?? "",
        sale.customer?.phone ?? "",
        sale.lines
          .map((l) => `${lineName(l)} x${l.quantity} @ ${money(l.chargedPrice)}`)
          .join("; "),
        String(sale.basketDiscount),
        money(sale.total),
        money(sale.cash),
        String(sale.creditPart),
        sale.hasFreeLine ? "yes" : "",
        sale.voided ? new Date(sale.voided.at).toISOString() : "",
        sale.voided?.by ?? "",
      ]
        .map(escape)
        .join(","),
    );
    const csv = [header.map(escape).join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `till-sales-page-${page}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isFiltered =
    query !== "" || dateMode !== "all" || seller !== "" || withFreeLines;

  return (
    <div>
      <div className="flex flex-col gap-3 py-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search item, Free Line or Customer..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-72 pl-8"
            />
          </div>

          <div className="flex w-fit items-center gap-1 rounded-lg border bg-muted/40 p-1">
            {(["all", "today", "custom"] as DateMode[]).map((mode) => (
              <Button
                key={mode}
                variant={dateMode === mode ? "default" : "ghost"}
                size="sm"
                onClick={() =>
                  setParams({
                    date: mode === "all" ? null : mode,
                    // The range only means anything in custom mode.
                    from: mode === "custom" ? from || null : null,
                    to: mode === "custom" ? to || null : null,
                    page: null,
                  })
                }
                className="capitalize"
              >
                {mode}
              </Button>
            ))}
          </div>

          {dateMode === "custom" && (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={from}
                onChange={(event) =>
                  setParams({ from: event.target.value || null, page: null })
                }
                className="w-auto"
              />
              <span className="text-sm text-muted-foreground">to</span>
              <Input
                type="date"
                value={to}
                onChange={(event) =>
                  setParams({ to: event.target.value || null, page: null })
                }
                className="w-auto"
              />
            </div>
          )}

          <select
            aria-label="Seller"
            value={seller}
            onChange={(event) =>
              setParams({ seller: event.target.value || null, page: null })
            }
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            <option value="">All sellers</option>
            {sellers.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>

          <Button
            variant={withFreeLines ? "default" : "outline"}
            size="sm"
            className="gap-2"
            onClick={() =>
              setParams({ free: withFreeLines ? null : "1", page: null })
            }
          >
            <Flag className="h-4 w-4" />
            With Free Lines
          </Button>
        </div>

        <div className="flex items-center gap-3">
          <p className="whitespace-nowrap text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{soldToday}</span> sold
            today · <span className="font-medium text-foreground">{total}</span>{" "}
            in view
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={exportCsv}
            disabled={data.length === 0}
            className="gap-2"
            title="Exports the rows on this page"
          >
            <Download className="h-4 w-4" />
            CSV (page)
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sale</TableHead>
              <TableHead>Lines</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Paid</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Seller</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody
            className={cn(
              "transition-opacity",
              isPending && "pointer-events-none opacity-50",
            )}
          >
            {data.length ? (
              data.map((sale) => (
                <TableRow
                  key={sale.id}
                  className={cn(sale.voided && "bg-muted/40 text-muted-foreground")}
                >
                  <TableCell className="whitespace-nowrap align-top">
                    <div className="font-medium">
                      Sale {sale.saleNumber} of {formatShopDay(sale.shopDay)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {time(sale.createdAt)}
                    </div>
                    {sale.voided && (
                      <Badge variant="destructive" className="mt-1">
                        Voided{sale.voided.by ? ` by ${sale.voided.by}` : ""}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="align-top">
                    <ul className="space-y-1">
                      {sale.lines.map((line) => (
                        <li key={line.id} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                          <span className={cn(sale.voided && "line-through")}>
                            {lineName(line)} × {line.quantity}
                          </span>
                          {line.freeName !== null && (
                            <Badge
                              variant="outline"
                              className="gap-1 border-amber-500 text-amber-700"
                              title="Not in the catalog: add it through Add Stock."
                            >
                              <Flag className="h-3 w-3" />
                              Free Line
                            </Badge>
                          )}
                          <Price line={line} />
                        </li>
                      ))}
                    </ul>
                    {sale.basketDiscount > 0 && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        Basket Discount −{formatDA(sale.basketDiscount)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right align-top tabular-nums">
                    {sale.total === null ? (
                      <span className="text-muted-foreground">no price</span>
                    ) : (
                      formatDA(sale.total)
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap align-top text-sm tabular-nums">
                    {sale.cash === null ? (
                      "—"
                    ) : (
                      <>
                        <div>Cash {formatDA(sale.cash)}</div>
                        {sale.creditPart > 0 && (
                          <div className="text-amber-700">
                            Credit {formatDA(sale.creditPart)}
                          </div>
                        )}
                      </>
                    )}
                  </TableCell>
                  <TableCell className="align-top text-sm">
                    {sale.customer ? (
                      <>
                        <div>{sale.customer.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {sale.customer.phone}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="align-top text-sm">
                    {sale.seller ?? (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center">
                  <p className="text-sm font-medium">No store sales match.</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {query ? `Nothing matching "${query}"` : "Nothing recorded"}
                    {dateMode === "today"
                      ? " today."
                      : dateMode === "custom"
                        ? " in this date range."
                        : "."}
                  </p>
                  {isFiltered && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => {
                        setSearch("");
                        setParams({
                          q: null,
                          date: null,
                          from: null,
                          to: null,
                          seller: null,
                          free: null,
                          page: null,
                        });
                      }}
                    >
                      Show all store sales
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-end gap-3 py-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setParams({ page: String(page - 1) })}
          disabled={page <= 1 || isPending}
        >
          Previous
        </Button>
        <p className="text-sm">
          Page {page} of {pageCount}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setParams({ page: String(page + 1) })}
          disabled={page >= pageCount || isPending}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

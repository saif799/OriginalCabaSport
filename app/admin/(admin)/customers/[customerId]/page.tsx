import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { DeliveryRecordBadge } from "@/app/admin/(admin)/orders/DeliveryRecordBadge";
import AdminPage from "@/components/admin/AdminPage";
import { EditCustomerButton } from "@/components/customers/CustomerDialogs";
import { VoidRepaymentButton } from "@/components/customers/VoidRepaymentButton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdminPage } from "@/lib/auth/guard";
import {
  getCustomerStatement,
  getDebt,
  type StatementEntry,
} from "@/lib/customers/credit";
import {
  getCustomer,
  getOnlineOrdersForCustomer,
} from "@/lib/customers/customers";
import { formatDA } from "@/lib/format";
import { SHOP_TZ, formatShopDay, shopDayOf } from "@/lib/shopTime";
import { cn } from "@/lib/utils";

const timeOf = (at: Date) =>
  at.toLocaleTimeString("en-GB", {
    timeZone: SHOP_TZ,
    hour: "2-digit",
    minute: "2-digit",
  });

const whenOf = (at: Date) => `${formatShopDay(shopDayOf(at))} ${timeOf(at)}`;

export default async function CustomerPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const session = await requireAdminPage("customers");
  const { customerId } = await params;
  const customer = await getCustomer(customerId);
  if (!customer) notFound();
  const [{ orders, deliveryRecord }, debt, statement] = await Promise.all([
    getOnlineOrdersForCustomer(customerId),
    getDebt(customerId),
    getCustomerStatement(customerId),
  ]);
  // Voiding a Repayment is the Owner's by password alone (issue #44): the
  // button is only drawn for that Session, and the route refuses anyone else.
  const canVoid = session.access === "all";

  return (
    <AdminPage
      title={customer.name}
      description={
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1 hover:underline"
        >
          <ArrowLeft className="size-3" /> Customers
        </Link>
      }
      width="narrow"
      actions={<EditCustomerButton customer={customer} />}
    >
      <div className="mb-4 rounded-md border p-4">
        <p className="text-sm text-muted-foreground">Debt</p>
        <p
          className={cn(
            "text-3xl font-semibold tabular-nums",
            debt === 0 && "text-muted-foreground",
          )}
        >
          {debt > 0 ? formatDA(debt) : "Owes nothing"}
        </p>
      </div>

      <dl className="grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-muted-foreground">Phone</dt>
        <dd className="tabular-nums">{customer.phone}</dd>
        <dt className="text-muted-foreground">Note</dt>
        <dd className="whitespace-pre-wrap">
          {customer.note ?? <span className="text-muted-foreground">None</span>}
        </dd>
      </dl>

      <section className="mt-8">
        <h2 className="text-lg font-semibold tracking-tight">Statement</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every credit sale and Repayment, newest first, with the Debt after
          each. Sales paid wholly in cash are not on it.
        </p>
        {statement.length === 0 ? (
          <div className="mt-3 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            No credit sale or Repayment yet.
          </div>
        ) : (
          <Table className="mt-3">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>What</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Debt after</TableHead>
                {canVoid ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {statement.map((entry) => (
                <StatementRow key={entry.id} entry={entry} canVoid={canVoid} />
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="mt-8">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Online orders</h2>
          {deliveryRecord ? (
            <DeliveryRecordBadge record={deliveryRecord} />
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Orders placed with this phone. Matched each time this page opens; an
          order never names a Customer.
        </p>

        {orders.length === 0 ? (
          <div className="mt-3 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            No online orders with this phone.
          </div>
        ) : (
          <Table className="mt-3">
            <TableHeader>
              <TableRow>
                <TableHead>Tracking</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-mono text-xs">{order.id}</TableCell>
                  <TableCell>{order.createdAt}</TableCell>
                  <TableCell>{order.statusName ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDA(Number(order.amount) || 0)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </AdminPage>
  );
}

function StatementRow({
  entry,
  canVoid,
}: {
  entry: StatementEntry;
  canVoid: boolean;
}) {
  const struck = entry.voided ? "line-through text-muted-foreground" : "";
  return (
    <TableRow className={cn(entry.voided && "bg-muted/40")}>
      <TableCell className={cn("whitespace-nowrap align-top", struck)}>
        {formatShopDay(entry.shopDay)} {timeOf(entry.at)}
      </TableCell>
      <TableCell className="align-top">
        <div className={struck}>
          {entry.kind === "sale" ? (
            <>
              <span className="font-medium">
                Sale {entry.saleNumber} on credit
              </span>
              <span className="block text-xs text-muted-foreground">
                {entry.lines.join(" · ")}
              </span>
            </>
          ) : (
            <>
              <span className="font-medium">Repayment</span>
              <span className="block text-xs text-muted-foreground">
                Taken by {entry.takenBy ?? "someone"}
              </span>
            </>
          )}
        </div>
        {entry.voided ? (
          <span className="mt-1 block text-xs text-red-700">
            Voided by {entry.voided.by ?? "someone"} on {whenOf(entry.voided.at)}
          </span>
        ) : null}
      </TableCell>
      <TableCell className={cn("text-right align-top tabular-nums", struck)}>
        {entry.kind === "sale"
          ? `+${formatDA(entry.creditPart)}`
          : `−${formatDA(entry.amount)}`}
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">
        {formatDA(entry.debtAfter)}
      </TableCell>
      {canVoid ? (
        <TableCell className="text-right align-top">
          {entry.kind === "repayment" && !entry.voided ? (
            <VoidRepaymentButton repaymentId={entry.id} amount={entry.amount} />
          ) : null}
        </TableCell>
      ) : null}
    </TableRow>
  );
}

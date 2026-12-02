import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { DeliveryRecordBadge } from "@/app/admin/(admin)/orders/DeliveryRecordBadge";
import AdminPage from "@/components/admin/AdminPage";
import { EditCustomerButton } from "@/components/customers/CustomerDialogs";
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
  getCustomer,
  getOnlineOrdersForCustomer,
} from "@/lib/customers/customers";
import { formatDA } from "@/lib/format";

export default async function CustomerPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  await requireAdminPage("customers");
  const { customerId } = await params;
  const customer = await getCustomer(customerId);
  if (!customer) notFound();
  const { orders, deliveryRecord } = await getOnlineOrdersForCustomer(customerId);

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
      <dl className="grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-muted-foreground">Phone</dt>
        <dd className="tabular-nums">{customer.phone}</dd>
        <dt className="text-muted-foreground">Note</dt>
        <dd className="whitespace-pre-wrap">
          {customer.note ?? <span className="text-muted-foreground">None</span>}
        </dd>
      </dl>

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

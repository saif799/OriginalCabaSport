import Link from "next/link";

import AdminPage from "@/components/admin/AdminPage";
import { AddCustomerButton } from "@/components/customers/CustomerDialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdminPage } from "@/lib/auth/guard";
import { listCustomers } from "@/lib/customers/customers";
import { formatDA } from "@/lib/format";
import { formatShopDay, shopDayOf } from "@/lib/shopTime";
import { cn } from "@/lib/utils";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  await requireAdminPage("customers");
  const { q } = await searchParams;
  const filter = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const customers = await listCustomers({ filter });

  return (
    <AdminPage
      title="Customers"
      description="The people the shop has on record, largest Debt first."
      width="narrow"
      actions={<AddCustomerButton />}
    >
      {/* A plain GET form: the filter is the URL, so it needs no client state. */}
      <form className="mb-4 flex gap-2" action="/admin/customers">
        <Input
          name="q"
          defaultValue={filter}
          placeholder="Filter by name or phone"
          aria-label="Filter customers"
          autoComplete="off"
        />
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        {filter ? (
          <Button asChild variant="ghost">
            <Link href="/admin/customers">Clear</Link>
          </Button>
        ) : null}
      </form>

      {customers.length === 0 ? (
        <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
          {filter ? "No Customer matches that." : "No Customers yet."}
        </div>
      ) : (
        <div className="grid gap-2">
          <div className="grid grid-cols-[1fr_7rem_7rem] gap-4 px-4 text-xs text-muted-foreground sm:grid-cols-[1fr_8rem_8rem_8rem]">
            <span>Customer</span>
            <span className="hidden sm:block">Phone</span>
            <span className="text-right">Debt</span>
            <span className="text-right">Last repayment</span>
          </div>
          {customers.map((customer) => (
            <Link
              key={customer.id}
              href={`/admin/customers/${customer.id}`}
              className="grid grid-cols-[1fr_7rem_7rem] items-center gap-4 rounded-md border px-4 py-3 text-sm transition hover:bg-accent/50 sm:grid-cols-[1fr_8rem_8rem_8rem]"
            >
              <span className="min-w-0 truncate font-medium">{customer.name}</span>
              <span className="hidden tabular-nums text-muted-foreground sm:block">
                {customer.phone}
              </span>
              <span
                className={cn(
                  "text-right tabular-nums",
                  customer.debt > 0 ? "font-medium" : "text-muted-foreground",
                )}
              >
                {customer.debt > 0 ? formatDA(customer.debt) : "Owes nothing"}
              </span>
              <span className="text-right tabular-nums text-muted-foreground">
                {customer.lastRepaymentAt
                  ? formatShopDay(shopDayOf(customer.lastRepaymentAt))
                  : "—"}
              </span>
            </Link>
          ))}
        </div>
      )}
    </AdminPage>
  );
}

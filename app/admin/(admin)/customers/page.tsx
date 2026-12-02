import Link from "next/link";

import AdminPage from "@/components/admin/AdminPage";
import { AddCustomerButton } from "@/components/customers/CustomerDialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdminPage } from "@/lib/auth/guard";
import { listCustomers } from "@/lib/customers/customers";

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
      description="The people the shop has on record, found by their phone."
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
          {customers.map((customer) => (
            <Link
              key={customer.id}
              href={`/admin/customers/${customer.id}`}
              className="flex items-center justify-between gap-4 rounded-md border px-4 py-3 text-sm transition hover:bg-accent/50"
            >
              <span className="min-w-0 truncate font-medium">{customer.name}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {customer.phone}
              </span>
            </Link>
          ))}
        </div>
      )}
    </AdminPage>
  );
}

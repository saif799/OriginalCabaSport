import { eq } from "drizzle-orm";
import { requireAdminPage } from "@/lib/auth/guard";
import { canOpen } from "@/lib/auth/pages";
import { db } from "@/lib/db";
import { arrivals } from "@/lib/schema";
import { isArrivalId } from "@/lib/arrivals/saveArrival";
import AddShoeForm, { type AppendTo } from "@/components/AddShoeForm";
import AdminPage from "@/components/admin/AdminPage";

/**
 * `?arrival=<id>` adds lines to that arrivage instead of recording a new one
 * (ADR-0018) — for whoever also holds the Arrivages page, as the route checks.
 */
async function arrivageToAppendTo(
  id: string | undefined,
  access: Parameters<typeof canOpen>[0],
): Promise<AppendTo | undefined> {
  if (!isArrivalId(id) || !canOpen(access, ["arrivals"])) return undefined;
  const [arrival] = await db
    .select({ id: arrivals.id, reference: arrivals.reference, createdAt: arrivals.createdAt })
    .from(arrivals)
    .where(eq(arrivals.id, id));
  if (!arrival) return undefined;
  const day = arrival.createdAt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  return { id: arrival.id, name: arrival.reference || `the arrivage of ${day}` };
}

export default async function AddStockPage({
  searchParams,
}: {
  searchParams: Promise<{ arrival?: string | string[] }>;
}) {
  const session = await requireAdminPage("add-stock");
  const { arrival } = await searchParams;
  const asked = typeof arrival === "string" ? arrival : undefined;
  const appendTo = await arrivageToAppendTo(asked, session.access);
  return (
    <AdminPage
      title="Add Stock"
      description={
        appendTo
          ? "Add the lines this arrivage is missing: pick a model and colour, enter the pieces per size."
          : "Receive an arrivage: pick a model and colour, enter the pieces per size."
      }
    >
      {asked && !appendTo && (
        // Never save a new arrivage silently when adding to one was asked for.
        <div role="alert" className="mb-6 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          That arrivage can&apos;t be added to: it no longer exists, or adding
          to an arrivage needs the Arrivages page. What you save here records a
          new arrivage.
        </div>
      )}
      {/* Keyed so leaving append mode starts a fresh form. */}
      <AddShoeForm key={appendTo?.id ?? "new"} appendTo={appendTo} />
    </AdminPage>
  );
}

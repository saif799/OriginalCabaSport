import { requireAdminPage } from "@/lib/auth/guard";
import { canOpen, pagesForApi, pagesForPath } from "@/lib/auth/pages";
import { listArrivals } from "@/lib/arrivals/costs";
import { ArrivalsList } from "./ArrivalsList";
import AdminPage from "@/components/admin/AdminPage";

export default async function ArrivalsPage() {
  const session = await requireAdminPage("arrivals");
  const rows = await listArrivals();

  return (
    <AdminPage
      title="Arrivages"
      description="Received shipments, what each one brought in, and what it cost."
    >
      {/* Shown only to people the Labels page will open for. */}
      <ArrivalsList
        arrivals={rows}
        canPrintLabels={canOpen(session.access, pagesForPath("/admin/till/labels"))}
        canAddLines={canOpen(session.access, pagesForPath("/admin/add-shoes"))}
        canDelete={canOpen(session.access, pagesForApi("/api/arrivals/any", "DELETE"))}
      />
    </AdminPage>
  );
}

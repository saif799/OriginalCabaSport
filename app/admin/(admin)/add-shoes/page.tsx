import { requireAdminPage } from "@/lib/auth/guard";
import AddShoeForm from "@/components/AddShoeForm";
import AdminPage from "@/components/admin/AdminPage";

export default async function AddStockPage() {
  await requireAdminPage("add-stock");
  return (
    <AdminPage
      title="Add Stock"
      description="Receive an arrivage: pick a model and colour, enter the pieces per size."
    >
      <AddShoeForm />
    </AdminPage>
  );
}

import AddShoeForm from "@/components/AddShoeForm";
import AdminPage from "@/components/admin/AdminPage";

export default function AddStockPage() {
  return (
    <AdminPage
      title="Add Stock"
      description="Receive an arrivage: pick a model and colour, enter the pieces per size."
    >
      <AddShoeForm />
    </AdminPage>
  );
}

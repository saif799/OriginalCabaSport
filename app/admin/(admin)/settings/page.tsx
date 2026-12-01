import AdminPage from "@/components/admin/AdminPage";
import { listEmployees, ownerHasPin } from "@/lib/auth/employees";
import { requireAdminPage } from "@/lib/auth/guard";
import DeliverySettings from "./DeliverySettings";
import EmployeesSettings from "./EmployeesSettings";

export default async function SettingsPage() {
  await requireAdminPage("owner");
  const [employees, hasOwnerPin] = await Promise.all([
    listEmployees(),
    ownerHasPin(),
  ]);

  return (
    <AdminPage
      title="Settings"
      description="Who works in the dashboard, and the delivery companies' coverage."
    >
      <div className="space-y-10">
        <EmployeesSettings employees={employees} hasOwnerPin={hasOwnerPin} />
        <DeliverySettings />
      </div>
    </AdminPage>
  );
}

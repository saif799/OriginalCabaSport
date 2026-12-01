import { requireAdminPage } from "@/lib/auth/guard";
import RebalanceClient from "./RebalanceClient";

export default async function RebalancePage() {
  await requireAdminPage("rebalance");
  return <RebalanceClient />;
}

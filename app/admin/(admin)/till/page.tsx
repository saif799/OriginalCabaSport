import { TillScreen } from "@/components/admin/till/TillScreen";
import { requireAdminPage } from "@/lib/auth/guard";
import { shopDayOf } from "@/lib/shopTime";

export const dynamic = "force-dynamic";

/**
 * The Till (ADR-0014, ADR-0015): where the shop rings up Till Sales. A server
 * page so it can guard itself — a layout is not re-rendered on client
 * navigation — around the client screen that does the work.
 *
 * It deliberately skips the AdminPage shell every other admin page uses: the
 * Till is a full-width working screen with its own toolbar, not a titled page
 * of content, and the shell's width cap and header would cost it the Basket.
 */
export default async function TillPage() {
  const session = await requireAdminPage("till");
  return <TillScreen sellerName={session.name} today={shopDayOf()} />;
}

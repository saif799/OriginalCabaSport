import Link from "next/link";

import AdminPage from "@/components/admin/AdminPage";
import { Button } from "@/components/ui/button";
import { requireAdminPage } from "@/lib/auth/guard";
import { NOT_ALLOWED_PATH, landingPath } from "@/lib/auth/pages";

/**
 * Where a signed-in person lands when a page is not theirs (ADR-0015), and
 * where someone with no pages at all stays.
 */
export default async function NotAllowedPage() {
  const session = await requireAdminPage();
  const home = landingPath(session.access, null);

  return (
    <AdminPage title="Not allowed" width="narrow">
      <div className="space-y-4 text-sm text-muted-foreground">
        {home === NOT_ALLOWED_PATH ? (
          <p>
            {session.actor.kind === "owner"
              ? "Your PIN opens only the Till, which is not built yet. Log out and sign in with the password."
              : "No pages are ticked for you yet. Ask the Owner."}
          </p>
        ) : (
          <>
            <p>You do not have access to that page.</p>
            <Button asChild variant="outline">
              <Link href={home}>Back to your pages</Link>
            </Button>
          </>
        )}
      </div>
    </AdminPage>
  );
}

import { asc } from "drizzle-orm";

import AdminPage from "@/components/admin/AdminPage";
import { LabelsScreen, type BatchEntry } from "@/components/admin/labels/LabelsScreen";
import { requireAdminPage } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { arrivalBatch } from "@/lib/labels/batch";
import { startingCopies } from "@/lib/labels/copies";
import { shoeModels } from "@/lib/schema";
import { findColoursByIds } from "@/lib/till/lookup";

export const dynamic = "force-dynamic";

/**
 * The Labels page (issue #48): build a batch of colours and print their Labels
 * through the browser's print dialog. It is part of the Till — under its path,
 * so the Till tick opens it — and records nothing.
 *
 * `?arrival=<id>` starts the batch with that arrivage's colours, each at the
 * pieces it received (the Arrivages page's "Print labels").
 */
export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<{ arrival?: string | string[] }>;
}) {
  await requireAdminPage("till");
  const { arrival } = await searchParams;

  const models = await db
    .select({
      id: shoeModels.id,
      modelName: shoeModels.modelName,
      kind: shoeModels.kind,
      archived: shoeModels.archived,
    })
    .from(shoeModels)
    .orderBy(asc(shoeModels.modelName));

  let initial: BatchEntry[] = [];
  let notice: string | null = null;
  if (typeof arrival === "string") {
    const received = await arrivalBatch(arrival);
    if (received === null) {
      notice = "That arrivage was not found. Add colours below.";
    } else {
      const colours = await findColoursByIds(received.map((line) => line.shoeId));
      const byId = new Map(colours.map((colour) => [colour.id, colour]));
      initial = received.flatMap((line) => {
        const colour = byId.get(line.shoeId);
        if (!colour) return [];
        // One Label per piece received, within the same bounds as any count.
        return [{ colour, copies: startingCopies([line.received]) }];
      });
      notice =
        initial.length === 0
          ? "That arrivage has no items."
          : `From the arrivage: ${initial.length} colour${initial.length === 1 ? "" : "s"}, each at the pieces received. Change any count before printing.`;
    }
  }

  return (
    <AdminPage
      title="Labels"
      description="Print Labels for a batch of colours: scan, type or pick them, set how many, print."
    >
      <LabelsScreen models={models} initial={initial} notice={notice} />
    </AdminPage>
  );
}

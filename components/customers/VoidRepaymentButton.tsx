"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban } from "lucide-react";

import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { formatDA } from "@/lib/format";

/**
 * The Owner's void of one Repayment, behind a confirm. The page renders it
 * only for the Owner's password Session; the route and the module refuse
 * everyone else whatever the page shows.
 */
export function VoidRepaymentButton({
  repaymentId,
  amount,
}: {
  repaymentId: string;
  amount: number;
}) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);

  const confirmVoid = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/repayments/${repaymentId}/void`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        debt?: number;
      };
      if (res.ok) {
        toast.success(
          `Repayment voided · Debt now ${formatDA(data.debt ?? 0)}`,
        );
        router.refresh();
      } else {
        toast.error(data.error ?? "Could not void the Repayment.");
      }
    } catch {
      toast.error("Could not void the Repayment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="text-red-700"
        disabled={busy}
        onClick={() => setAsk(true)}
      >
        <Ban className="size-4" />
        Void
      </Button>
      <ConfirmDialog
        open={ask}
        onOpenChange={setAsk}
        title={`Void this Repayment of ${formatDA(amount)}?`}
        description="It stays on record, marked as voided with your name, and the Debt goes back up by its amount."
        confirmLabel="Void it"
        destructive
        onConfirm={() => void confirmVoid()}
      />
    </>
  );
}

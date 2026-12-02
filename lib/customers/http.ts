import { revalidatePath } from "next/cache";

import { RepaymentRefused } from "./credit";
import { CustomerRefused, PhoneTaken } from "./customers";

/**
 * What the Customer routes answer when the module refuses: 409 with the
 * Customer who holds the phone (so the screen can offer them), 400 with the
 * module's own message for anything else (and the current Debt, for a refused
 * Repayment). Null for an error that is not a
 * refusal, which the route lets through as a 500.
 */
export function refusalResponse(error: unknown): Response | null {
  if (error instanceof PhoneTaken) {
    return Response.json(
      { error: error.message, existing: error.existing },
      { status: 409 },
    );
  }
  if (error instanceof RepaymentRefused) {
    return Response.json(
      { error: error.message, debt: error.debt },
      { status: 400 },
    );
  }
  if (error instanceof CustomerRefused) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  return null;
}

/** A body field that must be text when present; anything else is a 400. */
export function textField(
  body: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new CustomerRefused(`${key} must be text.`);
  }
  return value;
}

/** Never a bare "/": that would refresh the storefront (see CLAUDE.md). */
export function revalidateCustomerPaths(id?: string) {
  revalidatePath("/admin/customers");
  if (id) revalidatePath(`/admin/customers/${id}`);
}

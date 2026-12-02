import { requireAdmin } from "@/lib/auth/guard";
import { getDebt } from "@/lib/customers/credit";
import { getCustomer, updateCustomer } from "@/lib/customers/customers";
import {
  refusalResponse,
  revalidateCustomerPaths,
  textField,
} from "@/lib/customers/http";

/** One Customer and their Debt now: what the Till shows once they are picked. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const customer = await getCustomer(id);
    if (!customer) {
      return Response.json({ error: "No such Customer." }, { status: 404 });
    }
    return Response.json({ ...customer, debt: await getDebt(id) });
  } catch (error) {
    console.error("Failed to read customer:", error);
    return Response.json({ error: "Failed to read customer" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ error: "Invalid request" }, { status: 400 });
    }
    await updateCustomer(id, {
      name: textField(body, "name"),
      phone: textField(body, "phone"),
      note: textField(body, "note"),
    });
    revalidateCustomerPaths(id);
    return Response.json(await getCustomer(id));
  } catch (error) {
    const refusal = refusalResponse(error);
    if (refusal) return refusal;
    console.error("Failed to update customer:", error);
    return Response.json({ error: "Failed to update customer" }, { status: 500 });
  }
}

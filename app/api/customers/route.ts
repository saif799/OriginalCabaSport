import { requireAdmin } from "@/lib/auth/guard";
import {
  addCustomer,
  findCustomersByPhone,
  getCustomer,
} from "@/lib/customers/customers";
import {
  refusalResponse,
  revalidateCustomerPaths,
  textField,
} from "@/lib/customers/http";

/** The picker's search: `?phone=` is whatever was typed so far. */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const phone = new URL(request.url).searchParams.get("phone") ?? "";
    return Response.json(await findCustomersByPhone(phone));
  } catch (error) {
    console.error("Failed to search customers:", error);
    return Response.json({ error: "Failed to search customers" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ error: "Invalid request" }, { status: 400 });
    }
    const { id } = await addCustomer({
      name: textField(body, "name") ?? "",
      phone: textField(body, "phone") ?? "",
      note: textField(body, "note"),
    });
    revalidateCustomerPaths();
    return Response.json(await getCustomer(id), { status: 201 });
  } catch (error) {
    const refusal = refusalResponse(error);
    if (refusal) return refusal;
    console.error("Failed to add customer:", error);
    return Response.json({ error: "Failed to add customer" }, { status: 500 });
  }
}

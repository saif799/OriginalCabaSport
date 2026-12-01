import { revalidatePath } from "next/cache";
import { AccessRefused, addEmployee } from "@/lib/auth/employees";
import { requireAdmin } from "@/lib/auth/guard";

/** POST /api/admin/employees — the Owner adds an Employee: a name and a PIN. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { name, pin } = (await request.json()) ?? {};
    if (typeof name !== "string" || typeof pin !== "string") {
      return Response.json(
        { error: "A name and a PIN are required." },
        { status: 400 },
      );
    }
    const { id } = await addEmployee({ name, pin });
    revalidatePath("/admin/settings");
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof AccessRefused) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to add an Employee:", error);
    return Response.json(
      { error: "Failed to add the Employee." },
      { status: 500 },
    );
  }
}

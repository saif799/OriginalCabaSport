import { revalidatePath } from "next/cache";
import { AccessRefused, setOwnerPin } from "@/lib/auth/employees";
import { requireAdmin } from "@/lib/auth/guard";

/** PUT /api/admin/owner-pin — the Owner sets their own PIN (ADR-0015). */
export async function PUT(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { pin } = (await request.json()) ?? {};
    await setOwnerPin(typeof pin === "string" ? pin : "");
    revalidatePath("/admin/settings");
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof AccessRefused) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to set the Owner's PIN:", error);
    return Response.json({ error: "Failed to save the PIN." }, { status: 500 });
  }
}

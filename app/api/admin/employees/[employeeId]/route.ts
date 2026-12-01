import { revalidatePath } from "next/cache";
import {
  AccessRefused,
  updateEmployee,
  type EmployeeChange,
} from "@/lib/auth/employees";
import { requireAdmin } from "@/lib/auth/guard";

type Params = { params: Promise<{ employeeId: string }> };

/** The change the body asks for, or null when a field has the wrong shape. */
function readChange(body: unknown): EmployeeChange | null {
  const { name, pin, active, pages } = (body ?? {}) as Record<string, unknown>;
  if (name !== undefined && typeof name !== "string") return null;
  if (pin !== undefined && typeof pin !== "string") return null;
  if (active !== undefined && typeof active !== "boolean") return null;
  if (
    pages !== undefined &&
    !(Array.isArray(pages) && pages.every((p) => typeof p === "string"))
  ) {
    return null;
  }
  return { name, pin, active, pages: pages as string[] | undefined };
}

/**
 * PATCH /api/admin/employees/:id — rename, change a PIN, tick pages, disable
 * or enable. There is no DELETE: an Employee is never deleted (ADR-0015).
 */
export async function PATCH(request: Request, { params }: Params) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const change = readChange(await request.json());
    if (!change) {
      return Response.json({ error: "Invalid change." }, { status: 400 });
    }
    await updateEmployee((await params).employeeId, change);
    revalidatePath("/admin/settings");
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof AccessRefused) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to change an Employee:", error);
    return Response.json(
      { error: "Failed to change the Employee." },
      { status: 500 },
    );
  }
}

import { requireAdmin } from "@/lib/auth/guard";
import { batchPdf, type BatchLine } from "@/lib/labels/batch";

/** The body's lines, or null when it is not the right shape. Counts are judged by `batchPdf`. */
function parseLines(body: unknown): BatchLine[] | null {
  if (typeof body !== "object" || body === null) return null;
  const lines = (body as { lines?: unknown }).lines;
  if (!Array.isArray(lines)) return null;
  const parsed: BatchLine[] = [];
  for (const line of lines) {
    if (typeof line !== "object" || line === null) return null;
    const { shoeId, copies } = line as Record<string, unknown>;
    if (typeof shoeId !== "string" || typeof copies !== "number") return null;
    parsed.push({ shoeId, copies });
  }
  return parsed;
}

/**
 * Print a batch of Labels (issue #48): `{ lines: [{ shoeId, copies }] }` comes
 * back as one PDF, a 40 × 35 mm page per Label, for the browser's print dialog.
 * It records nothing. A count out of bounds is 400; a colour that does not
 * exist or has no Product Code yet is 409, with the refusal naming them.
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const lines = parseLines(await request.json().catch(() => null));
  if (!lines) {
    return Response.json(
      { refusal: { kind: "invalid", message: "Invalid batch" } },
      { status: 400 },
    );
  }

  try {
    const result = await batchPdf(lines);
    if (!result.ok) {
      const status = result.refusal.kind === "invalid" ? 400 : 409;
      return Response.json({ refusal: result.refusal }, { status });
    }
    return new Response(Buffer.from(result.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="labels.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Failed to print Labels:", error);
    return Response.json({ error: "Failed to make the Labels" }, { status: 500 });
  }
}

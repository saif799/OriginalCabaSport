import { beforeEach, describe, expect, it, vi } from "vitest";
import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { placeOrder } from "@/lib/orders/placeOrder";

/**
 * POST /api/order is public for the storefront checkout alone. The dashboard's
 * order forms post to the same path, and theirs is a Stock Movement someone has
 * to be allowed to make, today (ADR-0015).
 */

vi.mock("@/lib/auth/guard", () => ({
  requireAdmin: vi.fn(),
  currentActor: vi.fn(),
}));
vi.mock("@/lib/orders/placeOrder", () => ({ placeOrder: vi.fn() }));
vi.mock("@/lib/stock/revalidate", () => ({ revalidateStockPaths: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { POST } from "@/app/api/order/route";

const post = (draft: object) =>
  POST(
    new Request("http://localhost/api/order", {
      method: "POST",
      body: JSON.stringify(draft),
    }),
  );

const refused = () => Response.json({ error: "Unauthorized" }, { status: 401 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(null);
  vi.mocked(currentActor).mockResolvedValue({ kind: "owner" });
  vi.mocked(placeOrder).mockResolvedValue({ ok: true, orderId: "DHD-1" });
});

describe("POST /api/order", () => {
  it("takes a checkout from anyone, and names nobody", async () => {
    vi.mocked(requireAdmin).mockResolvedValue(refused());

    const res = await post({ source: "storefront" });

    expect(res.status).toBe(200);
    expect(requireAdmin).not.toHaveBeenCalled();
    expect(placeOrder).toHaveBeenCalledWith(
      { source: "storefront" },
      { actor: null },
    );
  });

  it("places a dashboard order for someone allowed to, naming them", async () => {
    const res = await post({ source: "i" });

    expect(res.status).toBe(200);
    expect(placeOrder).toHaveBeenCalledWith(
      { source: "i" },
      { actor: { kind: "owner" } },
    );
  });

  it.each([
    ["a dashboard form's", { source: "i" }],
    ["one with no source", {}],
    ["a Borrower's sale dressed as a checkout", { source: "storefront", borrowerId: "b" }],
  ])("refuses %s order without the page", async (_what, draft) => {
    vi.mocked(requireAdmin).mockResolvedValue(refused());

    const res = await post(draft);

    expect(res.status).toBe(401);
    expect(placeOrder).not.toHaveBeenCalled();
  });
});

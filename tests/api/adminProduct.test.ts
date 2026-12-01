import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../testDb";
import { requireAdmin } from "@/lib/auth/guard";
import { shoeModels, shoes } from "@/lib/schema";

let testDb: TestDb;

vi.mock("@/lib/auth/guard", () => ({
  requireAdmin: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: new Proxy({} as never, {
    get: (_t, prop) => (testDb as never)[prop],
  }),
}));

import { GET } from "@/app/api/admin/products/[shoeId]/route";

beforeEach(async () => {
  testDb = await createTestDb();
  vi.mocked(requireAdmin).mockResolvedValue(null);
});

describe("GET /api/admin/products/[shoeId]", () => {
  it("leaves the Product Code out: it is for the Label and the Till only", async () => {
    const [model] = await testDb
      .insert(shoeModels)
      .values({ modelName: "Air Force 1" })
      .returning();
    await testDb
      .insert(shoes)
      .values({ id: "abc", modelId: model.id, color: "White", productCode: 482913 });

    const res = await GET(new Request("http://localhost/api/admin/products/abc"), {
      params: Promise.resolve({ shoeId: "abc" }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ id: "abc", color: "White" });
    expect(body).not.toHaveProperty("productCode");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../testDb";
import { requireAdmin } from "@/lib/auth/guard";
import { shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { DEFAULT_SCALE, type Kind } from "@/lib/catalog/kinds";

let testDb: TestDb;

vi.mock("@/lib/auth/guard", () => ({
  requireAdmin: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: new Proxy({} as never, {
    get: (_t, prop) => (testDb as never)[prop],
  }),
}));

import { GET } from "@/app/api/rebalance/route";

beforeEach(async () => {
  testDb = await createTestDb();
  vi.mocked(requireAdmin).mockResolvedValue(null);
});

async function seed(modelName: string, kind: Kind, size: string, quantity: number) {
  const [model] = await testDb
    .insert(shoeModels)
    .values({ modelName, kind, sizeScale: DEFAULT_SCALE[kind] })
    .returning();
  const [shoe] = await testDb
    .insert(shoes)
    .values({ id: crypto.randomUUID().slice(0, 11), modelId: model.id, color: "Black" })
    .returning();
  await testDb.insert(shoeInventory).values({ shoeId: shoe.id, size, quantity });
}

describe("GET /api/rebalance", () => {
  it("suggests giving a Borrower Shoes only — clothes and accessories never sit at one", async () => {
    await seed("Air Force 1", "shoes", "42", 3);
    await seed("Tech Fleece Hoodie", "clothes", "M", 5);
    await seed("Jordan Cap", "accessories", "One Size", 4);

    const res = await GET(new Request("http://localhost/api/rebalance"));
    expect(res.status).toBe(200);
    const { give } = await res.json();
    expect(give.map((g: { modelName: string }) => g.modelName)).toEqual(["Air Force 1"]);
  });
});

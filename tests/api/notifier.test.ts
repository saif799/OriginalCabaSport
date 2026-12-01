import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../testDb";
import { requireAdmin } from "@/lib/auth/guard";
import { ImageNotifierTable, shoeInventory, shoeModels, shoes } from "@/lib/schema";

let testDb: TestDb;

vi.mock("@/lib/auth/guard", () => ({ requireAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: new Proxy({} as never, {
    get: (_t, prop) => (testDb as never)[prop],
  }),
}));

import { GET } from "@/app/api/notifier/route";

beforeEach(async () => {
  testDb = await createTestDb();
  vi.mocked(requireAdmin).mockResolvedValue(null);
});

describe("GET /api/notifier", () => {
  it("lists only Shoes — a task left on a Model whose Kind moved away from Shoes drops out", async () => {
    for (const [modelName, kind] of [
      ["Air Force 1", "shoes"],
      ["Tech Fleece Hoodie", "clothes"],
    ] as const) {
      const [model] = await testDb.insert(shoeModels).values({ modelName, kind }).returning();
      const [shoe] = await testDb
        .insert(shoes)
        .values({ id: crypto.randomUUID().slice(0, 11), modelId: model.id, color: "Black" })
        .returning();
      const [inv] = await testDb
        .insert(shoeInventory)
        .values({ shoeId: shoe.id, size: "42", quantity: 0 })
        .returning();
      await testDb.insert(ImageNotifierTable).values({ shoeInventoryId: inv.id, direction: "remove" });
    }

    const res = await GET(new Request("http://localhost/api/notifier"));
    const tasks = await res.json();
    expect(tasks.map((t: { modelName: string }) => t.modelName)).toEqual(["Air Force 1"]);
  });
});

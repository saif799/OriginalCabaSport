import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";
import { addEmployee, updateEmployee } from "@/lib/auth/employees";
import {
  currentActor,
  requireAdmin,
  requireAdminPage,
} from "@/lib/auth/guard";
import {
  SESSION_COOKIE,
  createSessionToken,
  type SessionClaim,
} from "@/lib/auth/session";

/**
 * The second layer, and the one that reads the person's *current* state
 * (ADR-0015): what a signed cookie may open is decided here, on every request.
 */

let testDb: TestDb;
let cookie: string | undefined;

vi.mock("@/lib/db", () => ({
  db: new Proxy({} as any, {
    get: (_t, prop) => (testDb as any)[prop],
  }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE && cookie ? { value: cookie } : undefined,
  }),
}));

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

const exec = () => testDb as unknown as Executor;

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret";
});

beforeEach(async () => {
  testDb = await createTestDb();
  cookie = undefined;
});

async function signIn(claim: SessionClaim) {
  cookie = await createSessionToken(claim);
}

async function signInEmployee(pages: string[]) {
  const { id } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
  await updateEmployee(id, { pages }, exec());
  await signIn({ kind: "employee", employeeId: id });
  return id;
}

async function status(path: string, method = "GET") {
  const denied = await requireAdmin(
    new Request(`http://localhost${path}`, { method }),
  );
  return denied?.status ?? 200;
}

async function pageGoesTo(page?: Parameters<typeof requireAdminPage>[0]) {
  try {
    await requireAdminPage(page);
    return null;
  } catch (error) {
    if (error instanceof Redirected) return error.to;
    throw error;
  }
}

describe("signed out", () => {
  it("401s a request and sends a page to sign in", async () => {
    expect(await status("/api/rebalance")).toBe(401);
    expect(await pageGoesTo("orders")).toBe("/admin/login");
    expect(await currentActor()).toBeNull();
  });
});

describe("the Owner by password", () => {
  it("opens everything", async () => {
    await signIn({ kind: "owner" });
    expect(await status("/api/settings/sync/dhd", "POST")).toBe(200);
    expect(await status("/api/something-new")).toBe(200);
    expect(await pageGoesTo("owner")).toBeNull();
    expect(await currentActor()).toEqual({ kind: "owner" });
  });
});

describe("the Owner by PIN", () => {
  it("opens no page that exists today", async () => {
    await signIn({ kind: "owner-pin" });
    expect(await status("/api/rebalance")).toBe(403);
    expect(await pageGoesTo("orders")).toBe("/admin/not-allowed");
    expect(await pageGoesTo("owner")).toBe("/admin/not-allowed");
    expect(await pageGoesTo()).toBeNull();
  });
});

describe("an Employee", () => {
  it("is allowed a ticked page and its requests", async () => {
    const id = await signInEmployee(["orders"]);
    expect(await pageGoesTo("orders")).toBeNull();
    expect(await status("/api/order", "DELETE")).toBe(200);
    expect(await currentActor()).toEqual({ kind: "employee", employeeId: id });
  });

  it("is refused an unticked page and its requests", async () => {
    await signInEmployee(["orders"]);
    expect(await pageGoesTo("gallery")).toBe("/admin/not-allowed");
    expect(await status("/api/rebalance")).toBe(403);
    // Same path, another page's method.
    expect(await status("/api/order", "POST")).toBe(403);
    expect(await status("/api/order", "DELETE")).toBe(200);
  });

  it("prints Labels with the Till", async () => {
    await signInEmployee(["till"]);
    expect(await status("/api/till/labels", "POST")).toBe(200);
    expect(await pageGoesTo("till")).toBeNull();
  });

  it("is refused printing Labels without the Till", async () => {
    await signInEmployee(["arrivals", "products"]);
    expect(await status("/api/till/labels", "POST")).toBe(403);
  });

  it("is refused Settings, Analytics and anything unmapped", async () => {
    await signInEmployee(["orders", "home", "products"]);
    expect(await pageGoesTo("owner")).toBe("/admin/not-allowed");
    expect(await status("/api/settings/tarifs/dhd")).toBe(403);
    expect(await status("/api/admin/employees", "POST")).toBe(403);
    expect(await status("/api/something-new")).toBe(403);
  });

  it("loses a page on the next request after it is unticked", async () => {
    const id = await signInEmployee(["orders"]);
    expect(await status("/api/status")).toBe(200);
    await updateEmployee(id, { pages: [] }, exec());
    expect(await status("/api/status")).toBe(403);
  });

  it("is signed out on the next request after being disabled", async () => {
    const id = await signInEmployee(["orders"]);
    await updateEmployee(id, { active: false }, exec());
    expect(await status("/api/status")).toBe(401);
    expect(await pageGoesTo("orders")).toBe("/admin/login");
    expect(await currentActor()).toBeNull();
  });
});

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";
import { accessPins } from "@/lib/schema";
import {
  AccessRefused,
  addEmployee,
  claimForPin,
  listEmployees,
  ownerHasPin,
  resolveSession,
  setOwnerPin,
  updateEmployee,
} from "@/lib/auth/employees";

let db: TestDb;
const exec = () => db as unknown as Executor;

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret";
});

beforeEach(async () => {
  db = await createTestDb();
});

const add = (name: string, pin: string) => addEmployee({ name, pin }, exec());

describe("addEmployee", () => {
  it("adds an active Employee with the Till ticked and nothing else", async () => {
    const { id } = await add("  Amine  ", "111111");
    expect(await listEmployees(exec())).toEqual([
      { id, name: "Amine", active: true, pages: ["till"] },
    ]);
  });

  it("stores no PIN in the clear", async () => {
    await add("Amine", "111111");
    const [row] = await db.select().from(accessPins);
    expect(row.pinHash).not.toContain("111111");
  });

  it("refuses a missing name and a PIN that is not six digits", async () => {
    await expect(add("   ", "111111")).rejects.toThrow(AccessRefused);
    await expect(add("Amine", "11111")).rejects.toThrow(AccessRefused);
    expect(await listEmployees(exec())).toEqual([]);
  });

  it("refuses a PIN another Employee holds, and adds nobody", async () => {
    await add("Amine", "111111");
    await expect(add("Sara", "111111")).rejects.toThrow(/taken/i);
    expect(await listEmployees(exec())).toHaveLength(1);
  });

  it("refuses the Owner's PIN", async () => {
    await setOwnerPin("999999", exec());
    await expect(add("Amine", "999999")).rejects.toThrow(/taken/i);
  });

  it("refuses a disabled Employee's PIN too", async () => {
    const { id } = await add("Amine", "111111");
    await updateEmployee(id, { active: false }, exec());
    await expect(add("Sara", "111111")).rejects.toThrow(/taken/i);
  });
});

describe("setOwnerPin", () => {
  it("sets, then changes, the Owner's PIN", async () => {
    expect(await ownerHasPin(exec())).toBe(false);
    await setOwnerPin("999999", exec());
    await setOwnerPin("888888", exec());
    expect(await ownerHasPin(exec())).toBe(true);
    expect(await claimForPin("999999", exec())).toBeNull();
    expect(await claimForPin("888888", exec())).toEqual({ kind: "owner-pin" });
  });

  it("accepts the PIN the Owner already has", async () => {
    await setOwnerPin("999999", exec());
    await setOwnerPin("999999", exec());
    expect(await claimForPin("999999", exec())).toEqual({ kind: "owner-pin" });
  });

  it("refuses an Employee's PIN", async () => {
    await add("Amine", "111111");
    await expect(setOwnerPin("111111", exec())).rejects.toThrow(/taken/i);
  });
});

describe("updateEmployee", () => {
  it("renames, re-pins and re-ticks", async () => {
    const { id } = await add("Amine", "111111");
    await updateEmployee(
      id,
      { name: "Amine B.", pin: "222222", pages: ["gallery", "orders"] },
      exec(),
    );
    expect(await listEmployees(exec())).toEqual([
      // Sidebar order, whatever order they were sent in.
      { id, name: "Amine B.", active: true, pages: ["orders", "gallery"] },
    ]);
    expect(await claimForPin("111111", exec())).toBeNull();
    expect(await claimForPin("222222", exec())).toEqual({
      kind: "employee",
      employeeId: id,
    });
  });

  it("refuses Settings and Analytics", async () => {
    const { id } = await add("Amine", "111111");
    for (const page of ["settings", "analytics"]) {
      await expect(
        updateEmployee(id, { pages: ["orders", page] }, exec()),
      ).rejects.toThrow(AccessRefused);
    }
    expect((await listEmployees(exec()))[0].pages).toEqual(["till"]);
  });

  it("changes nothing when one part is refused", async () => {
    await add("Sara", "222222");
    const { id } = await add("Amine", "111111");
    await expect(
      updateEmployee(id, { name: "Renamed", pin: "222222" }, exec()),
    ).rejects.toThrow(/taken/i);
    expect((await listEmployees(exec())).map((e) => e.name)).toEqual([
      "Amine",
      "Sara",
    ]);
  });

  it("refuses an Employee who does not exist", async () => {
    await expect(
      updateEmployee(crypto.randomUUID(), { name: "Ghost" }, exec()),
    ).rejects.toThrow(AccessRefused);
  });
});

describe("signing in", () => {
  it("knows nobody by an unused PIN", async () => {
    expect(await claimForPin("123123", exec())).toBeNull();
    expect(await claimForPin("not a pin", exec())).toBeNull();
  });

  it("refuses a disabled Employee, until they are enabled again", async () => {
    const { id } = await add("Amine", "111111");
    await updateEmployee(id, { active: false }, exec());
    expect(await claimForPin("111111", exec())).toBeNull();

    await updateEmployee(id, { active: true }, exec());
    expect(await claimForPin("111111", exec())).not.toBeNull();
  });
});

describe("resolveSession — who a signed-in claim is right now", () => {
  it("gives the Owner's password everything", async () => {
    expect(await resolveSession({ kind: "owner" }, exec())).toEqual({
      name: "Owner",
      actor: { kind: "owner" },
      access: "all",
    });
  });

  it("gives the Owner's PIN the Till only, still as the Owner", async () => {
    expect(await resolveSession({ kind: "owner-pin" }, exec())).toEqual({
      name: "Owner",
      actor: { kind: "owner" },
      access: ["till"],
    });
  });

  it("reads an Employee's ticks as they stand", async () => {
    const { id } = await add("Amine", "111111");
    const claim = { kind: "employee", employeeId: id } as const;

    await updateEmployee(id, { pages: ["orders"] }, exec());
    expect(await resolveSession(claim, exec())).toEqual({
      name: "Amine",
      actor: { kind: "employee", employeeId: id },
      access: ["orders"],
    });

    await updateEmployee(id, { pages: [] }, exec());
    expect((await resolveSession(claim, exec()))?.access).toEqual([]);
  });

  it("ends the Session of a disabled or unknown Employee", async () => {
    const { id } = await add("Amine", "111111");
    await updateEmployee(id, { active: false }, exec());
    expect(
      await resolveSession({ kind: "employee", employeeId: id }, exec()),
    ).toBeNull();
    expect(
      await resolveSession(
        { kind: "employee", employeeId: crypto.randomUUID() },
        exec(),
      ),
    ).toBeNull();
  });
});

/**
 * Employees, PINs and who a Session is right now (ADR-0015). The only code
 * that writes `employees`, or touches `access_pins` at all; the Movement
 * Ledger's reader joins `employees` for names.
 *
 * An Employee is disabled, never deleted: past records keep their name.
 */

import { asc, eq } from "drizzle-orm";

import { db, txClient, type Executor } from "@/lib/db";
import { accessPins, employees } from "@/lib/schema";
import { OWNER_NAME, type Actor } from "./actor";
import {
  NEW_EMPLOYEE_ACCESS,
  OWNER_PIN_ACCESS,
  employeeAccess,
  type Access,
  type GrantablePage,
} from "./pages";
import { hashPin, isPin, type SessionClaim } from "./session";

/** A change the Owner asked for that the rules refuse; the message says why. */
export class AccessRefused extends Error {}

/** `access_pins.holder` for the Owner; every other holder is an Employee's id. */
const OWNER_HOLDER = "owner";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type EmployeeRow = {
  id: string;
  name: string;
  active: boolean;
  pages: GrantablePage[];
};

export type EmployeeChange = {
  name?: string;
  pin?: string;
  active?: boolean;
  /** Page keys as they came from the form; anything not grantable is refused. */
  pages?: string[];
};

/** A signed-in person, as the database has them at this moment. */
export type Session = { name: string; actor: Actor; access: Access };

function inTransaction<T>(
  exec: Executor | undefined,
  write: (tx: typeof db) => Promise<T>,
): Promise<T> {
  return exec
    ? write(exec as typeof db)
    : txClient().transaction((tx) => write(tx as unknown as typeof db));
}

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new AccessRefused("A name is required.");
  if (trimmed.length > 80) {
    throw new AccessRefused("A name must be 80 characters or fewer.");
  }
  return trimmed;
}

/**
 * The hash to store for `holder`, refusing a PIN that is not six digits or
 * that anyone else holds — the PIN alone says who is signing in.
 */
async function hashUnusedPin(
  exec: typeof db,
  pin: string,
  holder: string | null,
): Promise<string> {
  if (!isPin(pin)) throw new AccessRefused("A PIN is exactly 6 digits.");
  const pinHash = await hashPin(pin);
  const [taken] = await exec
    .select({ holder: accessPins.holder })
    .from(accessPins)
    .where(eq(accessPins.pinHash, pinHash))
    .limit(1);
  if (taken && taken.holder !== holder) {
    throw new AccessRefused("That PIN is already taken. Choose another.");
  }
  return pinHash;
}

async function savePin(exec: typeof db, holder: string, pinHash: string) {
  await exec
    .insert(accessPins)
    .values({ holder, pinHash })
    .onConflictDoUpdate({ target: accessPins.holder, set: { pinHash } });
}

export async function listEmployees(exec: Executor = db): Promise<EmployeeRow[]> {
  const rows = await (exec as typeof db)
    .select({
      id: employees.id,
      name: employees.name,
      active: employees.active,
      pages: employees.pages,
    })
    .from(employees)
    .orderBy(asc(employees.name), asc(employees.createdAt));
  return rows.map((row) => ({ ...row, pages: employeeAccess(row.pages) }));
}

/**
 * Adds an Employee with the Till ticked and nothing else: adding a seller is
 * one step, and the Owner ticks any more pages in Settings.
 */
export async function addEmployee(
  input: { name: string; pin: string },
  exec?: Executor,
): Promise<{ id: string }> {
  const name = cleanName(input.name);
  return inTransaction(exec, async (tx) => {
    // Checked before the first write, so a refusal leaves nothing behind.
    const pinHash = await hashUnusedPin(tx, input.pin, null);
    const [row] = await tx
      .insert(employees)
      .values({ name, pages: [...NEW_EMPLOYEE_ACCESS] })
      .returning({ id: employees.id });
    await savePin(tx, row.id, pinHash);
    return row;
  });
}

export async function updateEmployee(
  id: string,
  change: EmployeeChange,
  exec?: Executor,
): Promise<void> {
  const set: Partial<typeof employees.$inferInsert> = {};
  if (change.name !== undefined) set.name = cleanName(change.name);
  if (change.active !== undefined) set.active = change.active;
  if (change.pages !== undefined) {
    const pages = employeeAccess(change.pages);
    const refused = change.pages.filter(
      (page) => !(pages as string[]).includes(page),
    );
    if (refused.length > 0) {
      throw new AccessRefused(
        `Not a page an Employee can be given: ${refused.join(", ")}`,
      );
    }
    set.pages = pages;
  }

  await inTransaction(exec, async (tx) => {
    // The id comes off a URL, and Postgres raises on a malformed uuid.
    const [employee] = UUID.test(id)
      ? await tx
          .select({ id: employees.id })
          .from(employees)
          .where(eq(employees.id, id))
          .limit(1)
      : [];
    if (!employee) throw new AccessRefused("No such Employee.");

    const pinHash =
      change.pin === undefined ? null : await hashUnusedPin(tx, change.pin, id);

    if (Object.keys(set).length > 0) {
      await tx.update(employees).set(set).where(eq(employees.id, id));
    }
    if (pinHash) await savePin(tx, id, pinHash);
  });
}

export async function setOwnerPin(pin: string, exec?: Executor): Promise<void> {
  await inTransaction(exec, async (tx) => {
    const pinHash = await hashUnusedPin(tx, pin, OWNER_HOLDER);
    await savePin(tx, OWNER_HOLDER, pinHash);
  });
}

export async function ownerHasPin(exec: Executor = db): Promise<boolean> {
  const rows = await (exec as typeof db)
    .select({ holder: accessPins.holder })
    .from(accessPins)
    .where(eq(accessPins.holder, OWNER_HOLDER))
    .limit(1);
  return rows.length > 0;
}

/** Who this PIN signs in, or null: unused, or a disabled Employee's. */
export async function claimForPin(
  pin: string,
  exec: Executor = db,
): Promise<SessionClaim | null> {
  if (!isPin(pin)) return null;
  const [row] = await (exec as typeof db)
    .select({ holder: accessPins.holder })
    .from(accessPins)
    .where(eq(accessPins.pinHash, await hashPin(pin)))
    .limit(1);
  if (!row) return null;
  if (row.holder === OWNER_HOLDER) return { kind: "owner-pin" };

  const claim = { kind: "employee", employeeId: row.holder } as const;
  return (await resolveSession(claim, exec)) ? claim : null;
}

/**
 * Turns a signed claim into the person it is today. Null means the Session is
 * over: the Employee was disabled (or never existed). The Owner needs no read.
 */
export async function resolveSession(
  claim: SessionClaim,
  exec: Executor = db,
): Promise<Session | null> {
  if (claim.kind !== "employee") {
    return {
      name: OWNER_NAME,
      actor: { kind: "owner" },
      access: claim.kind === "owner" ? "all" : OWNER_PIN_ACCESS,
    };
  }

  const [row] = await (exec as typeof db)
    .select({
      name: employees.name,
      active: employees.active,
      pages: employees.pages,
    })
    .from(employees)
    .where(eq(employees.id, claim.employeeId))
    .limit(1);
  if (!row?.active) return null;

  return {
    name: row.name,
    actor: { kind: "employee", employeeId: claim.employeeId },
    access: employeeAccess(row.pages),
  };
}

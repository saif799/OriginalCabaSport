/**
 * Customers: people the shop chose to record, found by phone. The only code
 * that writes `customers`. A Customer is never deleted, so every sale made to
 * them keeps their name.
 *
 * Same shape as `lib/auth/employees.ts`: one file owns the table, functions
 * take an optional `exec` so a caller can enlist them in its transaction, and a
 * refusal error carries a message the screen can show.
 *
 * Online orders are never linked to a Customer. They are matched live, by
 * Canonical Phone, which is an equality read only because orders are stored
 * canonically (see the header of `lib/orders/phone.ts`).
 */

import { and, asc, desc, eq, ilike, like, ne, or, sql } from "drizzle-orm";

import { db, type Executor } from "@/lib/db";
import { customers, ordersTable, stautsGroupsTable } from "@/lib/schema";
import {
  getDeliveryRecords,
  type DeliveryRecord,
} from "@/lib/orders/deliveryRecord";
import { canonicalPhone, phoneKey } from "@/lib/orders/phone";
import { getDebts, getLastRepaymentDates } from "./credit";
import {
  MIN_SEARCH_DIGITS,
  searchDigitCount,
  withoutCountryCode,
} from "./search";

/** A change the rules refuse; the message says why and is shown as is. */
export class CustomerRefused extends Error {}

export type CustomerSummary = { id: string; name: string; phone: string };

/** The phone is held by another Customer, who is named so they can be offered. */
export class PhoneTaken extends CustomerRefused {
  constructor(readonly existing: CustomerSummary) {
    super(`${existing.name} already has that phone number.`);
  }
}

export type Customer = CustomerSummary & { note: string | null; createdAt: Date };

/** A Customer as the Customers list shows them: with what they owe. */
export type CustomerListRow = Customer & {
  debt: number;
  /** The latest Repayment that stands; null when they never repaid. */
  lastRepaymentAt: Date | null;
};

export type CustomerInput = { name: string; phone: string; note?: string | null };
export type CustomerChange = Partial<CustomerInput>;

export type OnlineOrder = {
  id: string;
  createdAt: string;
  statusName: string | null;
  amount: string;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_NAME = 80;
const MAX_NOTE = 500;
const MAX_MATCHES = 10;

const columns = {
  id: customers.id,
  name: customers.name,
  phone: customers.canonicalPhone,
  note: customers.note,
  createdAt: customers.createdAt,
};

const summaryColumns = {
  id: customers.id,
  name: customers.name,
  phone: customers.canonicalPhone,
};

function cleanName(name: string): string {
  const collapsed = name.trim().replace(/\s+/g, " ");
  if (!collapsed) throw new CustomerRefused("A name is required.");
  if (collapsed.length > MAX_NAME) {
    throw new CustomerRefused(`A name must be ${MAX_NAME} characters or fewer.`);
  }
  return collapsed;
}

function cleanPhone(phone: string): string {
  if (!phone.trim()) throw new CustomerRefused("A phone number is required.");
  const canonical = canonicalPhone(phone);
  if (!canonical) {
    throw new CustomerRefused("That phone number has no digits in it.");
  }
  return canonical;
}

function cleanNote(note: string | null | undefined): string | null {
  const trimmed = note?.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_NOTE) {
    throw new CustomerRefused(`A note must be ${MAX_NOTE} characters or fewer.`);
  }
  return trimmed;
}

async function holderOf(
  exec: typeof db,
  canonical: string,
): Promise<CustomerSummary | undefined> {
  const [row] = await exec
    .select(summaryColumns)
    .from(customers)
    .where(eq(customers.canonicalPhone, canonical))
    .limit(1);
  return row;
}

/** Postgres' unique violation, however the driver wrapped it. */
function isUniqueViolation(error: unknown): boolean {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return code === "23505" || cause?.code === "23505";
}

/**
 * Adds a Customer. The phone is checked and inserted in one statement
 * (`ON CONFLICT DO NOTHING`), so two Tills adding one phone at once end with
 * one Customer and one `PhoneTaken` — and no error inside a caller's
 * transaction to poison it.
 */
export async function addCustomer(
  input: CustomerInput,
  exec: Executor = db,
): Promise<{ id: string }> {
  const name = cleanName(input.name);
  const phone = cleanPhone(input.phone);
  const note = cleanNote(input.note);
  const run = exec as typeof db;

  const [created] = await run
    .insert(customers)
    .values({ name, canonicalPhone: phone, note })
    .onConflictDoNothing({ target: customers.canonicalPhone })
    .returning({ id: customers.id });
  if (created) return created;

  const existing = await holderOf(run, phone);
  if (existing) throw new PhoneTaken(existing);
  // The holder vanished between the two statements, which nothing can do
  // (Customers are never deleted); say so rather than swallow it.
  throw new CustomerRefused("That phone number could not be saved. Try again.");
}

export async function updateCustomer(
  id: string,
  change: CustomerChange,
  exec: Executor = db,
): Promise<void> {
  const set: Partial<typeof customers.$inferInsert> = {};
  if (change.name !== undefined) set.name = cleanName(change.name);
  if (change.phone !== undefined) set.canonicalPhone = cleanPhone(change.phone);
  if (change.note !== undefined) set.note = cleanNote(change.note);

  const run = exec as typeof db;
  // The id comes off a URL, and Postgres raises on a malformed uuid.
  const [customer] = UUID.test(id)
    ? await run
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, id))
        .limit(1)
    : [];
  if (!customer) throw new CustomerRefused("No such Customer.");
  if (Object.keys(set).length === 0) return;

  if (set.canonicalPhone !== undefined) {
    const [other] = await run
      .select(summaryColumns)
      .from(customers)
      .where(
        and(
          eq(customers.canonicalPhone, set.canonicalPhone),
          ne(customers.id, id),
        ),
      )
      .limit(1);
    if (other) throw new PhoneTaken(other);
  }

  try {
    await run.update(customers).set(set).where(eq(customers.id, id));
  } catch (error) {
    // Another Till took the phone between the check and the write.
    if (isUniqueViolation(error) && set.canonicalPhone !== undefined) {
      const other = await holderOf(run, set.canonicalPhone);
      if (other && other.id !== id) throw new PhoneTaken(other);
    }
    throw error;
  }
}

export async function getCustomer(
  id: string,
  exec: Executor = db,
): Promise<Customer | null> {
  if (!UUID.test(id)) return null;
  const [row] = await (exec as typeof db)
    .select(columns)
    .from(customers)
    .where(eq(customers.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * The Customers whose phone starts with what was typed, in whatever spelling,
 * an exact match first. Nothing under 4 digits: that is not a search.
 */
export async function findCustomersByPhone(
  typed: string,
  exec: Executor = db,
): Promise<Customer[]> {
  const prefix = canonicalPhone(withoutCountryCode(typed));
  if (!prefix || searchDigitCount(typed) < MIN_SEARCH_DIGITS) return [];

  return (exec as typeof db)
    .select(columns)
    .from(customers)
    // Digits only, so nothing in the prefix is a LIKE wildcard.
    .where(like(customers.canonicalPhone, `${prefix}%`))
    .orderBy(
      desc(sql`${customers.canonicalPhone} = ${prefix}`),
      asc(customers.canonicalPhone),
    )
    .limit(MAX_MATCHES);
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}

/**
 * Every Customer, narrowed by `filter` when it is not blank: a name containing
 * it (any case), or a phone containing its digits however typed. Largest Debt
 * first, then by name, so those who owe nothing come last.
 */
export async function listCustomers(
  { filter }: { filter?: string },
  exec: Executor = db,
): Promise<CustomerListRow[]> {
  const text = filter?.trim() ?? "";
  const digits = text ? phoneKey(withoutCountryCode(text)) : null;

  const matches = text
    ? or(
        ilike(customers.name, `%${escapeLike(text)}%`),
        digits ? like(customers.canonicalPhone, `%${digits}%`) : undefined,
      )
    : undefined;

  const rows = await (exec as typeof db)
    .select(columns)
    .from(customers)
    .where(matches)
    .orderBy(asc(customers.name), asc(customers.createdAt));

  const ids = rows.map((row) => row.id);
  const [debts, lastRepayments] = await Promise.all([
    getDebts(ids, exec),
    getLastRepaymentDates(ids, exec),
  ]);
  // Already in name order, and the sort is stable: Debt alone decides here.
  return rows
    .map((row) => ({
      ...row,
      debt: debts.get(row.id) ?? 0,
      lastRepaymentAt: lastRepayments.get(row.id) ?? null,
    }))
    .sort((a, b) => b.debt - a.debt);
}

/**
 * The online orders placed with this Customer's phone, newest first, and the
 * Delivery Record of that phone. Read afresh each time and never stored: an
 * order still names no Customer.
 */
export async function getOnlineOrdersForCustomer(
  id: string,
  exec: Executor = db,
): Promise<{ orders: OnlineOrder[]; deliveryRecord: DeliveryRecord | null }> {
  const customer = await getCustomer(id, exec);
  if (!customer) return { orders: [], deliveryRecord: null };

  const orders = await (exec as typeof db)
    .select({
      id: ordersTable.id,
      createdAt: ordersTable.createdAt,
      statusName: stautsGroupsTable.name,
      amount: ordersTable.montant,
    })
    .from(ordersTable)
    .leftJoin(stautsGroupsTable, eq(stautsGroupsTable.id, ordersTable.statusId))
    .where(eq(ordersTable.telephone, customer.phone))
    .orderBy(desc(ordersTable.createdAt), desc(ordersTable.id));

  const records = await getDeliveryRecords([customer.phone], exec);
  return { orders, deliveryRecord: records.get(customer.phone) ?? null };
}

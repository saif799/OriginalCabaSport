/**
 * The read side of Till Sales: today's sales at the Till and the Store sales
 * tab on `/admin/orders`. Nothing here writes. A sale is read as the person who
 * made it, the Customer who owes it and its lines (a Free Line by its typed
 * name), with each line's List Price beside its Charged Price.
 */

import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { OWNER_NAME } from "@/lib/auth/actor";
import { db, type Executor } from "@/lib/db";
import { canonicalPhone } from "@/lib/orders/phone";
import {
  customers,
  employees,
  shoeInventory,
  shoeModels,
  shoes,
  tillSaleLines,
  tillSales,
} from "@/lib/schema";
import { shopDayOf } from "@/lib/shopTime";
import { isUuid } from "./parse";

export type TillSaleLineView = {
  id: string;
  /** Null on a Free Line. */
  inventoryId: string | null;
  freeName: string | null;
  quantity: number;
  /** Null when unpriced, on a Free Line and on a pre-till line. */
  listPrice: number | null;
  /** Null only on a pre-till line. */
  chargedPrice: number | null;
  modelName: string | null;
  color: string | null;
  size: string | null;
};

export type TillSaleView = {
  id: string;
  saleNumber: number;
  shopDay: string;
  createdAt: Date;
  basketDiscount: number;
  /** Money is null on a pre-till sale. */
  total: number | null;
  cash: number | null;
  creditPart: number;
  customer: { id: string; name: string; phone: string } | null;
  /** Null on a pre-till sale: nobody was recorded. */
  seller: string | null;
  preTill: boolean;
  voided: { at: Date; by: string | null } | null;
  hasFreeLine: boolean;
  lines: TillSaleLineView[];
};

export type TillSaleFilters = {
  /** Shop days `YYYY-MM-DD`, inclusive at both ends. */
  from?: string | null;
  to?: string | null;
  /** Free Line names, Model and colour names, Customer name or phone. */
  search?: string | null;
  /** "owner" or an employee id. */
  seller?: string | null;
  withFreeLines?: boolean;
};

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

function filtersToWhere(filters: TillSaleFilters): SQL | undefined {
  const where: (SQL | undefined)[] = [];
  if (filters.from) where.push(gte(tillSales.shopDay, filters.from));
  if (filters.to) where.push(lte(tillSales.shopDay, filters.to));

  if (filters.seller === "owner") {
    where.push(eq(tillSales.sellerKind, "owner"));
  } else if (filters.seller && isUuid(filters.seller)) {
    where.push(eq(tillSales.sellerEmployeeId, filters.seller));
  }

  if (filters.withFreeLines) {
    where.push(
      sql`EXISTS (SELECT 1 FROM ${tillSaleLines} WHERE ${tillSaleLines.tillSaleId} = ${tillSales.id} AND ${tillSaleLines.shoeInventoryId} IS NULL)`,
    );
  }

  const query = filters.search?.trim();
  if (query) {
    const pattern = `%${escapeLike(query)}%`;
    const phone = canonicalPhone(query);
    where.push(
      or(
        sql`EXISTS (
          SELECT 1 FROM ${tillSaleLines}
          LEFT JOIN ${shoeInventory} ON ${shoeInventory.id} = ${tillSaleLines.shoeInventoryId}
          LEFT JOIN ${shoes} ON ${shoes.id} = ${shoeInventory.shoeId}
          LEFT JOIN ${shoeModels} ON ${shoeModels.id} = ${shoes.modelId}
          WHERE ${tillSaleLines.tillSaleId} = ${tillSales.id}
            AND (${shoeModels.modelName} ILIKE ${pattern}
              OR ${shoes.color} ILIKE ${pattern}
              OR ${tillSaleLines.freeName} ILIKE ${pattern})
        )`,
        sql`EXISTS (
          SELECT 1 FROM ${customers}
          WHERE ${customers.id} = ${tillSales.customerId}
            AND (${customers.name} ILIKE ${pattern}
              ${phone && phone.length >= 3 ? sql`OR ${customers.canonicalPhone} ILIKE ${`%${escapeLike(phone)}%`}` : sql``})
        )`,
      ),
    );
  }
  return and(...where);
}

/**
 * Till Sales matching the filters, newest first, and how many match in all.
 * `limit` pages the result; omit `offset` for the first page.
 */
export async function listTillSales(
  filters: TillSaleFilters,
  page: { limit: number; offset?: number },
  exec: Executor = db,
): Promise<{ sales: TillSaleView[]; total: number }> {
  const e = exec as typeof db;
  const where = filtersToWhere(filters);

  const [rows, [{ total }]] = await Promise.all([
    e
      .select({
        id: tillSales.id,
        saleNumber: tillSales.saleNumber,
        shopDay: tillSales.shopDay,
        createdAt: tillSales.createdAt,
        basketDiscount: tillSales.basketDiscount,
        total: tillSales.total,
        cash: tillSales.cash,
        creditPart: tillSales.creditPart,
        preTill: tillSales.preTill,
        sellerKind: tillSales.sellerKind,
        sellerEmployeeId: tillSales.sellerEmployeeId,
        voidedAt: tillSales.voidedAt,
        voidedByKind: tillSales.voidedByKind,
        voidedByEmployeeId: tillSales.voidedByEmployeeId,
        customerId: customers.id,
        customerName: customers.name,
        customerPhone: customers.canonicalPhone,
      })
      .from(tillSales)
      .leftJoin(customers, eq(tillSales.customerId, customers.id))
      .where(where)
      .orderBy(desc(tillSales.shopDay), desc(tillSales.saleNumber))
      .limit(page.limit)
      .offset(page.offset ?? 0),
    e.select({ total: count() }).from(tillSales).where(where),
  ]);
  if (rows.length === 0) return { sales: [], total };

  const ids = rows.map((row) => row.id);
  const personIds = [
    ...new Set(
      rows.flatMap((row) => [row.sellerEmployeeId, row.voidedByEmployeeId]),
    ),
  ].filter((id): id is string => Boolean(id));

  const [lines, people] = await Promise.all([
    e
      .select({
        id: tillSaleLines.id,
        tillSaleId: tillSaleLines.tillSaleId,
        inventoryId: tillSaleLines.shoeInventoryId,
        freeName: tillSaleLines.freeName,
        quantity: tillSaleLines.quantity,
        listPrice: tillSaleLines.listPrice,
        chargedPrice: tillSaleLines.chargedPrice,
        modelName: shoeModels.modelName,
        color: shoes.color,
        size: shoeInventory.size,
      })
      .from(tillSaleLines)
      .leftJoin(shoeInventory, eq(tillSaleLines.shoeInventoryId, shoeInventory.id))
      .leftJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .leftJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
      .where(inArray(tillSaleLines.tillSaleId, ids))
      .orderBy(tillSaleLines.id),
    personIds.length
      ? e
          .select({ id: employees.id, name: employees.name })
          .from(employees)
          .where(inArray(employees.id, personIds))
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);

  const nameOf = (
    kind: "owner" | "employee" | null,
    employeeId: string | null,
  ): string | null => {
    if (kind === "owner") return OWNER_NAME;
    return people.find((p) => p.id === employeeId)?.name ?? null;
  };

  const sales = rows.map((row): TillSaleView => {
    const own = lines
      .filter((line) => line.tillSaleId === row.id)
      .map(({ tillSaleId: _sale, ...line }): TillSaleLineView => line);
    return {
      id: row.id,
      saleNumber: row.saleNumber,
      shopDay: row.shopDay,
      createdAt: row.createdAt,
      basketDiscount: row.basketDiscount,
      total: row.total,
      cash: row.cash,
      creditPart: row.creditPart,
      customer: row.customerId
        ? {
            id: row.customerId,
            name: row.customerName!,
            phone: row.customerPhone!,
          }
        : null,
      seller: nameOf(row.sellerKind, row.sellerEmployeeId),
      preTill: row.preTill,
      voided: row.voidedAt
        ? {
            at: row.voidedAt,
            by: nameOf(row.voidedByKind, row.voidedByEmployeeId),
          }
        : null,
      hasFreeLine: own.some((line) => line.inventoryId === null),
      lines: own,
    };
  });
  return { sales, total };
}

/** Every sale of today's shop day, by everyone, newest first. Voided ones too. */
export async function todaysTillSales(
  now: Date = new Date(),
  exec: Executor = db,
): Promise<TillSaleView[]> {
  const today = shopDayOf(now);
  const { sales } = await listTillSales(
    { from: today, to: today },
    // A shop day is far short of this; it is a ceiling, not a page.
    { limit: 500 },
    exec,
  );
  return sales;
}

/** Today's sales that stand: voided ones are not counted. */
export async function countTillSalesToday(
  now: Date = new Date(),
  exec: Executor = db,
): Promise<number> {
  const [{ total }] = await (exec as typeof db)
    .select({ total: count() })
    .from(tillSales)
    .where(
      and(
        eq(tillSales.shopDay, shopDayOf(now)),
        sql`${tillSales.voidedAt} IS NULL`,
      ),
    );
  return total;
}

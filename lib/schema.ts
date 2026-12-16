import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { Kind, SizeScale } from "@/lib/catalog/kinds";
import type { WebsiteVisibility } from "@/lib/catalog/listing";

export const shoeModels = pgTable("shoe_models", {
  id: uuid().primaryKey().defaultRandom(),
  modelName: varchar("model_name").notNull(),
  // Storefront pricing (DZD) — the base of the 3-level resolution chain.
  basePrice: integer("base_price").notNull().default(0),
  compareAtPrice: integer("compare_at_price"),
  // Discoverability flag only: an archived model and its variants drop out of
  // the storefront catalog and the admin pickers, but keep their stock, their
  // history and their public product URLs. Never touches Physical Quantity.
  archived: boolean("archived").notNull().default(false),
  // What sort of thing the Model is, and the sizes it is sold in (ADR-0012).
  // Every Kind shares this table and the shoe names below it: a hoodie is a
  // `shoe_models` row too. Values and their rules live in lib/catalog/kinds.ts
  // and lib/catalog/models.ts; existing rows read as Shoes / Shoe EU.
  kind: varchar("kind").$type<Kind>().notNull().default("shoes"),
  sizeScale: varchar("size_scale").$type<SizeScale>().notNull().default("shoe-eu"),
  // Whether the storefront offers the Model: On website / Store only. Every
  // colour follows it. Independent of `archived` — an arrivage un-archives,
  // never changes this — and storefront-only: a Store only Model is still
  // stocked, sold at the counter, ordered from admin and lent. Its Products
  // stop being Listed (lib/catalog/listing.ts); their own pages keep working.
  // Existing rows read as On website; a new Model's Kind pre-selects it.
  websiteVisibility: varchar("website_visibility")
    .$type<WebsiteVisibility>()
    .notNull()
    .default("on-website"),
  // The Model's Cost (ADR-0017): what the shop paid for one Piece, whole DZD.
  // The base of the same 3-level resolution as price (`resolveCost`). Null:
  // no cost at this level, never 0. Only Products, Add Stock, Arrivages and
  // (for those allowed) the Till's lookup may read it into a response.
  cost: integer("cost"),
}, (t) => [check("shoe_models_cost", sql`${t.cost} IS NULL OR ${t.cost} > 0`)]);

export const shoes = pgTable(
  "shoes",
  {
    id: varchar().primaryKey(),
    modelId: uuid("model_id")
      .notNull()
      .references(() => shoeModels.id),
    color: varchar("color").notNull(),
    // The number on the Label's barcode (ADR-0016, lib/catalog/productCode.ts):
    // set when the colour is created and never changed. Null only on a colour
    // older than Product Codes that lib/scripts/backfillProductCodes.ts has not
    // reached. Shown on the Label and at the Till, nowhere else.
    productCode: integer("product_code"),
    // Optional colour-level overrides of the model's price. Null = inherit model.
    priceOverride: integer("price_override"),
    compareAtPriceOverride: integer("compare_at_price_override"),
    // The colour's Cost, the last one paid (ADR-0017). Null = inherit the Model's.
    cost: integer("cost"),
    // See shoeModels.archived — same flag, colour-variant scope.
    archived: boolean("archived").notNull().default(false),
  },
  // Postgres indexes primary keys and unique constraints automatically but
  // never foreign keys. This one serves filtering Products by Shoe Model
  // (`inArray(shoes.modelId, ...)`), NOT the shoes -> shoe_models join — that
  // join probes the Shoe Model's primary key and was already indexed.
  // A unique *index*, not a `unique()` constraint: `pnpm push` offers to
  // truncate a populated table before adding a constraint to it.
  (t) => [
    index("shoes_model_id_idx").on(t.modelId),
    uniqueIndex("shoes_product_code_idx").on(t.productCode),
    check("shoes_cost", sql`${t.cost} IS NULL OR ${t.cost} > 0`),
  ],
);

export const ordersTable = pgTable(
  "orders",
  {
    id: varchar("id").primaryKey(),
    reference: varchar("reference"),
    nom_client: varchar("nom_client").notNull(),
    telephone: varchar("telephone").notNull(),
    telephone_2: varchar("telephone_2"),
    adresse: varchar("adresse").notNull(),
    commune: varchar("commune").notNull(),
    code_wilaya: varchar("code_wilaya").notNull(),
    montant: varchar("montant").notNull(),
    remarque: varchar("remarque"),

    type: integer("type").notNull(),
    source: varchar("source").notNull().default("i"),
    // Which delivery company this order was sent to. Existing rows default to DHD.
    provider: varchar("provider").notNull().default("dhd"),
    // Set when the order was placed BY a borrower (from their page): the sale is
    // drawn from the borrower's held stock, so cancel/retour must also restore it.
    // Null for normal owner orders.
    borrowerId: uuid("borrower_id").references(() => borrower.id),
    stop_desk: integer("stop_desk").notNull(),
    statusId: uuid("status_id")
      .notNull()
      .references(() => stautsGroupsTable.id)
      .default("404332b3-998f-498f-a325-3e4ecf6c3bbb"),
    saif_paid: boolean("saif_paid").notNull().default(false),
    // When the customer was last sent the "your parcel is out for delivery"
    // WhatsApp message. A plain timestamp, never cleared: it records that the
    // message was *opened* in WhatsApp, not that WhatsApp delivered it — a
    // wa.me link gives nothing back. Null means never messaged.
    confirmationSentAt: timestamp("confirmation_sent_at", { withTimezone: true }),
    // Échange (type 2) sync state, null on every other order — see ADR-0009
    // and lib/orders/echange.ts. `returnLegSeenAt` is when the sync first saw
    // the Échange's own tracking in a return status: the refusal guard waits
    // 24h from it for a Delivery Leg. `echangeResolvedAt` is set once the
    // Échange is decided (swapped or refused); from then on its own tracking,
    // which keeps reporting a return for days, never writes its status again.
    returnLegSeenAt: timestamp("return_leg_seen_at", { withTimezone: true }),
    echangeResolvedAt: timestamp("echange_resolved_at", { withTimezone: true }),
    createdAt: date("created_at").notNull().defaultNow(),
    updatedAt: date("updated_at").notNull().defaultNow(),
  },
  // The phone number is the customer's only identity here — there is no
  // customer table — so it is a lookup key, not just a field. The Delivery
  // Record probes it once per ready-to-ship row on the orders page
  // (`telephone IN (...)`), which without this scans the whole table.
  //
  // Deliberately not composite with status_id: this serves any lookup of one
  // customer's orders, and the status filter runs on the handful of rows the
  // phone already narrowed to. It does NOT serve the orders search, which is a
  // leading-wildcard ILIKE and cannot use a btree index at all.
  (t) => [index("orders_telephone_idx").on(t.telephone)],
);

export const shoeInventory = pgTable(
  "shoe_inventory",
  {
    id: uuid().primaryKey().defaultRandom(),
    shoeId: varchar("shoe_id")
      .notNull()
      .references(() => shoes.id),
    size: varchar("size").notNull(),
    quantity: integer("quantity").notNull().default(0),
    // Optional size-specific price override (DZD). Null = use shoe basePrice.
    priceOverride: integer("price_override"),
    // The size's own Cost (ADR-0017). Null = inherit the colour's, then the Model's.
    cost: integer("cost"),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  // Postgres does not index foreign keys. Without this, reading one Product's
  // size rows sequentially scans every size row in the catalog — which is what
  // both the product page and every catalog card do.
  (t) => [
    index("shoe_inventory_shoe_id_idx").on(t.shoeId),
    check("shoe_inventory_cost", sql`${t.cost} IS NULL OR ${t.cost} > 0`),
  ],
);

export const LendedShoes = pgTable("lended_shoes", {
  id: uuid().primaryKey().defaultRandom(),
  shoeInventoryId: uuid("shoe_inventory_id")
    .notNull()
    .references(() => shoeInventory.id),
  borrowerId: uuid("borrower_id")
    .notNull()
    .references(() => borrower.id),
  quantity: integer("quantity").notNull().default(0),
  createdAt: date("created_at").notNull().defaultNow(),
});
export const borrower = pgTable("borrower", {
  id: uuid().primaryKey().defaultRandom(),
  name: varchar("name").notNull(),
  createdAt: date("created_at").notNull().defaultNow(),
});

export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: varchar("order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  shoeInventoryId: uuid("shoe_inventory_id")
    .notNull()
    .references(() => shoeInventory.id),
  quantity: integer("quantity").notNull().default(1),
  // The Sold Cost per Piece, frozen from the catalog when the line was sold
  // (ADR-0017). Null: sold with no cost, kept for good.
  soldCost: integer("sold_cost"),
  createdAt: date("created_at").notNull().defaultNow(),
});

/**
 * Which Original Order lines an Échange takes back, and how many pairs of each
 * — the Returned Pairs. The Original Order is the one these lines belong to
 * (always exactly one; enforced by `placeEchange`, not by a column).
 *
 * Across every Échange, a line's returned quantity never exceeds its
 * `order_items.quantity`: each pair is exchangeable once. That is checked in
 * `placeEchange` under a row lock rather than by a constraint, because it is a
 * sum across rows. Cancelling an Échange deletes its rows, which is what makes
 * the pairs exchangeable again. Legacy Échanges have none.
 */
export const echangeReturns = pgTable(
  "echange_returns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    echangeId: varchar("echange_id")
      .notNull()
      .references(() => ordersTable.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("echange_returns_echange_item_unique").on(t.echangeId, t.orderItemId),
    // "How much of this line is already exchanged" runs on every Échange
    // created and every orders page render; Postgres does not index FKs.
    index("echange_returns_order_item_id_idx").on(t.orderItemId),
  ],
);

export const stautsGroupsTable = pgTable("status_groups_table", {
  id: uuid().primaryKey().defaultRandom(),
  name: varchar("status_name").notNull(),

  external_statuses: varchar("external_statuses")
    .array()
    .notNull()
    .default(sql`ARRAY[]::text[]`),
});

export const ImageNotifierTable = pgTable("image_notifier_table", {
  id: uuid().primaryKey().defaultRandom(),
  shoeInventoryId: uuid("shoe_inventory_id")
    .notNull()
    .references(() => shoeInventory.id),
  orderId: varchar("order_id").references(() => ordersTable.id),
  // 'remove'  -> variant went out of stock, remove its photo from the gallery
  // 'restock' -> variant came back in stock, add its photo back
  direction: varchar("direction").notNull().default("remove"),
  createdAt: date("created_at").notNull().defaultNow(),
});

// NOTE: owner<->borrower rebalancing (bring-back / give-some) is computed live in
// GET /api/rebalance from shoe_inventory + lended_shoes — no stored table.

export const storeSales = pgTable("store_sales", {
  id: uuid().primaryKey().defaultRandom(),
  shoeInventoryId: uuid("shoe_inventory_id")
    .notNull()
    .references(() => shoeInventory.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// An "arrivage": a shipment/batch of shoes received together.
export const arrivals = pgTable("arrivals", {
  id: uuid().primaryKey().defaultRandom(),
  reference: varchar("reference"), // optional free-text label
  note: varchar("note"), // optional (supplier / invoice / remark)
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// One line per size received in an arrivage. `quantity` is how many pieces of
// that size arrived in THIS shipment, kept apart from live
// shoeInventory.quantity; it changes only when the arrivage is corrected
// (ADR-0018), and stock moves by the same difference.
export const arrivalItems = pgTable("arrival_items", {
  id: uuid().primaryKey().defaultRandom(),
  arrivalId: uuid("arrival_id")
    .notNull()
    .references(() => arrivals.id, { onDelete: "cascade" }),
  shoeInventoryId: uuid("shoe_inventory_id")
    .notNull()
    .references(() => shoeInventory.id),
  quantity: integer("quantity").notNull(),
  // This size's Arrivage Cost per Piece (ADR-0017): typed on the Add Stock line,
  // correctable later on /admin/arrivals. Null: left blank.
  cost: integer("cost"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (t) => [check("arrival_items_cost", sql`${t.cost} IS NULL OR ${t.cost} > 0`)]);

/**
 * Someone the Owner added to work in the dashboard (ADR-0015). Disabled, never
 * deleted, so past records keep their name. Written only by
 * `lib/auth/employees.ts`.
 */
export const employees = pgTable("employees", {
  id: uuid().primaryKey().defaultRandom(),
  name: varchar("name").notNull(),
  active: boolean("active").notNull().default(true),
  /** Page Access: keys from `GRANTABLE_PAGES` in `lib/auth/pages.ts`. */
  pages: jsonb("pages").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Someone the shop chose to record: the Till names one on a sale with a Credit
 * Part. Never deleted, so every sale made to them keeps their name. Written
 * only by `lib/customers/customers.ts`.
 *
 * Nothing here links to `orders`: an online buyer is matched by phone, live,
 * and checkout never creates a Customer.
 */
export const customers = pgTable(
  "customers",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar("name").notNull(),
    /** `canonicalPhone` of what was typed; no two Customers share one. */
    canonicalPhone: varchar("canonical_phone").notNull(),
    note: varchar("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("customers_canonical_phone_idx").on(t.canonicalPhone)],
);

/**
 * One PIN per person, the Owner included. In one table so the database itself
 * keeps PINs unique across everyone — the PIN alone says who is signing in.
 */
export const accessPins = pgTable("access_pins", {
  /** "owner", or an `employees.id`. */
  holder: varchar("holder").primaryKey(),
  /** `hashPin` of the PIN; keyed on AUTH_SECRET. */
  pinHash: varchar("pin_hash").notNull().unique(),
});

/**
 * A Till Sale (ADR-0014): one sale rung up at the shop counter, its own record
 * and not an Order. Written only by `lib/till`. A confirmed sale never changes;
 * the one thing that happens to it is a void, which keeps the row and marks it.
 *
 * `id` is minted by the Till when the Basket starts, so a Confirm repeated by a
 * double press or a dropped connection finds its sale instead of making a
 * second. `sale_number` restarts at 1 every `shop_day` and is never reused.
 *
 * A `pre_till` sale is a converted old store sale: one line, no prices, no
 * Seller, so the money columns are null.
 */
export const tillSales = pgTable(
  "till_sales",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** The Algiers date it was confirmed on (`lib/shopTime`). */
    shopDay: date("shop_day", { mode: "string" }).notNull(),
    saleNumber: integer("sale_number").notNull(),
    /** DZD taken off the lines' subtotal as a whole. */
    basketDiscount: integer("basket_discount").notNull().default(0),
    /** Subtotal of Charged Prices − Basket Discount. */
    total: integer("total"),
    /** What was paid in cash: never the amount handed over, never the change. */
    cash: integer("cash"),
    /** The part left owing; needs a Customer. */
    creditPart: integer("credit_part").notNull().default(0),
    customerId: uuid("customer_id").references(() => customers.id),
    /** Who rang it up (ADR-0015): same shape as `stock_movements.actor_*`. */
    sellerKind: varchar("seller_kind", { enum: ["owner", "employee"] }),
    sellerEmployeeId: uuid("seller_employee_id").references(() => employees.id),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedByKind: varchar("voided_by_kind", { enum: ["owner", "employee"] }),
    voidedByEmployeeId: uuid("voided_by_employee_id").references(
      () => employees.id,
    ),
    preTill: boolean("pre_till").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("till_sales_day_number_unique").on(t.shopDay, t.saleNumber),
    index("till_sales_created_idx").on(t.createdAt),
    // A Customer's Debt and Statement read their sales.
    index("till_sales_customer_idx").on(t.customerId),
    check("till_sales_pays_total", sql`${t.total} IS NULL OR ${t.cash} + ${t.creditPart} = ${t.total}`),
    check("till_sales_credit_names_customer", sql`${t.creditPart} = 0 OR ${t.customerId} IS NOT NULL`),
  ],
);

/**
 * One line of a Till Sale: a size and how many, or a Free Line (a typed name,
 * no size, no stock). `list_price` is the resolved price frozen at Confirm, kept
 * beside `charged_price` so every discount stays visible.
 */
export const tillSaleLines = pgTable(
  "till_sale_lines",
  {
    id: uuid().primaryKey().defaultRandom(),
    tillSaleId: uuid("till_sale_id")
      .notNull()
      .references(() => tillSales.id, { onDelete: "cascade" }),
    /** Null on a Free Line. */
    shoeInventoryId: uuid("shoe_inventory_id").references(
      () => shoeInventory.id,
    ),
    /** Set only on a Free Line. */
    freeName: varchar("free_name"),
    quantity: integer("quantity").notNull(),
    /** Null when unpriced, on a Free Line and on a pre-till line. */
    listPrice: integer("list_price"),
    /** Null only on a pre-till line. */
    chargedPrice: integer("charged_price"),
    /** The Sold Cost per Piece, frozen at Confirm. Null: no cost, a Free Line, a pre-till line. */
    soldCost: integer("sold_cost"),
  },
  (t) => [
    // A size once per sale (many Free Lines are fine: a null never collides).
    unique("till_sale_lines_sale_size_unique").on(t.tillSaleId, t.shoeInventoryId),
    index("till_sale_lines_inventory_idx").on(t.shoeInventoryId),
    check("till_sale_lines_quantity", sql`${t.quantity} >= 1`),
    check("till_sale_lines_charged", sql`${t.chargedPrice} IS NULL OR ${t.chargedPrice} >= 0`),
  ],
);

/**
 * A Repayment (issue #44): cash a Customer handed over against their Debt.
 * Written only by `lib/customers/credit.ts`. Never edited; the one thing that
 * happens to it is a void, by the Owner, which keeps the row and marks it.
 *
 * `id` is minted by the screen, so a double press or a retry records one
 * Repayment. There is deliberately no link to a Till Sale, even for one taken
 * in the same step as a sale: a Repayment pays the Debt as a whole, never one
 * sale. And no balance is stored anywhere: the Debt is always worked out.
 */
export const repayments = pgTable(
  "repayments",
  {
    id: uuid().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    /** Whole DZD, above zero. */
    amount: integer("amount").notNull(),
    /** The Algiers date it was taken on (`lib/shopTime`), for the cash closing. */
    shopDay: date("shop_day", { mode: "string" }).notNull(),
    takenAt: timestamp("taken_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Who took it: same shape as `stock_movements.actor_*`, but always someone. */
    takenByKind: varchar("taken_by_kind", { enum: ["owner", "employee"] }).notNull(),
    takenByEmployeeId: uuid("taken_by_employee_id").references(() => employees.id),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedByKind: varchar("voided_by_kind", { enum: ["owner", "employee"] }),
    voidedByEmployeeId: uuid("voided_by_employee_id").references(
      () => employees.id,
    ),
  },
  (t) => [
    index("repayments_customer_idx").on(t.customerId),
    check("repayments_amount_positive", sql`${t.amount} > 0`),
  ],
);

/** What a Paused Basket remembers of the screen (no List Price: see `lib/till`). */
export type PausedBasketData = {
  lines: (
    | { inventoryId: string; quantity: number; chargedPrice: number | null }
    | { freeName: string; quantity: number; chargedPrice: number | null }
  )[];
  basketDiscount: number;
  payment: "cash" | "credit" | "split";
  cash: number;
  customerId: string | null;
};

/**
 * A Basket set aside so the next customer can be served. Shared by every Till
 * PC; thrown away once its `shop_day` is over. Moves no stock and takes no Sale
 * Number. Its `id` is the Basket's own, which becomes the Till Sale's id if it
 * is confirmed.
 */
export const pausedBaskets = pgTable("paused_baskets", {
  id: uuid().primaryKey(),
  shopDay: date("shop_day", { mode: "string" }).notNull(),
  pausedAt: timestamp("paused_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  pausedByKind: varchar("paused_by_kind", { enum: ["owner", "employee"] }),
  pausedByEmployeeId: uuid("paused_by_employee_id").references(
    () => employees.id,
  ),
  basket: jsonb("basket").$type<PausedBasketData>().notNull(),
});

/**
 * The Movement Ledger (ADR-0010): what happened to each size, and when. One
 * row per size touched by one `applyMovement` call; `groupId` ties the rows of
 * that call back together into the single event the owner did.
 *
 * Append-only, and written only by `lib/stock` (ADR-0004). It records the
 * movement, it is never the source of a quantity: Physical Quantity stays
 * `shoe_inventory.quantity` and Holdings stay `SUM(lended_shoes.quantity)`.
 *
 * `reconstructed` rows are the backfill's best reading of the side tables for
 * everything that happened before the ledger existed. They carry no
 * before/after — nothing recorded the stock level at the time.
 */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull(),
    shoeInventoryId: uuid("shoe_inventory_id")
      .notNull()
      .references(() => shoeInventory.id),
    /** A `MovementReason`, or "correction". */
    reason: varchar("reason").notNull(),
    /** Units asked for. More than `-delta` on a sale means it oversold. */
    requested: integer("requested").notNull(),
    /** Signed change actually made to Physical Quantity (0 for lend/return). */
    delta: integer("delta").notNull(),
    /** Signed change to `borrowerId`'s Holdings (0 when no Borrower is involved). */
    lendedDelta: integer("lended_delta").notNull().default(0),
    quantityBefore: integer("quantity_before"),
    quantityAfter: integer("quantity_after"),
    // The three links are context, not ownership: deleting what they point at
    // must not take the history of the stock with it.
    borrowerId: uuid("borrower_id").references(() => borrower.id, {
      onDelete: "set null",
    }),
    orderId: varchar("order_id").references(() => ordersTable.id, {
      onDelete: "set null",
    }),
    arrivalId: uuid("arrival_id").references(() => arrivals.id, {
      onDelete: "set null",
    }),
    // The Till Sale a sale or its void belongs to; never together with orderId.
    tillSaleId: uuid("till_sale_id").references(() => tillSales.id, {
      onDelete: "set null",
    }),
    note: varchar("note"),
    // Who made it (ADR-0015). Both null when nobody did — a customer's
    // checkout, the courier sync on its cron — and on every row written before
    // Employees existed.
    actorKind: varchar("actor_kind", { enum: ["owner", "employee"] }),
    actorEmployeeId: uuid("actor_employee_id").references(() => employees.id),
    reconstructed: boolean("reconstructed").notNull().default(false),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // The history page reads one colour's sizes, newest first.
    index("stock_movements_inventory_occurred_idx").on(
      t.shoeInventoryId,
      t.occurredAt,
    ),
    index("stock_movements_group_id_idx").on(t.groupId),
    index("stock_movements_order_id_idx").on(t.orderId),
    index("stock_movements_till_sale_id_idx").on(t.tillSaleId),
  ],
);

// ─────────────────────────────────────────────────────────────────────────────
// Delivery coverage tables — replaces communes.json, wilayas.json,
// tarifs.json, and yalidinCommunes_withExpressDesk.json.
//
// DHD and Yalidine cover DIFFERENT sets of wilayas, so each provider has its
// own wilaya table. The form dropdown shows only the wilayas the selected
// provider actually covers.
// ─────────────────────────────────────────────────────────────────────────────

/** DHD-covered wilayas (populated from GET /api/v1/get/wilayas). */
export const dhdWilayas = pgTable("dhd_wilayas", {
  wilayaId: integer("wilaya_id").primaryKey(), // official DZ code 1-58
  name: varchar("name").notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
});

/** DHD communes per wilaya (populated from GET /api/v1/get/communes). */
export const dhdCommunes = pgTable(
  "dhd_communes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wilayaId: integer("wilaya_id")
      .notNull()
      .references(() => dhdWilayas.wilayaId, { onDelete: "cascade" }),
    nom: varchar("nom").notNull(),
    hasStopDesk: integer("has_stop_desk").notNull().default(0),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
  },
  (t) => [unique("dhd_communes_wilaya_nom_unique").on(t.wilayaId, t.nom)],
);

/**
 * DHD tarifs per wilaya (populated from GET /api/v1/get/fees).
 * Stores livraison and echange prices (domicile + stop-desk).
 */
export const dhdTarifs = pgTable("dhd_tarifs", {
  wilayaId: integer("wilaya_id")
    .primaryKey()
    .references(() => dhdWilayas.wilayaId, { onDelete: "cascade" }),
  tarifLivraison: varchar("tarif_livraison").notNull().default("0"),
  tarifStopdeskLivraison: varchar("tarif_stopdesk_livraison")
    .notNull()
    .default("0"),
  tarifEchange: varchar("tarif_echange").notNull().default("0"),
  tarifStopdeskEchange: varchar("tarif_stopdesk_echange")
    .notNull()
    .default("0"),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
});

/** Yalidine-covered wilayas (derived from GET /v1/communes wilaya_id values). */
export const yalidineWilayas = pgTable("yalidine_wilayas", {
  wilayaId: integer("wilaya_id").primaryKey(), // official DZ code, Yalidine coverage
  name: varchar("name").notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
});

/**
 * Yalidine communes (populated from GET /v1/communes + enriched by GET /centers/).
 * commune_id is Yalidine's own stable id — used as natural PK for upserts.
 * stopdesk_id is the center_id from the Centers endpoint (NOT the express_desk fee).
 * express_desk is the stop-desk delivery price shown as a label in the order form.
 */
export const yalidineCommunes = pgTable("yalidine_communes", {
  communeId: integer("commune_id").primaryKey(), // Yalidine's own id (e.g. 101)
  wilayaId: integer("wilaya_id")
    .notNull()
    .references(() => yalidineWilayas.wilayaId, { onDelete: "cascade" }),
  name: varchar("name").notNull(),
  wilayaName: varchar("wilaya_name").notNull(),
  hasStopDesk: integer("has_stop_desk").notNull().default(0),
  isDeliverable: integer("is_deliverable").notNull().default(1),
  expressDesk: integer("express_desk"), // stop-desk delivery price (DA)
  stopdeskId: integer("stopdesk_id"), // Yalidine center_id for parcel creation
  syncedAt: timestamp("synced_at", { withTimezone: true }),
});

// ─────────────────────────────────────────────────────────────────────────────
// Storefront: shoe image gallery stored in Cloudflare R2.
// Each row represents one uploaded image for a shoe color variant (shoeId).
// ─────────────────────────────────────────────────────────────────────────────
export const shoeImages = pgTable(
  "shoe_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shoeId: varchar("shoe_id")
      .notNull()
      .references(() => shoes.id, { onDelete: "cascade" }),
    /** R2 object key (e.g. products/shoes/<shoeId>/<uuid>-filename.jpg) */
    cloudflareImageId: varchar("cloudflare_image_id").notNull(),
    /** Cached public CDN URL */
    url: varchar("url").notNull(),
    /** Accessibility / SEO alt text */
    altText: varchar("alt_text"),
    /** Integer sequence for carousel display order */
    sortOrder: integer("sort_order").notNull().default(0),
    /** Whether this is the hero thumbnail shown on catalog cards */
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // Postgres does not index foreign keys. Without this, reading one Product's
  // Shoe Image Gallery sequentially scans the whole table — on every product
  // page and every catalog card.
  (t) => [index("shoe_images_shoe_id_idx").on(t.shoeId)],
);

// ─────────────────────────────────────────────────────────────────────────────
// Storefront: admin-curated Collections ("Suggestions", "Offres", "Ja Morant").
// Curation, not classification — a hand-picked, ordered set of colour variants
// with an image, a slug and a public page at /[lng]/collection/<slug>. The
// homepage is the grid of these; the hero itself is static, so there is no
// hero table. See ADR-0006.
// ─────────────────────────────────────────────────────────────────────────────
export const storefrontCollections = pgTable("storefront_collections", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: varchar("title").notNull(),
  subtitle: varchar("subtitle"),
  /**
   * Public API. Derived from the title on creation, then fixed — renaming the
   * title must never touch it, or every link already shared 404s.
   */
  slug: varchar("slug").notNull().unique(),
  /**
   * R2 object key, the single source of truth for the image, exactly as
   * `shoeImages.cloudflareImageId` is. Nullable: a Collection can be parked
   * half-finished (an *Incomplete* Collection), it simply never renders.
   */
  imageKey: varchar("image_key"),
  /** Cached public CDN URL, always derived server-side via buildR2PublicUrl. */
  imageUrl: varchar("image_url"),
  /** Accessibility / SEO alt text; falls back to the title at render time. */
  imageAlt: varchar("image_alt"),
  sortOrder: integer("sort_order").notNull().default(0),
  isVisible: boolean("is_visible").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const storefrontCollectionItems = pgTable(
  "storefront_collection_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => storefrontCollections.id, { onDelete: "cascade" }),
    shoeId: varchar("shoe_id")
      .notNull()
      .references(() => shoes.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("storefront_collection_items_collection_shoe_unique").on(
      t.collectionId,
      t.shoeId,
    ),
  ],
);

/**
 * Admin-editable settings, as a key/value store.
 *
 * Deliberately not one column per setting: these are strings the owner edits
 * from the dashboard, and a new one should not cost a migration. Reads go
 * through `lib/settings/appSettings.ts`, which owns the key names and the
 * fallback when a row has never been written.
 *
 * Safe to hold in the database because `/admin` and every `/api/admin/*` route
 * are behind the admin session (ADR-0005). Note that the `FB_PIXEL_ID`
 * reasoning in CLAUDE.md — "/admin has no authentication" — predates that ADR;
 * it is not an argument against this table.
 */
export const appSettings = pgTable("app_settings", {
  key: varchar("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

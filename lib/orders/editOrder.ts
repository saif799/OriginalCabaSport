import { db, txClient, type Executor } from "@/lib/db";
import { costsOf } from "@/lib/catalog/cost";
import { orderItems, ordersTable, shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { applyMovement } from "@/lib/stock/movement";
import type { Actor } from "@/lib/auth/actor";
import { getProvider, type DeliveryProvider } from "@/lib/delivery";
import { asc, eq, gt, inArray } from "drizzle-orm";
import { canonicalPhone } from "@/lib/orders/phone";
import { READY_TO_SHIP_STATUS_ID } from "@/lib/orders/status";
import { ECHANGE_TYPE } from "@/lib/orders/orderType";
import { resolveProductPrice } from "@/lib/helpers";

export type EditOrderDraft = {
  orderId: string;
  nom_client: string;
  telephone: string;
  telephone_2: string | null;
  adresse: string;
  commune: string;
  code_wilaya: string;
  montant: string;
  remarque: string | null;
  stop_desk: number;
  /**
   * Array of shoe_inventory IDs selected.
   * If omitted or undefined, existing order items are preserved.
   */
  selectedSizeShoeId?: string[];
  /** Summary of product names/sizes. Optional; auto-generated if items changed. */
  produit?: string;
};

export type EditOrderStart = {
  order: {
    id: string;
    nom_client: string;
    telephone: string;
    telephone_2: string | null;
    adresse: string;
    commune: string;
    code_wilaya: string;
    montant: string;
    remarque: string | null;
    stop_desk: number;
    type: number;
    statusId: string;
    borrowerId: string | null;
    provider: string;
    reference: string | null;
  };
  lines: {
    orderItemId: string;
    shoeInventoryId: string;
    shoeId: string;
    modelName: string;
    color: string;
    size: string;
    quantity: number;
    price: number;
  }[];
  products: {
    shoeId: string;
    label: string;
    sizes: {
      inventoryId: string;
      size: string;
      quantity: number;
      price: number;
    }[];
  }[];
};

export async function getEditOrderStart(
  orderId: string,
  exec: Executor = db,
): Promise<EditOrderStart> {
  const e = exec as typeof db;

  const [order] = await e
    .select({
      id: ordersTable.id,
      nom_client: ordersTable.nom_client,
      telephone: ordersTable.telephone,
      telephone_2: ordersTable.telephone_2,
      adresse: ordersTable.adresse,
      commune: ordersTable.commune,
      code_wilaya: ordersTable.code_wilaya,
      montant: ordersTable.montant,
      remarque: ordersTable.remarque,
      stop_desk: ordersTable.stop_desk,
      type: ordersTable.type,
      statusId: ordersTable.statusId,
      borrowerId: ordersTable.borrowerId,
      provider: ordersTable.provider,
      reference: ordersTable.reference,
    })
    .from(ordersTable)
    .where(eq(ordersTable.id, orderId))
    .limit(1);

  if (!order) {
    throw new Error("Order not found");
  }

  const variant = {
    inventoryId: shoeInventory.id,
    shoeId: shoes.id,
    modelName: shoeModels.modelName,
    color: shoes.color,
    size: shoeInventory.size,
    quantity: shoeInventory.quantity,
    basePrice: shoeModels.basePrice,
    shoePriceOverride: shoes.priceOverride,
    sizePriceOverride: shoeInventory.priceOverride,
  };

  const [lineRows, stockRows] = await Promise.all([
    e
      .select({ ...variant, orderItemId: orderItems.id, lineQuantity: orderItems.quantity })
      .from(orderItems)
      .innerJoin(shoeInventory, eq(orderItems.shoeInventoryId, shoeInventory.id))
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
      .where(eq(orderItems.orderId, orderId)),
    e
      .select(variant)
      .from(shoeInventory)
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
      .where(gt(shoeInventory.quantity, 0))
      .orderBy(asc(shoeModels.modelName), asc(shoes.color), asc(shoeInventory.size)),
  ]);

  const lines = lineRows.map((r) => ({
    orderItemId: r.orderItemId,
    shoeInventoryId: r.inventoryId,
    shoeId: r.shoeId,
    modelName: r.modelName,
    color: r.color,
    size: r.size,
    quantity: r.lineQuantity,
    price: resolveProductPrice(r.basePrice, r.shoePriceOverride, r.sizePriceOverride),
  }));

  // Combine stock variants and currently ordered variants so existing sizes remain selectable
  const allVariants = [...stockRows];
  for (const line of lineRows) {
    if (!allVariants.some((v) => v.inventoryId === line.inventoryId)) {
      allVariants.push(line);
    }
  }

  const productsMap = new Map<string, EditOrderStart["products"][number]>();
  for (const r of allVariants) {
    let product = productsMap.get(r.shoeId);
    if (!product) {
      product = { shoeId: r.shoeId, label: `${r.modelName} ${r.color}`, sizes: [] };
      productsMap.set(r.shoeId, product);
    }
    if (!product.sizes.some((s) => s.inventoryId === r.inventoryId)) {
      product.sizes.push({
        inventoryId: r.inventoryId,
        size: r.size,
        quantity: r.quantity,
        price: resolveProductPrice(r.basePrice, r.shoePriceOverride, r.sizePriceOverride),
      });
    }
  }

  return {
    order,
    lines,
    products: Array.from(productsMap.values()),
  };
}

export type EditOrderResult =
  | { ok: true; orderId: string }
  | { ok: false; status: number; error: string };

export type EditOrderDeps = {
  /** Who to name on the Stock Movements; nobody when omitted. */
  actor?: Actor | null;
  provider?: DeliveryProvider;
  exec?: Executor;
};

function reject(status: number, error: string): EditOrderResult {
  return { ok: false, status, error };
}

export async function editOrder(
  draft: EditOrderDraft,
  deps: EditOrderDeps = {},
): Promise<EditOrderResult> {
  const {
    orderId,
    nom_client,
    telephone: rawTelephone,
    telephone_2: rawTelephone2,
    adresse,
    commune,
    code_wilaya,
    montant,
    remarque,
    stop_desk,
    selectedSizeShoeId,
  } = draft;

  if (!orderId) return reject(400, "Order ID is required.");
  if (!nom_client?.trim()) return reject(400, "Customer name is required.");
  if (!rawTelephone?.trim()) return reject(400, "Telephone is required.");
  if (!adresse?.trim()) return reject(400, "Address is required.");
  if (!commune?.trim()) return reject(400, "Commune is required.");
  if (!code_wilaya?.trim()) return reject(400, "Code wilaya is required.");
  if (montant === undefined || montant === null || montant.trim() === "") {
    return reject(400, "Montant is required.");
  }
  if (isNaN(stop_desk) || (stop_desk !== 0 && stop_desk !== 1)) {
    return reject(400, "Stop desk must be 0 (home) or 1 (desk).");
  }

  const telephone = canonicalPhone(rawTelephone) ?? rawTelephone;
  const telephone_2 = rawTelephone2
    ? (canonicalPhone(rawTelephone2) ?? rawTelephone2)
    : rawTelephone2;

  const readExec = (deps.exec ?? db) as typeof db;

  const [order] = await readExec
    .select({
      id: ordersTable.id,
      provider: ordersTable.provider,
      borrowerId: ordersTable.borrowerId,
      type: ordersTable.type,
      statusId: ordersTable.statusId,
      source: ordersTable.source,
      reference: ordersTable.reference,
    })
    .from(ordersTable)
    .where(eq(ordersTable.id, orderId))
    .limit(1);

  if (!order) {
    return reject(404, "Order not found.");
  }

  if (order.statusId !== READY_TO_SHIP_STATUS_ID) {
    return reject(400, "Order can only be edited while it is ready to ship.");
  }

  const existingLines = await readExec
    .select({
      id: orderItems.id,
      shoeInventoryId: orderItems.shoeInventoryId,
      quantity: orderItems.quantity,
      soldCost: orderItems.soldCost,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  const itemsModified = selectedSizeShoeId !== undefined;

  // Protect Échanges and Borrower-placed orders from line-item alterations
  if (itemsModified && (order.type === ECHANGE_TYPE || order.borrowerId !== null)) {
    return reject(
      400,
      "Line items cannot be modified for Échanges or borrower-placed orders.",
    );
  }

  let oldItems: { inventoryId: string; quantity: number }[] = [];
  let newItems: { inventoryId: string; quantity: number }[] = [];
  let finalProduit = draft.produit?.trim() || order.reference || "";

  if (itemsModified) {
    if (selectedSizeShoeId.length === 0) {
      return reject(400, "An order must contain at least one item.");
    }

    oldItems = existingLines.map((l) => ({
      inventoryId: l.shoeInventoryId,
      quantity: l.quantity,
    }));

    const countsByInventoryId = new Map<string, number>();
    for (const id of selectedSizeShoeId) {
      countsByInventoryId.set(id, (countsByInventoryId.get(id) ?? 0) + 1);
    }
    newItems = Array.from(countsByInventoryId, ([inventoryId, quantity]) => ({
      inventoryId,
      quantity,
    }));

    // Stock verification: net increase for any variant must not exceed available physical quantity
    const oldQtyMap = new Map(oldItems.map((i) => [i.inventoryId, i.quantity]));
    const stockRows = await readExec
      .select({ id: shoeInventory.id, quantity: shoeInventory.quantity })
      .from(shoeInventory)
      .where(
        inArray(
          shoeInventory.id,
          newItems.map((i) => i.inventoryId),
        ),
      );
    const availableMap = new Map(stockRows.map((r) => [r.id, r.quantity]));

    for (const item of newItems) {
      const currentlyHeldByOrder = oldQtyMap.get(item.inventoryId) ?? 0;
      const netNeeded = item.quantity - currentlyHeldByOrder;
      const available = availableMap.get(item.inventoryId) ?? 0;
      if (netNeeded > 0 && available < netNeeded) {
        return reject(400, "Insufficient stock for one or more selected items.");
      }
    }

    if (!draft.produit?.trim()) {
      // Build a descriptive label from the new items
      const variantDetails = await readExec
        .select({
          id: shoeInventory.id,
          size: shoeInventory.size,
          color: shoes.color,
          modelName: shoeModels.modelName,
        })
        .from(shoeInventory)
        .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
        .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
        .where(
          inArray(
            shoeInventory.id,
            newItems.map((i) => i.inventoryId),
          ),
        );
      const detailMap = new Map(variantDetails.map((v) => [v.id, v]));
      const parts = newItems.map((item) => {
        const d = detailMap.get(item.inventoryId);
        const name = d ? `${d.modelName} ${d.color} ${d.size}` : "Shoe";
        return item.quantity > 1 ? `${name} x${item.quantity}` : name;
      });
      finalProduit = `${selectedSizeShoeId.length} chaussures ${parts.join(", ")} ${order.source || "i"}`.slice(
        0,
        255,
      );
    }
  }

  // Reach the courier provider
  const provider = deps.provider ?? getProvider(order.provider);
  if (provider.updateOrder) {
    try {
      await provider.updateOrder({
        tracking: orderId,
        nom_client,
        telephone,
        telephone_2,
        adresse,
        commune,
        code_wilaya,
        montant,
        remarque,
        produit: finalProduit,
        type: order.type,
        stop_desk,
      });
    } catch (providerError) {
      return reject(502, `Failed to update courier parcel: ${(providerError as Error).message}`);
    }
  }

  // Persist locally
  async function persist(exec: Executor) {
    const e = exec as typeof db;

    await e
      .update(ordersTable)
      .set({
        nom_client,
        telephone,
        telephone_2,
        adresse,
        commune,
        code_wilaya,
        montant,
        remarque,
        stop_desk,
        reference: finalProduit,
      })
      .where(eq(ordersTable.id, orderId));

    if (itemsModified) {
      // 1. Return old items to stock
      if (oldItems.length > 0) {
        await applyMovement(
          {
            reason: "cancel",
            actor: deps.actor ?? null,
            items: oldItems,
            orderId,
          },
          exec,
        );
      }

      // 2. Remove old line items and insert new ones. A size left on the
      // order at the same quantity keeps the Sold Cost it was sold at; a line
      // the edit adds or changes freezes the Cost as it stands now.
      const untouched = new Map(
        existingLines.map((l) => [`${l.shoeInventoryId}|${l.quantity}`, l.soldCost]),
      );
      const costs = await costsOf(
        newItems.map((item) => item.inventoryId),
        exec,
      );
      await e.delete(orderItems).where(eq(orderItems.orderId, orderId));
      await e.insert(orderItems).values(
        newItems.map((item) => {
          const key = `${item.inventoryId}|${item.quantity}`;
          return {
            orderId,
            shoeInventoryId: item.inventoryId,
            quantity: item.quantity,
            soldCost: untouched.has(key)
              ? untouched.get(key)!
              : (costs.get(item.inventoryId) ?? null),
          };
        }),
      );

      // 3. Deduct new items from stock
      await applyMovement(
        {
          reason: "sale",
          actor: deps.actor ?? null,
          items: newItems,
          orderId,
        },
        exec,
      );
    }
  }

  try {
    if (deps.exec) {
      await persist(deps.exec);
    } else {
      await txClient().transaction((tx) => persist(tx));
    }
    return { ok: true, orderId };
  } catch (err) {
    return reject(500, `Database error updating order: ${(err as Error).message}`);
  }
}

import { getListedKinds } from "@/lib/storefront/products";
import type { Kind } from "@/lib/catalog/kinds";

/**
 * The Catalogs the header and footer link to. The navigation is on every
 * storefront page, so a failed read falls back to the Shoes link rather than
 * taking the page down with it.
 */
export async function getNavKinds(): Promise<Kind[]> {
  try {
    return await getListedKinds();
  } catch (error) {
    console.error("Could not read which Catalogs have a Listed Product", error);
    return ["shoes"];
  }
}

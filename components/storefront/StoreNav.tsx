import StoreHeader from "@/components/storefront/StoreHeader";
import { getNavKinds } from "@/lib/storefront/navKinds";

/**
 * The header with the Catalogs it may link to. A component of its own so the
 * read runs alongside the page's, not ahead of it.
 */
export default async function StoreNav() {
  return <StoreHeader kinds={await getNavKinds()} />;
}

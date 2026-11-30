import CatalogPage, { catalogMetadata } from "@/components/storefront/CatalogPage";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ lng: string }> };

export async function generateMetadata({ params }: Props) {
  return catalogMetadata((await params).lng, "shoes");
}

export default async function ProductsPage({ params }: Props) {
  return <CatalogPage lng={(await params).lng} kind="shoes" />;
}

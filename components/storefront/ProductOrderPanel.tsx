"use client";

import { useRef, useState } from "react";
import SizeSelector from "@/components/storefront/SizeSelector";
import OrderForm from "@/components/storefront/OrderForm";
import { oneSizeOf } from "@/lib/storefront/catalogs";
import type { SizeScale } from "@/lib/catalog/kinds";

type SizeOption = {
  inventoryId: string;
  size: string;
  quantity: number;
  resolvedPrice: number;
};

export default function ProductOrderPanel({
  shoeId,
  modelName,
  color,
  sizeScale,
  sizes,
  price,
  compareAtPrice,
}: {
  shoeId: string;
  modelName: string;
  color: string;
  sizeScale: SizeScale;
  sizes: SizeOption[];
  price: number;
  compareAtPrice: number | null;
}) {
  const [pickedSize, setPickedSize] = useState<SizeOption | null>(null);
  // One Size has no size step: the storefront picks it for the customer.
  const oneSize = sizeScale === "one-size";
  const selectedSize = oneSize ? (oneSizeOf(sizes) ?? null) : pickedSize;
  const sizeSelectorRef = useRef<HTMLDivElement>(null);

  const scrollToSizeSelector = () => {
    sizeSelectorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="flex flex-col gap-5">
      {!oneSize && (
        <div ref={sizeSelectorRef}>
          <SizeSelector
            sizeScale={sizeScale}
            sizes={sizes}
            selectedInventoryId={selectedSize?.inventoryId ?? null}
            onSelect={setPickedSize}
            headlinePrice={price}
            compareAtPrice={compareAtPrice}
          />
        </div>
      )}

      <div className="border-t border-(--sf-line) pt-5">
        <OrderForm
          shoeId={shoeId}
          modelName={modelName}
          color={color}
          sizeScale={sizeScale}
          selectedSize={selectedSize}
          headlinePrice={price}
          onMissingSize={scrollToSizeSelector}
        />
      </div>
    </div>
  );
}

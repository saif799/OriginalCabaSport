// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ProductOrderPanel from "@/components/storefront/ProductOrderPanel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

// A translation renders as its key, with the context that picked the wording.
const key = (name: string, opts?: { context?: string }) =>
  opts?.context ? `${name}_${opts.context}` : name;
vi.mock("@/app/i18n/client", () => ({
  useT: () => ({ t: key }),
  useLocalePath: () => (path: string) => `/fr${path}`,
  Trans: ({ i18nKey, context }: { i18nKey: string; context?: string }) => (
    <span>{key(i18nKey, { context })}</span>
  ),
}));

vi.mock("@/lib/delivery/useDeliveryCoverage", () => ({
  useDeliveryCoverage: () => ({
    wilayas: [],
    communeNames: [],
    fee: 0,
    hasTarif: false,
    homeFee: 0,
    deskFee: 0,
    modeAvailable: () => false,
    wilayaSupports: () => false,
  }),
}));

afterEach(cleanup);

const oneSize = (quantity: number) => [
  { inventoryId: "inv-1", size: "One Size", quantity, resolvedPrice: 3500 },
];

function panel(props: Partial<React.ComponentProps<typeof ProductOrderPanel>>) {
  return render(
    <ProductOrderPanel
      shoeId="cap-1"
      modelName="Jordan Cap"
      color="Black"
      sizeScale="one-size"
      sizes={oneSize(2)}
      price={3500}
      compareAtPrice={null}
      {...props}
    />,
  );
}

const whatsappText = () =>
  new URL(
    screen.getByRole("link", { name: "cta.whatsapp" }).getAttribute("href")!,
  ).searchParams.get("text");

describe("ordering a One Size Product", () => {
  it("has no size step: the form is ready to order at once", () => {
    panel({});

    expect(screen.queryByText("size.heading_taille")).toBeNull();
    expect(screen.queryByText("One Size")).toBeNull();
    // No wilaya yet, so no fee: the CTA shows the price "+ delivery", never
    // the bare price as if it were the total.
    expect(
      screen.getByRole("button", { name: "cta.orderBeforeFee" }),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "cta.orderShort" })).toBeDefined();
  });

  it("names no size on the sticky bar or in the WhatsApp message", () => {
    panel({});

    expect(screen.queryByText(/sticky\.(noS|s)ize/)).toBeNull();
    expect(whatsappText()).toBe("whatsappMessage.withoutSize");
  });

  it("says it is sold out, and cannot be ordered, when the one size is", () => {
    panel({ sizes: oneSize(0) });

    const buttons = screen.getAllByRole("button", { name: "cta.soldOut" });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toHaveProperty("disabled", true);
  });
});

describe("ordering a sized Product", () => {
  const letters = [{ inventoryId: "inv-m", size: "M", quantity: 2, resolvedPrice: 3500 }];

  it("asks for a taille on any scale but Shoe EU", () => {
    panel({ sizeScale: "letters", sizes: letters });

    expect(screen.getByText("size.heading_taille")).toBeDefined();
    expect(screen.getByRole("button", { name: "cta.chooseSize_taille" })).toBeDefined();
    expect(screen.getByText(/sticky\.noSize_taille/)).toBeDefined();
  });

  it("keeps asking for a pointure on shoes", () => {
    panel({
      sizeScale: "shoe-eu",
      sizes: [{ ...letters[0], size: "42" }],
    });

    expect(screen.getByText("size.heading")).toBeDefined();
    expect(screen.getByRole("button", { name: "cta.chooseSize" })).toBeDefined();
  });
});

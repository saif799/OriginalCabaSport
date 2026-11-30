// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ProductsBrowser from "@/components/storefront/ProductsBrowser";
import type { StorefrontProduct } from "@/lib/storefront/products";

// Like Next's own hook, the same object until the URL changes.
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
  usePathname: () => "/fr/products",
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/app/i18n/client", () => ({
  useT: () => ({ t: (key: string) => key }),
  useLocalePath: () => (path: string) => `/fr${path}`,
}));

function shoe(modelName: string, size: string): StorefrontProduct {
  return {
    shoeId: modelName,
    modelId: modelName,
    modelName,
    color: "Black",
    kind: "shoes",
    sizeScale: "shoe-eu",
    price: 20000,
    compareAtPrice: null,
    minPrice: 20000,
    primaryImageUrl: null,
    primaryImageAlt: null,
    sizes: [{ inventoryId: `${modelName}-${size}`, size, quantity: 1, resolvedPrice: 20000 }],
    newestAt: "2026-01-01",
  };
}

const products = [shoe("Kai 2", "42"), shoe("Aja Two", "38")];

const browser = () => (
  <ProductsBrowser
    kind="shoes"
    initialProducts={products}
    models={["Aja Two", "Kai 2"]}
    otherCatalogs={[]}
  />
);

/** What the header's search does to an already open Catalog: only the URL moves. */
function navigate(view: ReturnType<typeof render>, query: string) {
  window.history.pushState(null, "", `/fr/products${query}`);
  searchParams = new URLSearchParams(query);
  view.rerender(browser());
}

function open(query = "") {
  window.history.replaceState(null, "", `/fr/products${query}`);
  searchParams = new URLSearchParams(query);
  return render(browser());
}

/** The Models on the cards — the only links on a Catalog with no other matches. */
const shown = () =>
  screen.queryAllByRole("link").map((card) => card.querySelector("h3")?.textContent);
const searchBox = () => screen.getByRole("textbox", { name: "search.label" }) as HTMLInputElement;

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

describe("a Catalog whose URL changes while it is open", () => {
  it("searches for what the new URL asks, each time", () => {
    const view = open("?ProductName=kai");
    navigate(view, "?ProductName=aja");

    expect(shown()).toEqual(["Aja Two"]);
    expect(searchBox().value).toBe("aja");

    navigate(view, "?ProductName=kai");
    expect(shown()).toEqual(["Kai 2"]);
  });

  it("drops the filters the new URL does not carry", () => {
    const view = open("?sizes=42");
    navigate(view, "?ProductName=aja");

    expect(shown()).toEqual(["Aja Two"]);
  });

  it("keeps what the shopper typed when the router is a keystroke behind", () => {
    const view = open();
    fireEvent.change(searchBox(), { target: { value: "k" } });
    fireEvent.change(searchBox(), { target: { value: "aj" } });
    // The router reporting the first keystroke, after the second landed.
    searchParams = new URLSearchParams("?ProductName=k");
    view.rerender(browser());

    expect(searchBox().value).toBe("aj");
    expect(shown()).toEqual(["Aja Two"]);
  });
});

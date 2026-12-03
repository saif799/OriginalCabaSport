// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TillScreen } from "@/components/admin/till/TillScreen";
import type { TillColour } from "@/lib/till/lookup";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));
vi.mock("@/components/customers/CustomerPicker", () => ({
  CustomerPicker: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">picker</div> : null,
}));

const cap: TillColour = {
  id: "shoe-cap",
  modelName: "Cap",
  color: "Black",
  kind: "accessories",
  sizeScale: "one-size",
  productCode: 111111,
  archived: false,
  price: 2000,
  otherColours: [],
  sizes: [{ inventoryId: "inv-cap", size: "One Size", quantity: 5, price: 2000, ownPrice: false }],
};

const shoe: TillColour = {
  id: "shoe-af1",
  modelName: "Air Force 1",
  color: "White",
  kind: "shoes",
  sizeScale: "shoe-eu",
  productCode: 222222,
  archived: false,
  price: 5000,
  otherColours: [{ id: "shoe-af1-black", color: "Black", productCode: 333333 }],
  sizes: [
    { inventoryId: "inv-40", size: "40", quantity: 2, price: 5000, ownPrice: false },
    { inventoryId: "inv-41", size: "41", quantity: 0, price: 5000, ownPrice: false },
  ],
};

let sales: unknown[];

// Confirm is twice in the DOM: the side panel's, and the phone bar's (CSS
// shows one; jsdom applies none). They run the same action.
beforeEach(() => {
  sales = [];
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status });
      if (url.startsWith("/api/till/products?code=")) {
        const code = url.split("=")[1];
        const found = [cap, shoe].find((c) => String(c.productCode) === code);
        return json({ colours: found ? [found] : [] });
      }
      if (url === "/api/till/paused") return json({ baskets: [] });
      if (url === "/api/till/sales/today") return json({ sales: [] });
      if (url === "/api/till/sales" && init?.method === "POST") {
        sales.push(JSON.parse(String(init.body)));
        return json({
          ok: true,
          replay: false,
          sale: { id: "x", saleNumber: 7, shopDay: "2026-11-30", total: 2000, cash: 2000, creditPart: 0 },
          oversold: [],
        });
      }
      return json({}, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function scan(code: string) {
  const box = screen.getByLabelText("Scan or search");
  fireEvent.change(box, { target: { value: code } });
  fireEvent.keyDown(box, { key: "Enter" });
}

const renderTill = () => render(<TillScreen sellerName="Amine" today="2026-11-30" />);

describe("the Till screen", () => {
  it("shows who is selling and the shop day, with the header buttons that have a screen", async () => {
    renderTill();
    expect(screen.getByText("Amine")).toBeTruthy();
    expect(screen.getByText(/30\/11\/2026/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Free line/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Paused\s*0/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Today's sales\s*0/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Repayment/ })).toBeTruthy();
    // Their work is not built yet: no button leads nowhere.
    for (const absent of [/Cash closing/, /Labels/]) {
      expect(screen.queryByRole("button", { name: absent })).toBeNull();
    }
  });

  it("puts a scanned One Size item straight into the Basket, and confirms it as the draft the server expects", async () => {
    renderTill();
    await scan("111111");
    expect(await screen.findByLabelText(/Price of Cap/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: /Confirm/ })[0]);
    await waitFor(() => expect(sales).toHaveLength(1));
    expect(sales[0]).toMatchObject({
      lines: [
        { inventoryId: "inv-cap", quantity: 1, chargedPrice: null, shownListPrice: 2000 },
      ],
      basketDiscount: 0,
      cash: 2000,
      creditPart: 0,
      customerId: null,
    });
    expect(await screen.findByText("Sale 7")).toBeTruthy();
    expect(screen.getByText("of 30/11/2026")).toBeTruthy();
  });

  it("asks a size for a colour with several, and the same size twice is one line ×2", async () => {
    renderTill();
    // The Cockpit asks in its own panel, not a pop-up: tap the size there...
    await scan("222222");
    expect(await screen.findByText(/Which size\?/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^40/ }));
    await waitFor(() => expect(screen.queryByText(/Which size\?/)).toBeNull());

    // ...or type it in the scan box and press Enter.
    await scan("222222");
    await screen.findByText(/Which size\?/);
    await scan("40");
    await waitFor(() => expect(screen.queryByText(/Which size\?/)).toBeNull());

    expect(screen.getAllByText("Air Force 1").length).toBeGreaterThan(0);
    expect(
      (screen.getByLabelText(/Quantity of Air Force 1/) as HTMLInputElement).value,
    ).toBe("2");
  });

  it("works the discount out from a Total to ask", async () => {
    renderTill();
    await scan("111111");
    await screen.findByLabelText(/Price of Cap/);
    fireEvent.change(screen.getByLabelText("Total to ask"), { target: { value: "1500" } });
    expect(await screen.findByText(/^−500/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: /Confirm/ })[0]);
    await waitFor(() => expect(sales).toHaveLength(1));
    expect(sales[0]).toMatchObject({ basketDiscount: 500, cash: 1500, creditPart: 0 });
  });

  it("F1 charges a price still being typed, not the one from before the keystroke", async () => {
    renderTill();
    await scan("111111");
    await screen.findByLabelText(/Price of Cap/);

    const price = screen.getByLabelText(/Price of Cap/) as HTMLInputElement;
    price.focus();
    fireEvent.change(price, { target: { value: "1500" } });
    // No blur and no Enter: the seller goes straight to F1.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "F1", bubbles: true, cancelable: true }));

    await waitFor(() => expect(sales).toHaveLength(1));
    expect(sales[0]).toMatchObject({
      lines: [{ inventoryId: "inv-cap", chargedPrice: 1500 }],
      cash: 1500,
    });
  });

  it("holds Confirm back with the problem listed when credit has no Customer", async () => {
    renderTill();
    await scan("111111");
    await screen.findByLabelText(/Price of Cap/);
    fireEvent.click(screen.getByRole("radio", { name: /Credit/ }));
    // On Confirm itself (once per Confirm: see the note above beforeEach).
    expect((await screen.findAllByText(/Credit needs a Customer/)).length).toBeGreaterThan(0);
    expect(screen.getByText("needed for credit")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: /Confirm/ })[0]);
    expect(sales).toHaveLength(0);
  });

  it("buzzes and keeps a message for a code that finds nothing, offering a way forward", async () => {
    renderTill();
    await scan("999999");
    expect(await screen.findByText(/No item has the code 999999/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Find it by name" })).toBeTruthy();
    // One in the header, one offered by the failed scan.
    expect(screen.getAllByRole("button", { name: /^Free line$/ })).toHaveLength(2);
  });

  it("stops F1 and F3 from reaching the browser, and F1 confirms", async () => {
    renderTill();
    await scan("111111");
    await screen.findByLabelText(/Price of Cap/);

    const f3 = new KeyboardEvent("keydown", { key: "F3", bubbles: true, cancelable: true });
    window.dispatchEvent(f3);
    expect(f3.defaultPrevented).toBe(true);

    const f1 = new KeyboardEvent("keydown", { key: "F1", bubbles: true, cancelable: true });
    window.dispatchEvent(f1);
    expect(f1.defaultPrevented).toBe(true);
    await waitFor(() => expect(sales).toHaveLength(1));
  });
});

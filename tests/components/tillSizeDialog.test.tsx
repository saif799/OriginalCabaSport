// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SizeDialog } from "@/components/admin/till/SizeDialog";
import type { TillColour } from "@/lib/till/lookup";

const colour: TillColour = {
  id: "shoe-1",
  modelName: "Air Force 1",
  color: "White",
  kind: "shoes",
  sizeScale: "shoe-eu",
  productCode: 123456,
  archived: false,
  price: 5000,
  otherColours: [],
  sizes: [
    { inventoryId: "a", size: "40", quantity: 2, price: 5000, ownPrice: false },
    { inventoryId: "b", size: "41", quantity: 0, price: 5500, ownPrice: true },
  ],
};

beforeEach(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

describe("the Till's size pop-up", () => {
  it("opens with no button focused, so the scanner's trailing Enter picks nothing", async () => {
    const onPick = vi.fn();
    render(<SizeDialog colour={colour} onPick={onPick} onClose={vi.fn()} />);

    // Focus lands in the typing box, where an empty Enter does nothing.
    const typing = await screen.findByLabelText("Type the size");
    await waitFor(() => expect(document.activeElement).toBe(typing));
    expect(document.activeElement?.tagName).not.toBe("BUTTON");

    // The scanner's Enter, straight after the pop-up opened.
    fireEvent.keyDown(document.activeElement!, { key: "Enter", code: "Enter" });
    fireEvent.keyUp(document.activeElement!, { key: "Enter", code: "Enter" });
    expect(onPick).not.toHaveBeenCalled();
  });

  it("shows each size's count, marks a size at 0, and still lets it be tapped", async () => {
    const onPick = vi.fn();
    render(<SizeDialog colour={colour} onPick={onPick} onClose={vi.fn()} />);

    expect(await screen.findByText("2 in shop")).toBeTruthy();
    expect(screen.getByText("0 in shop")).toBeTruthy();
    // A size with a price of its own shows it; one without shows none.
    expect(screen.getByText(/5,500/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /41/ }));
    expect(onPick).toHaveBeenCalledWith(colour.sizes[1]);
  });

  it("picks a typed size on Enter, and hands six digits on as a new scan", async () => {
    const onPick = vi.fn();
    const onScan = vi.fn();
    render(<SizeDialog colour={colour} onPick={onPick} onClose={vi.fn()} onScan={onScan} />);
    const typing = await screen.findByLabelText("Type the size");

    fireEvent.change(typing, { target: { value: "41" } });
    fireEvent.submit(typing.closest("form")!);
    expect(onPick).toHaveBeenCalledWith(colour.sizes[1]);

    fireEvent.change(typing, { target: { value: "123456" } });
    fireEvent.submit(typing.closest("form")!);
    expect(onScan).toHaveBeenCalledWith("123456");
  });

  it("renders nothing while there is no colour", () => {
    render(<SizeDialog colour={null} onPick={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

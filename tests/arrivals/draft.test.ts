import { describe, expect, it } from "vitest";
import { parseDraft } from "@/lib/arrivals/form";

const line = {
  key: "shoe:abc",
  mode: "existing",
  modelId: "m1",
  modelName: "Air Force 1",
  color: "Black",
  shoeId: "abc",
  sizes: [{ size: "42", quantity: 2 }],
};

describe("parseDraft", () => {
  it("reads back when the draft was written", () => {
    const draft = parseDraft(
      JSON.stringify({ cart: [line], reference: "R1", note: "", savedAt: 1764851100000 }),
    );
    expect(draft?.savedAt).toBe(1764851100000);
    expect(draft?.cart).toHaveLength(1);
  });

  it("still restores a draft from before the time was kept", () => {
    const draft = parseDraft(
      JSON.stringify({ cart: [line], reference: "R1", note: "n" }),
    );
    expect(draft?.savedAt).toBeNull();
    expect(draft?.cart[0].color).toBe("Black");
    expect(draft?.reference).toBe("R1");
  });

  it("drops a savedAt that is not a number", () => {
    const draft = parseDraft(
      JSON.stringify({ cart: [line], reference: "", note: "", savedAt: "yesterday" }),
    );
    expect(draft?.savedAt).toBeNull();
  });

  it("keeps the archived flag of an existing colour and nothing else", () => {
    const draft = parseDraft(
      JSON.stringify({ cart: [{ ...line, archived: true }], reference: "", note: "" }),
    );
    expect(draft?.cart[0].archived).toBe(true);
    const plain = parseDraft(
      JSON.stringify({ cart: [{ ...line, archived: "yes" }], reference: "", note: "" }),
    );
    expect(plain?.cart[0]).not.toHaveProperty("archived");
  });

  it("drops sizes that are not whole positive counts", () => {
    const draft = parseDraft(
      JSON.stringify({
        cart: [{ ...line, sizes: [{ size: "41", quantity: 2.5 }, { size: "42", quantity: 1 }] }],
        reference: "",
        note: "",
      }),
    );
    expect(draft?.cart[0].sizes).toEqual([{ size: "42", quantity: 1 }]);
  });
});

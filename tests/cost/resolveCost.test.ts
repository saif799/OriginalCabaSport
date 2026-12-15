import { describe, expect, it } from "vitest";
import { resolveCost } from "@/lib/helpers";
import { canSeeCost } from "@/lib/auth/pages";

/** Cost resolves like price (ADR-0002, ADR-0017): size, colour, Model, first set wins. */
describe("resolveCost", () => {
  it("takes the size's own Cost over the colour's and the Model's", () => {
    expect(resolveCost(5000, 6000, 7000)).toBe(7000);
  });

  it("falls back to the colour's, then the Model's", () => {
    expect(resolveCost(5000, 6000, null)).toBe(6000);
    expect(resolveCost(5000, null, undefined)).toBe(5000);
  });

  it("is no cost (null, never 0) when no level has one", () => {
    expect(resolveCost(null, null, null)).toBeNull();
  });
});

/** Who sees Cost (ADR-0015 note): no switch of its own. */
describe("canSeeCost", () => {
  const owner = { kind: "owner" } as const;
  const employee = { kind: "employee", employeeId: "e1" } as const;

  it("lets the Owner see it by password and by PIN", () => {
    expect(canSeeCost({ actor: owner, access: "all" })).toBe(true);
    expect(canSeeCost({ actor: owner, access: ["till"] })).toBe(true);
  });

  it("lets an Employee holding Products, Add Stock or Arrivages see it", () => {
    expect(canSeeCost({ actor: employee, access: ["till", "products"] })).toBe(true);
    expect(canSeeCost({ actor: employee, access: ["add-stock"] })).toBe(true);
    expect(canSeeCost({ actor: employee, access: ["till", "arrivals"] })).toBe(true);
  });

  it("hides it from an Employee holding none of those three", () => {
    expect(canSeeCost({ actor: employee, access: ["till"] })).toBe(false);
    expect(canSeeCost({ actor: employee, access: ["till", "orders", "customers"] })).toBe(false);
  });
});

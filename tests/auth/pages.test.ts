import { describe, expect, it } from "vitest";
import {
  GRANTABLE_PAGES,
  NEW_EMPLOYEE_ACCESS,
  OWNER_PIN_ACCESS,
  canOpen,
  employeeAccess,
  landingPath,
  pagesForApi,
  pagesForPath,
} from "@/lib/auth/pages";

/**
 * The map that ties every dashboard page and API request to the Page Access
 * that opens it (ADR-0015). Anything it does not name belongs to the Owner.
 */

describe("pagesForPath", () => {
  it("ties a page and its sub-routes to one switch", () => {
    expect(pagesForPath("/admin")).toEqual(["home"]);
    expect(pagesForPath("/admin/orders")).toEqual(["orders"]);
    expect(pagesForPath("/admin/products/AF1/edit")).toEqual(["products"]);
    expect(pagesForPath("/admin/borrowers/abc")).toEqual(["borrowers"]);
    expect(pagesForPath("/admin/add-shoes")).toEqual(["add-stock"]);
  });

  it("ties the Customers page and a Customer's own page to one switch", () => {
    expect(pagesForPath("/admin/customers")).toEqual(["customers"]);
    expect(pagesForPath("/admin/customers/abc")).toEqual(["customers"]);
    expect(pagesForPath("/admin/customers-export")).toEqual([]);
  });

  it("puts Customers in the grantable pages, right after Orders", () => {
    const keys: string[] = GRANTABLE_PAGES.map((page) => page.key);
    expect(keys.indexOf("customers")).toBe(keys.indexOf("orders") + 1);
    expect(employeeAccess(["customers"])).toEqual(["customers"]);
  });

  it("leaves Settings, Analytics and any unknown page to the Owner", () => {
    expect(pagesForPath("/admin/settings")).toEqual([]);
    expect(pagesForPath("/admin/analytics/compare")).toEqual([]);
    expect(pagesForPath("/admin/something-new")).toEqual([]);
    // A prefix is not a sub-route.
    expect(pagesForPath("/admin/orders-export")).toEqual([]);
  });
});

describe("the Till", () => {
  it("is a grantable page, first, so whoever holds it lands on it", () => {
    expect(GRANTABLE_PAGES[0]).toMatchObject({ key: "till", href: "/admin/till" });
    expect(pagesForPath("/admin/till")).toEqual(["till"]);
    expect(landingPath(["till"], null)).toBe("/admin/till");
    expect(landingPath(["till", "orders"], null)).toBe("/admin/till");
    expect(landingPath(["orders"], null)).toBe("/admin/orders");
  });

  it("opens to the Owner's PIN, and to the Owner's password", () => {
    expect(canOpen(OWNER_PIN_ACCESS, pagesForPath("/admin/till"))).toBe(true);
    expect(canOpen(OWNER_PIN_ACCESS, pagesForPath("/admin/orders"))).toBe(false);
    expect(canOpen("all", pagesForPath("/admin/till"))).toBe(true);
  });

  it("brings the Labels page with it, with no tick of its own", () => {
    expect(pagesForPath("/admin/till/labels")).toEqual(["till"]);
    expect(GRANTABLE_PAGES.map((page) => page.key)).not.toContain("labels");
    expect(canOpen(OWNER_PIN_ACCESS, pagesForPath("/admin/till/labels"))).toBe(true);
    expect(canOpen(OWNER_PIN_ACCESS, pagesForApi("/api/till/labels", "POST"))).toBe(true);
    expect(canOpen(["arrivals"], pagesForApi("/api/till/labels", "POST"))).toBe(false);
    expect(pagesForApi("/api/till/labels", "GET")).toEqual([]);
  });

  it("is what a new Employee starts with", () => {
    expect(NEW_EMPLOYEE_ACCESS).toEqual(["till"]);
  });

  it("maps every request the Till screen makes to the Till, by method", () => {
    const requests: [string, string][] = [
      ["/api/till/products", "GET"],
      ["/api/till/sales", "POST"],
      ["/api/till/sales/today", "GET"],
      ["/api/till/sales/abc/void", "POST"],
      ["/api/till/paused", "GET"],
      ["/api/till/paused", "POST"],
      ["/api/till/paused/abc", "DELETE"],
      ["/api/till/paused/abc/resume", "POST"],
      ["/api/till/labels", "POST"],
    ];
    for (const [path, method] of requests) {
      expect(pagesForApi(path, method), `${method} ${path}`).toEqual(["till"]);
    }
    expect(pagesForApi("/api/till/sales/abc/void", "DELETE")).toEqual([]);
    expect(canOpen(["orders", "home"], pagesForApi("/api/till/sales", "POST"))).toBe(false);
  });

  it("no longer has a one-click store sale route", () => {
    expect(pagesForApi("/api/store-sales", "POST")).toEqual([]);
    expect(pagesForApi("/api/store-sales", "DELETE")).toEqual([]);
  });
});

describe("pagesForApi", () => {
  it("goes by method as well as path", () => {
    expect(pagesForApi("/api/till/sales", "POST")).toEqual(["till"]);
    expect(pagesForApi("/api/till/sales", "GET")).toEqual([]);
    expect(pagesForApi("/api/order", "DELETE")).toEqual(["orders"]);
    expect(pagesForApi("/api/order", "POST")).toEqual(["home", "borrowers"]);
    expect(pagesForApi("/api/order", "GET")).toEqual([]);
  });

  it("opens a request two pages share to either of them", () => {
    expect(pagesForApi("/api/r2/upload", "POST")).toEqual([
      "products",
      "collections",
    ]);
    expect(pagesForApi("/api/borrowers", "GET")).toEqual(["home", "rebalance"]);
  });

  it("opens the three Customer requests to the Till or Customers, and no other page", () => {
    expect(pagesForApi("/api/customers", "GET")).toEqual(["till", "customers"]);
    expect(pagesForApi("/api/customers", "POST")).toEqual(["till", "customers"]);
    expect(pagesForApi("/api/customers/abc", "PATCH")).toEqual([
      "till",
      "customers",
    ]);
    expect(pagesForApi("/api/customers", "DELETE")).toEqual([]);
    expect(pagesForApi("/api/customers/abc", "DELETE")).toEqual([]);
    expect(canOpen(["till"], pagesForApi("/api/customers", "GET"))).toBe(true);
    expect(canOpen(["customers"], pagesForApi("/api/customers", "POST"))).toBe(
      true,
    );
    expect(
      canOpen(["orders", "home"], pagesForApi("/api/customers", "GET")),
    ).toBe(false);
  });

  it("opens a Customer's own read to the Till or Customers", () => {
    expect(pagesForApi("/api/customers/abc", "GET")).toEqual(["till", "customers"]);
  });

  it("opens taking a Repayment to the Till and no other page", () => {
    expect(pagesForApi("/api/customers/abc/repayments", "POST")).toEqual(["till"]);
    expect(pagesForApi("/api/customers/abc/repayments", "GET")).toEqual([]);
    expect(
      canOpen(["customers"], pagesForApi("/api/customers/abc/repayments", "POST")),
    ).toBe(false);
    expect(
      canOpen(OWNER_PIN_ACCESS, pagesForApi("/api/customers/abc/repayments", "POST")),
    ).toBe(true);
  });

  it("leaves voiding a Repayment to the Owner's password alone", () => {
    expect(pagesForApi("/api/repayments/abc/void", "POST")).toEqual([]);
    expect(canOpen(OWNER_PIN_ACCESS, pagesForApi("/api/repayments/abc/void", "POST"))).toBe(
      false,
    );
    expect(
      canOpen(["till", "customers"], pagesForApi("/api/repayments/abc/void", "POST")),
    ).toBe(false);
    expect(canOpen("all", pagesForApi("/api/repayments/abc/void", "POST"))).toBe(true);
  });

  it("matches a dynamic segment, and only one", () => {
    expect(pagesForApi("/api/admin/orders/DHD-1/edit", "PATCH")).toEqual(["orders"]);
    expect(pagesForApi("/api/borrowers/abc", "DELETE")).toEqual(["borrowers"]);
    expect(pagesForApi("/api/borrowers/abc/more", "DELETE")).toEqual([]);
  });

  it("leaves settings, employees and anything unmapped to the Owner", () => {
    expect(pagesForApi("/api/settings/sync/dhd", "POST")).toEqual([]);
    expect(pagesForApi("/api/admin/employees", "POST")).toEqual([]);
    expect(pagesForApi("/api/admin/owner-pin", "PUT")).toEqual([]);
    expect(pagesForApi("/api/something-added-later", "GET")).toEqual([]);
    expect(pagesForApi("/api/models", "DELETE")).toEqual([]);
  });
});

describe("correcting an arrivage", () => {
  it("opens to the Arrivages page; deleting one is the Owner's alone", () => {
    expect(pagesForApi("/api/arrivals/abc", "PATCH")).toEqual(["arrivals"]);
    expect(pagesForApi("/api/arrivals/abc", "DELETE")).toEqual([]);
    expect(canOpen(["arrivals"], pagesForApi("/api/arrivals/abc", "DELETE"))).toBe(false);
    expect(canOpen("all", pagesForApi("/api/arrivals/abc", "DELETE"))).toBe(true);
  });
});

describe("canOpen", () => {
  it("opens everything to the Owner's password", () => {
    expect(canOpen("all", [])).toBe(true);
    expect(canOpen("all", ["orders"])).toBe(true);
  });

  it("opens only ticked pages to anyone else", () => {
    expect(canOpen(["orders"], ["orders"])).toBe(true);
    expect(canOpen(["orders"], ["home", "orders"])).toBe(true);
    expect(canOpen(["orders"], ["home"])).toBe(false);
    expect(canOpen(["orders"], [])).toBe(false);
  });
});

describe("employeeAccess", () => {
  it("never grants Settings or Analytics, whatever the row says", () => {
    expect(employeeAccess(["orders", "settings", "analytics", "nonsense"])).toEqual([
      "orders",
    ]);
  });

  it("offers neither as a switch", () => {
    const keys: string[] = GRANTABLE_PAGES.map((page) => page.key);
    expect(keys).not.toContain("settings");
    expect(keys).not.toContain("analytics");
  });
});

describe("landingPath", () => {
  it("sends the Owner where they were going, or home", () => {
    expect(landingPath("all", undefined)).toBe("/admin");
    expect(landingPath("all", "/admin/settings")).toBe("/admin/settings");
  });

  it("lands an Employee on their first ticked page, in sidebar order", () => {
    expect(landingPath(["gallery", "orders"], undefined)).toBe("/admin/orders");
  });

  it("honours where they were going only when they may open it", () => {
    expect(landingPath(["orders", "gallery"], "/admin/gallery?x=1")).toBe(
      "/admin/gallery?x=1",
    );
    expect(landingPath(["orders"], "/admin/settings")).toBe("/admin/orders");
  });

  it("says so when there is no page to open", () => {
    expect(landingPath([], "/admin")).toBe("/admin/not-allowed");
  });

  it("never leaves the dashboard", () => {
    expect(landingPath("all", "https://evil.example")).toBe("/admin");
    expect(landingPath("all", "//evil.example")).toBe("/admin");
    expect(landingPath("all", "/\\evil.example")).toBe("/admin");
    expect(landingPath("all", "/admin/login")).toBe("/admin");
  });
});

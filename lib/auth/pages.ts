/**
 * Page Access (ADR-0015): which dashboard page each `/admin` path and each
 * `/api` request belongs to, and what a Session's access opens.
 *
 * Runtime-neutral and client-safe, like `protected.ts`: the proxy, the guards,
 * the sidebar and the Settings switches all read this one map, so they cannot
 * disagree.
 *
 * The default is CLOSED. A page or request this map does not name resolves to
 * an empty list, which only the Owner's password opens. Tying a new one to a
 * page takes an edit here — and tying it wrongly opens it to the wrong person.
 */

import type { Actor } from "./actor";

/**
 * The pages an Employee can be given, in sidebar order — which is also the
 * order that decides where one lands. Settings and Analytics are absent on
 * purpose: they can never be ticked. The Till is first, so whoever holds it
 * lands on it after signing in.
 */
export const GRANTABLE_PAGES = [
  { key: "till", href: "/admin/till", label: "Till" },
  { key: "home", href: "/admin", label: "Home" },
  { key: "products", href: "/admin/products", label: "Products" },
  { key: "add-stock", href: "/admin/add-shoes", label: "Add Stock" },
  { key: "arrivals", href: "/admin/arrivals", label: "Arrivages" },
  { key: "history", href: "/admin/history", label: "History" },
  { key: "orders", href: "/admin/orders", label: "Orders" },
  { key: "customers", href: "/admin/customers", label: "Customers" },
  { key: "borrowers", href: "/admin/borrowers", label: "Borrowers" },
  { key: "rebalance", href: "/admin/rebalance", label: "Rebalance" },
  { key: "collections", href: "/admin/collections", label: "Collections" },
  { key: "gallery", href: "/admin/gallery", label: "Gallery" },
] as const;

export type GrantablePage = (typeof GRANTABLE_PAGES)[number]["key"];

/** A page a Session can hold. */
export type PageKey = GrantablePage;

/** "all" is the Owner's password; a list is an Employee, or the Owner's PIN. */
export type Access = "all" | readonly PageKey[];

/** What the Owner's PIN opens: the Till alone, so a shared shop PC never reaches Settings. */
export const OWNER_PIN_ACCESS: readonly PageKey[] = ["till"];

/** What a new Employee starts with: the Till alone, so adding a seller is one step. */
export const NEW_EMPLOYEE_ACCESS: readonly GrantablePage[] = ["till"];

/**
 * The pages that show Cost (ADR-0017, the #34 note on ADR-0015). Whoever holds
 * one sees Cost there and in the Till's lookup; nobody else sees it anywhere.
 */
export const COST_PAGES: readonly PageKey[] = ["products", "add-stock", "arrivals"];

/** Whether a Session may see Cost: the Owner signed in either way, or one holding a Cost page. */
export function canSeeCost(session: { actor: Actor; access: Access }): boolean {
  if (session.actor.kind === "owner") return true;
  return canOpen(session.access, COST_PAGES);
}

export const LOGIN_PATH = "/admin/login";
export const NOT_ALLOWED_PATH = "/admin/not-allowed";

/** The Page Access a stored list actually grants. */
export function employeeAccess(stored: readonly string[]): GrantablePage[] {
  return GRANTABLE_PAGES.map((page) => page.key).filter((key) =>
    stored.includes(key),
  );
}

/** The pages that open a `/admin` path. Empty: the Owner's alone. */
export function pagesForPath(pathname: string): PageKey[] {
  const page = GRANTABLE_PAGES.find(({ href }) =>
    // "/admin" is Home itself, not the parent of every other page.
    href === "/admin"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`),
  );
  return page ? [page.key] : [];
}

/**
 * Every API request a tickable page's screens make, per method. `*` stands for
 * one path segment. A request two screens share lists both pages and opens to
 * either.
 */
const API_PAGES: Record<string, Partial<Record<string, PageKey[]>>> = {
  "/api/admin/collections": { POST: ["collections"], PATCH: ["collections"] },
  "/api/admin/collections/*": { PATCH: ["collections"], DELETE: ["collections"] },
  "/api/admin/collections/*/items": { PUT: ["collections"] },
  "/api/admin/images": { POST: ["products"], DELETE: ["products"] },
  "/api/admin/models/*": { PATCH: ["products"] },
  "/api/admin/orders/*/edit": { GET: ["orders"], PATCH: ["orders"] },
  "/api/admin/orders/*/status": { GET: ["orders"], PATCH: ["orders"] },
  "/api/admin/orders/echange": { GET: ["orders"], POST: ["orders"] },
  "/api/admin/orders/whatsapp-sent": { POST: ["orders"] },
  "/api/admin/products/*": { PATCH: ["products"] },
  // Under "settings" by name, but it is the Orders page's message template.
  "/api/admin/settings/whatsapp-message": { GET: ["orders"], PUT: ["orders"] },
  "/api/arrivals": { POST: ["add-stock"] },
  // Deleting an arrivage (DELETE) is on purpose absent: the Owner's alone (ADR-0018).
  "/api/arrivals/*": { GET: ["arrivals"], PATCH: ["arrivals"] },
  "/api/arrivals/*/costs": { PATCH: ["arrivals"] },
  "/api/borrowers": { GET: ["home", "rebalance"], POST: ["borrowers"] },
  "/api/borrowers/*": { PATCH: ["borrowers"], DELETE: ["borrowers"] },
  // The Till's "Select or add customer" picker and the Customers page share
  // all three.
  "/api/customers": { GET: ["till", "customers"], POST: ["till", "customers"] },
  "/api/customers/*": { GET: ["till", "customers"], PATCH: ["till", "customers"] },
  // Repayments are taken at the Till; the Customers page shows them but takes
  // none. Voiding one (`/api/repayments/*/void`) is on purpose absent: the
  // default-closed rule makes it the Owner's password Session's alone, and the
  // Owner's PIN (Till only) can't reach it (ADR-0015 note, issue #44).
  "/api/customers/*/repayments": { POST: ["till"] },
  "/api/inventory": { PATCH: ["home"] },
  "/api/lended-shoes": { GET: ["home"], POST: ["home", "rebalance"] },
  "/api/lended-shoes/bring-back": { POST: ["borrowers", "rebalance"] },
  "/api/models": { GET: ["add-stock"], POST: ["add-stock"] },
  "/api/notifier": { GET: ["gallery"], DELETE: ["gallery"] },
  // POST passes the proxy as the public checkout; the route asks this map
  // about every other order posted there, from the two screens with a form.
  "/api/order": { POST: ["home", "borrowers"], DELETE: ["orders"] },
  "/api/r2/presigned-url": { POST: ["products", "collections"] },
  "/api/r2/upload": { POST: ["products", "collections"] },
  "/api/rebalance": { GET: ["rebalance"] },
  "/api/shoes": { GET: ["add-stock"] },
  "/api/status": { GET: ["orders"] },
  // Every request the Till screen makes.
  "/api/till/paused": { GET: ["till"], POST: ["till"] },
  "/api/till/paused/*": { DELETE: ["till"] },
  "/api/till/paused/*/resume": { POST: ["till"] },
  "/api/till/products": { GET: ["till"] },
  // The Labels page (`/admin/till/labels`) is under the Till's own path, so it
  // comes with the Till tick and needs no page of its own (issue #48).
  "/api/till/labels": { POST: ["till"] },
  "/api/till/sales": { POST: ["till"] },
  "/api/till/sales/today": { GET: ["till"] },
  "/api/till/sales/*/void": { POST: ["till"] },
};

const API_ROUTES = Object.entries(API_PAGES)
  .map(([pattern, methods]) => ({
    pattern: new RegExp(`^${pattern.replaceAll("*", "[^/]+")}$`),
    wildcards: pattern.split("*").length,
    methods,
  }))
  // A literal path wins over a wildcard that would also match it.
  .sort((a, b) => a.wildcards - b.wildcards);

/** The pages that open an API request. Empty: the Owner's alone. */
export function pagesForApi(pathname: string, method: string): PageKey[] {
  const route = API_ROUTES.find(({ pattern }) => pattern.test(pathname));
  return route?.methods[method.toUpperCase()] ?? [];
}

export function canOpen(access: Access, required: readonly PageKey[]): boolean {
  if (access === "all") return true;
  return required.some((page) => access.includes(page));
}

/**
 * `next` arrives from the query string, so it is attacker-controlled. Only a
 * path inside the dashboard survives: no other origin (`//host`, and `/\host`,
 * which browsers read the same way), and not the login screen itself.
 */
function dashboardPath(next: string | null | undefined): string | null {
  if (!next || !/^\/admin(?:[/?#]|$)/.test(next)) return null;
  const pathname = next.split(/[?#]/)[0];
  return pathname === LOGIN_PATH ? null : next;
}

/** Where a person goes after signing in. */
export function landingPath(
  access: Access,
  next: string | null | undefined,
): string {
  const wanted = dashboardPath(next);
  if (access === "all") return wanted ?? "/admin";
  if (wanted && canOpen(access, pagesForPath(wanted.split(/[?#]/)[0]))) {
    return wanted;
  }
  const first = GRANTABLE_PAGES.find((page) => access.includes(page.key));
  return first?.href ?? NOT_ALLOWED_PATH;
}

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

/**
 * The pages an Employee can be given, in sidebar order — which is also the
 * order that decides where one lands. Settings and Analytics are absent on
 * purpose: they can never be ticked. The Till joins when its page exists, but
 * the API entries below already name it for the Owner's PIN.
 */
export const GRANTABLE_PAGES = [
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

/**
 * A page a Session can hold. `till` is what the Owner's PIN opens; it has no
 * page yet, so nothing in the map below resolves to it.
 */
export type PageKey = GrantablePage | "till";

/** "all" is the Owner's password; a list is an Employee, or the Owner's PIN. */
export type Access = "all" | readonly PageKey[];

export const OWNER_PIN_ACCESS: readonly PageKey[] = ["till"];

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
  "/api/arrivals/*": { GET: ["arrivals"] },
  "/api/borrowers": { GET: ["home", "rebalance"], POST: ["borrowers"] },
  "/api/borrowers/*": { PATCH: ["borrowers"], DELETE: ["borrowers"] },
  // The Till's "Select or add customer" picker and the Customers page share
  // all three. The Till has no page yet; the Owner's PIN opens it already.
  "/api/customers": { GET: ["till", "customers"], POST: ["till", "customers"] },
  "/api/customers/*": { PATCH: ["till", "customers"] },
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
  "/api/store-sales": { POST: ["home"], DELETE: ["orders"] },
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

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOT_ALLOWED_PATH, pagesForApi, pagesForPath } from "@/lib/auth/pages";
import { isPublicApiRequest } from "@/lib/auth/protected";

/**
 * Reads the app's real files, because the failure this guards against is a
 * route or page nobody remembered: Page Access is only as good as the guard
 * each one calls (ADR-0015), and a layout cannot call it for a page.
 */

const ROOT = path.resolve(__dirname, "../..");

function filesNamed(dir: string, name: string): string[] {
  return readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .map((file) => `${dir}/${file.replaceAll("\\", "/")}`)
    .filter((file) => file.endsWith(`/${name}`));
}

const concrete = (route: string) => route.replace(/\[[^\]]+\]/g, "sample");

const routes = filesNamed("app/api", "route.ts").flatMap((file) => {
  const source = readFileSync(path.join(ROOT, file), "utf8");
  const url = concrete(file.slice("app".length, -"/route.ts".length));
  // Each handler's source runs from its export to the next one.
  return source
    .split(/^(?=export async function )/m)
    .flatMap((handler) => {
      const method = /^export async function (GET|POST|PUT|PATCH|DELETE)\(/.exec(
        handler,
      )?.[1];
      return method ? [{ file, url, method, handler }] : [];
    });
});

describe("API routes", () => {
  it("are all found", () => {
    expect(routes.length).toBeGreaterThan(40);
  });

  it("each call the guard with the request, unless public", () => {
    const unguarded = routes
      .filter((r) => !isPublicApiRequest(r.url, r.method))
      .filter((r) => !/requireAdmin\((request|req)\)/.test(r.handler))
      .map((r) => `${r.method} ${r.url}`);
    expect(unguarded).toEqual([]);
  });

  /**
   * Pinned, so that a new route — or a typo in the page map — shows up here as
   * a decision: tie it to a page, or add it to the Owner's.
   */
  it("belong to a page, except these, which are the Owner's", () => {
    const ownerOnly = routes
      .filter((r) => !isPublicApiRequest(r.url, r.method))
      .filter((r) => pagesForApi(r.url, r.method).length === 0)
      .map((r) => `${r.method} ${r.url}`)
      .sort();
    expect(ownerOnly).toEqual([
      "DELETE /api/arrivals/sample",
      "DELETE /api/notifier/sample",
      "GET /api/admin/collections",
      "GET /api/admin/products/sample",
      "GET /api/arrivals",
      "GET /api/inventory",
      "GET /api/order",
      "GET /api/settings/tarifs/dhd",
      "PATCH /api/admin/employees/sample",
      "PATCH /api/settings/tarifs/dhd",
      "POST /api/admin/employees",
      "POST /api/repayments/sample/void",
      "POST /api/settings/sync/dhd",
      "POST /api/settings/sync/yalidine",
      "PUT /api/admin/owner-pin",
    ]);
  });
});

describe("dashboard pages", () => {
  const pages = filesNamed("app/admin/(admin)", "page.tsx").map((file) => ({
    file,
    url: concrete(
      file.slice("app".length, -"/page.tsx".length).replace("/(admin)", ""),
    ),
  }));

  it("are all found", () => {
    expect(pages.length).toBeGreaterThan(15);
  });

  it("each guard themselves with the page they belong to", () => {
    const wrong = pages.flatMap(({ file, url }) => {
      const [page] = pagesForPath(url);
      const call =
        url === NOT_ALLOWED_PATH
          ? "requireAdminPage()"
          : `requireAdminPage("${page ?? "owner"}")`;
      const source = readFileSync(path.join(ROOT, file), "utf8");
      return source.includes(`await ${call}`) ? [] : [`${file}: ${call}`];
    });
    expect(wrong).toEqual([]);
  });
});

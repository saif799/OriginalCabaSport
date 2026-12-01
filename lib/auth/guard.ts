import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Actor } from "./actor";
import { resolveSession, type Session } from "./employees";
import {
  LOGIN_PATH,
  NOT_ALLOWED_PATH,
  canOpen,
  pagesForApi,
  type GrantablePage,
} from "./pages";
import { SESSION_COOKIE, readSessionToken } from "./session";

/**
 * Server-side auth guards. Separate from `session.ts` because these reach for
 * `next/headers` and the database, which `proxy.ts` leaves alone — keeping the
 * crypto in a runtime-neutral module is what lets one implementation cover both.
 *
 * proxy.ts already blankets /admin and /api, so everything here is the second
 * layer. That layer is not redundant. Proxy-only auth is a well-known Next.js
 * footgun (a matcher that stops matching, an internal request path that skips
 * it), and the proxy only knows who signed the cookie: whether that person is
 * still active, and which pages they hold *now*, is read here (ADR-0015).
 */

/**
 * The signed-in person as the database has them at this moment, or null. Cached
 * for one render, so a layout and its page ask once; never across requests.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const claim = await readSessionToken(token);
  return claim ? resolveSession(claim) : null;
});

/** Who to name on what this request writes; null when nobody is signed in. */
export async function currentActor(): Promise<Actor | null> {
  return (await getSession())?.actor ?? null;
}

/**
 * Guard for a route handler: may this person make this request (path and
 * method)? Returns the Response to hand straight back — 401 signed out, 403
 * signed in without the page — or `null` when allowed:
 *
 *   const denied = await requireAdmin(request);
 *   if (denied) return denied;
 */
export async function requireAdmin(request: Request): Promise<Response | null> {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { pathname } = new URL(request.url);
  if (canOpen(session.access, pagesForApi(pathname, request.method))) {
    return null;
  }
  return Response.json({ error: "Not allowed" }, { status: 403 });
}

/**
 * Guard for a Server Component. Every page.tsx calls it with its own page —
 * a layout is not re-rendered on client navigation, so it cannot do this for
 * them. `"owner"` is a page nobody can be given; no argument asks only for a
 * Session. It redirects rather than return, so it never falls through.
 */
export async function requireAdminPage(
  page?: GrantablePage | "owner",
): Promise<Session> {
  const session = await getSession();
  if (!session) redirect(LOGIN_PATH);
  if (page && !canOpen(session.access, page === "owner" ? [] : [page])) {
    redirect(NOT_ALLOWED_PATH);
  }
  return session;
}

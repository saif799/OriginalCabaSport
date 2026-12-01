/**
 * The Session cookie: who signed in, and how (ADR-0015).
 *
 * This module is imported by `proxy.ts`, which runs on the Edge runtime, so it
 * must stay free of Node built-ins — no `crypto` module, no `Buffer`. Everything
 * here is Web Crypto + `btoa`, which both the Edge and Node runtimes provide.
 *
 * The token is stateless and signed: `<expiry>[.<who>].<signature>`. It proves
 * who signed in, never what they may open today — an Employee can be disabled
 * or re-ticked under a live token, so the guards (`guard.ts`) read their
 * current row on every request. Logging out cannot invalidate a token that has
 * already been issued. Rotating AUTH_SECRET is the "log out everywhere" button,
 * and it also voids every PIN (see `hashPin`).
 */

import { secondsUntilShopMidnight } from "@/lib/shopTime";

/** Cookie name. Deliberately not `session` — the storefront may want its own. */
export const SESSION_COOKIE = "ocs_admin_session";

/** 30 days: the Owner's password, on the Owner's own devices. */
export const PASSWORD_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

/** Who a token says is signed in. */
export type SessionClaim =
  /** The Owner, by password: every page. */
  | { kind: "owner" }
  /** The Owner, by PIN: the Till only. */
  | { kind: "owner-pin" }
  | { kind: "employee"; employeeId: string };

/** The token's middle segment. The password's has none, as before Employees. */
const OWNER_PIN_MARK = "owner-pin";
const EMPLOYEE_MARK = /^e:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

/**
 * Read a required secret. Throws lazily (at call time, not module load) so a
 * missing env var surfaces as a failed login rather than a build that will not
 * start — and so the storefront keeps serving if only the admin vars are unset.
 */
function requireEnv(name: "ADMIN_PASSWORD" | "AUTH_SECRET"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Admin auth cannot work without it — see .env.example.`,
    );
  }
  return value;
}

function base64url(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function hmac(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return base64url(signature);
}

/**
 * Constant-time comparison. Only ever called on two HMAC digests, which are
 * fixed-length — so the early `length` return cannot leak anything about the
 * secrets themselves.
 */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Check a submitted password against ADMIN_PASSWORD.
 *
 * Both sides are HMAC'd before comparison rather than compared directly. That
 * is not extra hashing for storage's sake — the env var is the secret either
 * way — it is what makes the comparison constant-length, so a timing attack
 * cannot even learn how long the real password is.
 */
export async function verifyPassword(submitted: string): Promise<boolean> {
  const secret = requireEnv("AUTH_SECRET");
  const [a, b] = await Promise.all([
    hmac(submitted, secret),
    hmac(requireEnv("ADMIN_PASSWORD"), secret),
  ]);
  return safeEqual(a, b);
}

/** A PIN is six digits, leading zeros included. */
export function isPin(value: unknown): value is string {
  return typeof value === "string" && /^\d{6}$/.test(value);
}

/**
 * What the database keeps instead of a PIN. Deterministic, because the PIN
 * alone says who is signing in and so must be looked up by its hash; keyed on
 * AUTH_SECRET, because an unkeyed hash of six digits is reversed in a second.
 * The prefix keeps a PIN hash from ever being a token signature.
 */
export async function hashPin(pin: string): Promise<string> {
  return hmac(`pin:${pin}`, requireEnv("AUTH_SECRET"));
}

/** The password's Session lasts 30 days; a PIN's ends at the shop's midnight. */
export function sessionTtlSeconds(
  claim: SessionClaim,
  now: Date = new Date(),
): number {
  return claim.kind === "owner"
    ? PASSWORD_SESSION_TTL_SECONDS
    : secondsUntilShopMidnight(now);
}

export async function createSessionToken(claim: SessionClaim): Promise<string> {
  const now = new Date();
  const expiresAt =
    Math.floor(now.getTime() / 1000) + sessionTtlSeconds(claim, now);
  const who =
    claim.kind === "owner"
      ? ""
      : claim.kind === "owner-pin"
        ? `.${OWNER_PIN_MARK}`
        : `.e:${claim.employeeId}`;
  const payload = `${expiresAt}${who}`;
  return `${payload}.${await hmac(payload, requireEnv("AUTH_SECRET"))}`;
}

function claimOf(who: string | undefined): SessionClaim | null {
  if (who === undefined) return { kind: "owner" };
  if (who === OWNER_PIN_MARK) return { kind: "owner-pin" };
  const employee = EMPLOYEE_MARK.exec(who);
  return employee ? { kind: "employee", employeeId: employee[1] } : null;
}

/**
 * Validate a token from the cookie. Returns null for anything malformed,
 * expired, or signed with a different secret. Never throws on bad input — a
 * garbage cookie is a logged-out user, not a 500. A *missing* AUTH_SECRET does
 * throw, because silently treating everyone as logged out would be worse than
 * a loud failure.
 */
export async function readSessionToken(
  token: string | undefined | null,
): Promise<SessionClaim | null> {
  if (!token) return null;

  const separator = token.lastIndexOf(".");
  if (separator < 1) return null;

  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);

  const [expiry, who, ...extra] = payload.split(".");
  const expiresAt = Number(expiry);
  if (extra.length > 0 || !Number.isSafeInteger(expiresAt)) return null;
  if (expiresAt <= Math.floor(Date.now() / 1000)) return null;

  if (!safeEqual(signature, await hmac(payload, requireEnv("AUTH_SECRET")))) {
    return null;
  }
  return claimOf(who);
}

/**
 * The Vercel cron caller. Vercel sends `Authorization: Bearer $CRON_SECRET` on
 * scheduled invocations once CRON_SECRET is set in the project's env.
 *
 * This exists because GET /api/status has two legitimate callers — the nightly
 * cron and the admin "sync now" button — and a session-only guard would lock
 * out the cron silently: the job would keep returning 401 every night with
 * nobody watching, and order statuses would quietly stop syncing.
 *
 * If CRON_SECRET is unset this returns false, so /api/status falls back to
 * needing a Session. That is the safe direction to fail.
 */
export function isCronRequest(request: {
  headers: { get(name: string): string | null };
}): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  const header = request.headers.get("authorization");
  if (!header) return false;
  return safeEqual(header, `Bearer ${expected}`);
}

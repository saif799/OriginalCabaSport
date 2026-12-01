import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  PASSWORD_SESSION_TTL_SECONDS,
  createSessionToken,
  hashPin,
  isPin,
  readSessionToken,
  sessionTtlSeconds,
} from "@/lib/auth/session";

const EMPLOYEE = {
  kind: "employee",
  employeeId: "6f1c1d0e-9a43-4a51-8d0b-0b2f9d0a1c11",
} as const;

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret";
});

afterEach(() => {
  vi.useRealTimers();
});

async function sign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(process.env.AUTH_SECRET!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const raw = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const signature = Buffer.from(raw).toString("base64url");
  return `${payload}.${signature}`;
}

describe("session tokens", () => {
  it("says who signed in, and how", async () => {
    for (const claim of [{ kind: "owner" }, { kind: "owner-pin" }, EMPLOYEE] as const) {
      expect(await readSessionToken(await createSessionToken(claim))).toEqual(claim);
    }
  });

  it("still reads a token issued before Employees existed as the Owner's password", async () => {
    const expiry = String(Math.floor(Date.now() / 1000) + 60);
    expect(await readSessionToken(await sign(expiry))).toEqual({ kind: "owner" });
  });

  it("refuses an Owner PIN token edited into the password's", async () => {
    const token = await createSessionToken({ kind: "owner-pin" });
    const [expiry, , signature] = token.split(".");
    expect(await readSessionToken(`${expiry}.${signature}`)).toBeNull();
  });

  it("refuses a correctly signed token that names nobody it knows", async () => {
    const expiry = String(Math.floor(Date.now() / 1000) + 60);
    expect(await readSessionToken(await sign(`${expiry}.root`))).toBeNull();
    expect(await readSessionToken(await sign(`${expiry}.e:not-an-id`))).toBeNull();
  });

  it("refuses garbage", async () => {
    for (const token of [undefined, null, "", "abc", ".", "1.2.3.4"]) {
      expect(await readSessionToken(token)).toBeNull();
    }
  });
});

describe("how long a Session lasts", () => {
  it("keeps the Owner's password for 30 days", () => {
    expect(sessionTtlSeconds({ kind: "owner" })).toBe(PASSWORD_SESSION_TTL_SECONDS);
    expect(PASSWORD_SESSION_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it("ends a PIN session at midnight in Algiers, not at midnight UTC", () => {
    // 22:30 UTC is 23:30 in Algiers.
    const now = new Date("2026-11-30T22:30:00Z");
    expect(sessionTtlSeconds(EMPLOYEE, now)).toBe(30 * 60);
    expect(sessionTtlSeconds({ kind: "owner-pin" }, now)).toBe(30 * 60);
  });

  it("gives a sign-in just after midnight the whole day", () => {
    const now = new Date("2026-11-30T23:00:00Z");
    expect(sessionTtlSeconds(EMPLOYEE, now)).toBe(24 * 60 * 60);
  });

  it("expires the token at that midnight", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-30T10:00:00Z") });
    const token = await createSessionToken(EMPLOYEE);

    vi.setSystemTime(new Date("2026-11-30T22:59:59Z"));
    expect(await readSessionToken(token)).toEqual(EMPLOYEE);

    vi.setSystemTime(new Date("2026-11-30T23:00:00Z"));
    expect(await readSessionToken(token)).toBeNull();
  });
});

describe("PINs", () => {
  it("is six digits exactly", () => {
    expect(isPin("012345")).toBe(true);
    for (const bad of ["12345", "1234567", "12345a", " 123456", "", 123456, null]) {
      expect(isPin(bad)).toBe(false);
    }
  });

  it("hashes the same PIN the same way, under the secret", async () => {
    const first = await hashPin("123456");
    expect(await hashPin("123456")).toBe(first);
    expect(await hashPin("123457")).not.toBe(first);
    expect(first).not.toContain("123456");

    process.env.AUTH_SECRET = "rotated";
    expect(await hashPin("123456")).not.toBe(first);
    process.env.AUTH_SECRET = "test-secret";
  });
});

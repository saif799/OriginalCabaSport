import { NextResponse } from "next/server";
import { claimForPin, resolveSession } from "@/lib/auth/employees";
import { landingPath } from "@/lib/auth/pages";
import {
  SESSION_COOKIE,
  createSessionToken,
  isPin,
  sessionTtlSeconds,
  verifyPassword,
  type SessionClaim,
} from "@/lib/auth/session";

/**
 * POST /api/auth/login — exchange the Owner's password, or anyone's PIN, for a
 * Session cookie (ADR-0015). Answers with where that person should land.
 *
 * Public by necessity (it is how you stop being anonymous), and the only route
 * in the app that reads ADMIN_PASSWORD. Wrong attempts are not limited: an
 * accepted risk, recorded in ADR-0015.
 */
export async function POST(request: Request) {
  let body: { password?: unknown; pin?: unknown; next?: unknown };
  try {
    body = (await request.json()) ?? {};
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const { password, pin, next } = body;

  const byPin = pin !== undefined;
  if (byPin ? !isPin(pin) : typeof password !== "string" || !password) {
    return NextResponse.json(
      { error: byPin ? "A PIN is 6 digits." : "Password is required." },
      { status: 400 },
    );
  }

  let claim: SessionClaim | null;
  try {
    if (isPin(pin)) {
      claim = await claimForPin(pin);
    } else {
      claim = (await verifyPassword(password as string))
        ? { kind: "owner" }
        : null;
    }
  } catch (error) {
    // ADMIN_PASSWORD or AUTH_SECRET is missing, or the database is out of
    // reach. Say so in the log, but not in the response — the client has no
    // business learning how we are configured.
    console.error("Sign-in failed:", error);
    return NextResponse.json(
      { error: "Sign-in is not working on this deployment." },
      { status: 500 },
    );
  }

  const session = claim ? await resolveSession(claim) : null;
  if (!claim || !session) {
    return NextResponse.json(
      { error: byPin ? "Incorrect PIN." : "Incorrect password." },
      { status: 401 },
    );
  }

  const response = NextResponse.json({
    ok: true,
    redirect: landingPath(
      session.access,
      typeof next === "string" ? next : undefined,
    ),
  });
  response.cookies.set({
    name: SESSION_COOKIE,
    value: await createSessionToken(claim),
    httpOnly: true,
    sameSite: "lax",
    // Off in dev so `pnpm dev` over plain http still works; on everywhere else.
    secure: process.env.NODE_ENV === "production",
    path: "/",
    // The cookie leaves the browser when the token inside it expires.
    maxAge: sessionTtlSeconds(claim),
  });
  return response;
}

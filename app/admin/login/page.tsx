import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/guard";
import { landingPath } from "@/lib/auth/pages";
import LoginForm from "./LoginForm";

/**
 * /admin/login — the one page under /admin that proxy.ts lets through.
 *
 * It lives OUTSIDE the (admin) route group on purpose: that group's layout
 * renders the admin sidebar, and a nav full of links you cannot follow is a
 * worse login screen than no nav at all.
 */
export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false, nocache: true },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;

  // Already signed in: skip the form. Without this, a bookmarked /admin/login
  // is a dead end that asks for a PIN you have already given. A disabled
  // Employee's cookie resolves to nobody, so they get the form.
  const session = await getSession();
  if (session) redirect(landingPath(session.access, next));

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <LoginForm next={next} />
    </main>
  );
}

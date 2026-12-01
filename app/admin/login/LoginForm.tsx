"use client";

import { useState } from "react";
import { Delete, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const PIN_LENGTH = 6;
const PAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * The one sign-in screen (ADR-0015): a PIN pad, which alone says who is
 * signing in, with the Owner's password beside it.
 */
export default function LoginForm({ next }: { next?: string }) {
  const [mode, setMode] = useState<"pin" | "password">("pin");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function signIn(credential: { pin: string } | { password: string }) {
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...credential, next }),
      });
      const body = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(body.error ?? "Sign-in failed.");
        setValue("");
        setSubmitting(false);
        return;
      }

      /**
       * A full document navigation, not router.push().
       *
       * push() returns immediately without awaiting the navigation, so a
       * spinner cleared after it would go while the RSC request was still in
       * flight — and since /admin is a heavy cold compile in dev, that read as
       * "I clicked and nothing happened". Following it with refresh() made it
       * worse: the refresh can cancel the pending push.
       *
       * assign() also guarantees the new cookie is on the request and bypasses
       * the client Router Cache, which may hold another person's render of
       * wherever we are heading.
       *
       * `submitting` is deliberately left true — the page is being replaced,
       * so the buttons should stay disabled until it is.
       */
      window.location.assign(body.redirect ?? "/admin");
    } catch {
      setError("Network error. Try again.");
      setValue("");
      setSubmitting(false);
    }
  }

  /** The sixth digit signs in: there is nothing else to say. */
  function enterPin(raw: string) {
    if (submitting) return;
    const pin = raw.replace(/\D/g, "").slice(0, PIN_LENGTH);
    setValue(pin);
    if (pin.length === PIN_LENGTH) void signIn({ pin });
  }

  function switchMode() {
    setMode(mode === "pin" ? "password" : "pin");
    setValue("");
    setError(null);
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="h-4 w-4" />
          OCS Inventory
        </CardTitle>
        <CardDescription>
          {mode === "pin"
            ? "Enter your PIN."
            : "Enter the Owner password."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (mode === "password") void signIn({ password: value });
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={mode}>{mode === "pin" ? "PIN" : "Password"}</Label>
            {mode === "pin" ? (
              <Input
                key="pin"
                id="pin"
                type="password"
                inputMode="numeric"
                // Never offered to, or filled by, a shared browser.
                autoComplete="off"
                autoFocus
                className="text-center text-2xl tracking-[0.5em]"
                value={value}
                onChange={(e) => enterPin(e.target.value)}
                disabled={submitting}
              />
            ) : (
              <Input
                key="password"
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                autoFocus
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
                disabled={submitting}
              />
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          {mode === "pin" ? (
            <div className="grid grid-cols-3 gap-2">
              {PAD_DIGITS.map((digit) => (
                <PadKey
                  key={digit}
                  onClick={() => enterPin(value + digit)}
                  disabled={submitting}
                >
                  {digit}
                </PadKey>
              ))}
              <span className="flex items-center justify-center">
                {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
              </span>
              <PadKey onClick={() => enterPin(value + "0")} disabled={submitting}>
                0
              </PadKey>
              <PadKey
                onClick={() => setValue(value.slice(0, -1))}
                disabled={submitting}
                aria-label="Delete the last digit"
              >
                <Delete className="h-5 w-5" />
              </PadKey>
            </div>
          ) : (
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sign in
            </Button>
          )}
        </form>

        <Button
          type="button"
          variant="link"
          className="w-full text-muted-foreground"
          onClick={switchMode}
          disabled={submitting}
        >
          {mode === "pin" ? "Owner password" : "Use a PIN"}
        </Button>
      </CardContent>
    </Card>
  );
}

function PadKey(props: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-14 text-xl"
      {...props}
    />
  );
}

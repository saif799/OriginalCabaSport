"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EmployeeRow } from "@/lib/auth/employees";
import { GRANTABLE_PAGES, type GrantablePage } from "@/lib/auth/pages";

/**
 * The Owner's Employees (ADR-0015): add, rename, change a PIN, tick pages,
 * disable. Nothing here deletes anyone.
 */

/** Sends one change and re-reads the page. Answers whether it was accepted. */
function useSave() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function save(
    url: string,
    method: "POST" | "PATCH" | "PUT",
    body: object,
    done: string,
  ): Promise<boolean> {
    setSaving(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not save.");
        return false;
      }
      toast.success(done);
      router.refresh();
      return true;
    } catch {
      toast.error("Network error. Try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { save, saving };
}

function PinInput(props: React.ComponentProps<typeof Input>) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="off"
      maxLength={6}
      pattern="\d{6}"
      placeholder="6 digits"
      required
      {...props}
    />
  );
}

/** A PIN field and its button. The saved PIN is never shown again. */
function PinForm({
  id,
  label,
  button,
  onSave,
  disabled,
}: {
  id: string;
  label: string;
  button: string;
  onSave: (pin: string) => Promise<boolean>;
  disabled: boolean;
}) {
  const [pin, setPin] = useState("");

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await onSave(pin)) setPin("");
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        <PinInput
          id={id}
          className="w-32"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
      </div>
      <Button type="submit" variant="outline" disabled={disabled}>
        {button}
      </Button>
    </form>
  );
}

function AddEmployee() {
  const { save, saving } = useSave();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const added = await save(
          "/api/admin/employees",
          "POST",
          { name, pin },
          `${name.trim()} added. Tick their pages below.`,
        );
        if (added) {
          setName("");
          setPin("");
        }
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="new-employee-name">Name</Label>
        <Input
          id="new-employee-name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-employee-pin">PIN</Label>
        <PinInput
          id="new-employee-pin"
          className="w-32"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
      </div>
      <Button type="submit" disabled={saving}>
        Add Employee
      </Button>
    </form>
  );
}

function EmployeeCard({ employee }: { employee: EmployeeRow }) {
  const { save, saving } = useSave();
  const [name, setName] = useState(employee.name);

  const change = (body: object, done: string) =>
    save(`/api/admin/employees/${employee.id}`, "PATCH", body, done);

  const toggle = (page: GrantablePage, ticked: boolean) =>
    change(
      {
        pages: ticked
          ? [...employee.pages, page]
          : employee.pages.filter((p) => p !== page),
      },
      "Pages saved.",
    );

  return (
    <li className="space-y-4 rounded-md border p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void change({ name }, "Name saved.");
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`name-${employee.id}`}>Name</Label>
            <Input
              id={`name-${employee.id}`}
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={saving || name.trim() === employee.name}
          >
            Rename
          </Button>
        </form>

        <PinForm
          id={`pin-${employee.id}`}
          label="New PIN"
          button="Change PIN"
          disabled={saving}
          onSave={(pin) => change({ pin }, "PIN changed.")}
        />

        <div className="flex items-center gap-2">
          {!employee.active && <Badge variant="outline">Disabled</Badge>}
          <Button
            variant={employee.active ? "destructive" : "default"}
            disabled={saving}
            onClick={() =>
              change(
                { active: !employee.active },
                employee.active
                  ? `${employee.name} disabled.`
                  : `${employee.name} enabled.`,
              )
            }
          >
            {employee.active ? "Disable" : "Enable"}
          </Button>
        </div>
      </div>

      <fieldset disabled={saving || !employee.active}>
        <legend className="mb-2 text-sm font-medium">Pages</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {GRANTABLE_PAGES.map((page) => (
            <Label key={page.key} className="flex items-center gap-2">
              <Checkbox
                checked={employee.pages.includes(page.key)}
                onCheckedChange={(checked) =>
                  toggle(page.key, checked === true)
                }
              />
              {page.label}
            </Label>
          ))}
        </div>
      </fieldset>
    </li>
  );
}

export default function EmployeesSettings({
  employees,
  hasOwnerPin,
}: {
  employees: EmployeeRow[];
  hasOwnerPin: boolean;
}) {
  const { save, saving } = useSave();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Employees</CardTitle>
          <CardDescription>
            Each signs in with their own PIN and reaches only the pages you
            tick. Settings and Analytics are always yours alone. A change
            applies on their next click.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AddEmployee />
          {employees.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Employees yet.</p>
          ) : (
            <ul className="space-y-3">
              {employees.map((employee) => (
                <EmployeeCard key={employee.id} employee={employee} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Your PIN</CardTitle>
          <CardDescription>
            Opens only the Till (not built yet), so the shop&apos;s computer
            never needs your password. {hasOwnerPin ? "Set." : "Not set."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PinForm
            id="owner-pin"
            label={hasOwnerPin ? "New PIN" : "PIN"}
            button={hasOwnerPin ? "Change PIN" : "Set PIN"}
            disabled={saving}
            onSave={(pin) =>
              save("/api/admin/owner-pin", "PUT", { pin }, "Your PIN is saved.")
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}

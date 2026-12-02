"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CustomerForm } from "./CustomerForm";

/** Add Customer on the Customers page: the same form and rules as the Till's. */
export function AddCustomerButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 size-4" /> Add Customer
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Customer</DialogTitle>
          <DialogDescription>
            A name and a phone are required. The phone is how this Customer is
            found again.
          </DialogDescription>
        </DialogHeader>
        <CustomerForm
          target={{ kind: "add" }}
          submitLabel="Add Customer"
          onSaved={(customer) => {
            toast.success(`${customer.name} added.`);
            setOpen(false);
            router.push(`/admin/customers/${customer.id}`);
          }}
          onCancel={() => setOpen(false)}
          clashAction={(existing) => (
            <Button asChild size="sm">
              <Link href={`/admin/customers/${existing.id}`}>Open</Link>
            </Button>
          )}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Edit on a Customer's own page: a phone another Customer holds is named, not merged. */
export function EditCustomerButton({
  customer,
}: {
  customer: { id: string; name: string; phone: string; note: string | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Pencil className="mr-2 size-4" /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Customer</DialogTitle>
          <DialogDescription>
            Orders already placed keep the phone they were dialled with.
          </DialogDescription>
        </DialogHeader>
        <CustomerForm
          target={{ kind: "edit", id: customer.id }}
          initial={customer}
          submitLabel="Save"
          onSaved={() => {
            toast.success("Customer saved.");
            setOpen(false);
            router.refresh();
          }}
          onCancel={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

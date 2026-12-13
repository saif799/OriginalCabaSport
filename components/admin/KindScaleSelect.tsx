"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  KINDS,
  KIND_LABELS,
  SIZE_SCALES,
  SIZE_SCALE_LABELS,
  type Kind,
  type SizeScale,
} from "@/lib/catalog/kinds";
import {
  WEBSITE_VISIBILITIES,
  WEBSITE_VISIBILITY_LABELS,
  type WebsiteVisibility,
} from "@/lib/catalog/listing";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/**
 * The Admin rule for a segmented control (DESIGN.md): the selected segment is
 * filled with the primary ink, so which one is on reads at a glance. Applied
 * here, not in `components/ui/toggle-group`, which also serves plain toggles.
 */
const SELECTED_SEGMENT =
  "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary/90 data-[state=on]:hover:text-primary-foreground";

/**
 * A Model's Website Visibility — On website / Store only — as a two-way
 * switch. The new-Model form and the Products editor pre-select it from the
 * Kind; the owner flips it here.
 */
export function WebsiteVisibilityToggle({
  value,
  onChange,
  labelledBy,
  className,
}: {
  value: WebsiteVisibility;
  onChange: (value: WebsiteVisibility) => void;
  /** The id of a visible label; without one the group names itself. */
  labelledBy?: string;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      // Radix sends "" when the pressed item is clicked again; a Model always
      // has one of the two, so that click is ignored.
      onValueChange={(next) => next && onChange(next as WebsiteVisibility)}
      className={className}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : "Website Visibility"}
    >
      {WEBSITE_VISIBILITIES.map((visibility) => (
        <ToggleGroupItem
          key={visibility}
          value={visibility}
          className={`px-3 ${SELECTED_SEGMENT}`}
        >
          {WEBSITE_VISIBILITY_LABELS[visibility]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/**
 * Picks a new Model's Kind as three words side by side, none pressed until
 * the owner picks — a hoodie must not start out as Shoes (ADR-0012).
 */
export function KindToggle({
  value,
  onChange,
  labelledBy,
  describedBy,
  autoFocus,
  className,
}: {
  value: Kind | null;
  onChange: (value: Kind) => void;
  /** The id of a visible label; without one the group names itself. */
  labelledBy?: string;
  describedBy?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={value ?? ""}
      // A Kind, once picked, is changed by picking another, never cleared.
      onValueChange={(next) => next && onChange(next as Kind)}
      className={className}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : "Kind"}
      aria-describedby={describedBy}
    >
      {KINDS.map((kind, i) => (
        <ToggleGroupItem
          key={kind}
          value={kind}
          autoFocus={autoFocus && i === 0}
          className={`flex-1 px-3 ${SELECTED_SEGMENT}`}
        >
          {KIND_LABELS[kind]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

type Props<T> = {
  value: T;
  onChange: (value: T) => void;
  id?: string;
  className?: string;
  size?: "sm" | "default";
  disabled?: boolean;
};

/** Picks a Model's Kind — used by the new-Model form and the Products editor. */
export function KindSelect({ value, onChange, id, className, size, disabled }: Props<Kind>) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Kind)} disabled={disabled}>
      <SelectTrigger
        id={id}
        size={size}
        className={className}
        // With an id, a <Label htmlFor> names it; this is only the fallback.
        aria-label={id ? undefined : "Kind"}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {KINDS.map((kind) => (
          <SelectItem key={kind} value={kind}>
            {KIND_LABELS[kind]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Picks a Model's Size Scale. */
export function SizeScaleSelect({
  value,
  onChange,
  id,
  className,
  size,
  disabled,
}: Props<SizeScale>) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as SizeScale)} disabled={disabled}>
      <SelectTrigger
        id={id}
        size={size}
        className={className}
        // With an id, the visible <Label htmlFor> ("Sizes") names it.
        aria-label={id ? undefined : "Size Scale"}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SIZE_SCALES.map((scale) => (
          <SelectItem key={scale} value={scale}>
            {SIZE_SCALE_LABELS[scale]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

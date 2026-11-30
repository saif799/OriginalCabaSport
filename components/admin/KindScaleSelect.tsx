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
        <ToggleGroupItem key={visibility} value={visibility} className="px-3">
          {WEBSITE_VISIBILITY_LABELS[visibility]}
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
      <SelectTrigger id={id} size={size} className={className} aria-label="Kind">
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
      <SelectTrigger id={id} size={size} className={className} aria-label="Size Scale">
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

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

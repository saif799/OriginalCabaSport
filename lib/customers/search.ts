import { normalizeDigits } from "@/lib/format";

/**
 * Pure and client-safe: the server's search and the picker's hint both read
 * "how many digits did they type" from here, so they cannot disagree.
 */

/** Fewer digits than this match too many people to be a search. */
export const MIN_SEARCH_DIGITS = 4;

/** A leading `+213` / `00213` is a country code even while it is half typed. */
export function withoutCountryCode(typed: string): string {
  return typed.trim().replace(/^(\+|00)\s*213/, "");
}

/** Digits typed, not counting a country code or the zero canonicalising adds. */
export function searchDigitCount(typed: string): number {
  return normalizeDigits(withoutCountryCode(typed)).replace(/\D/g, "").length;
}

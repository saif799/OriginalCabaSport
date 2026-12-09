/**
 * Which brand makes a Model, read off its name. Pure and client-safe.
 *
 * There is no brand column on `shoe_models` yet, so this is a lookup on the
 * signature line the name starts with ("Ja 3" → Nike, "Luka 5" → Jordan). It
 * answers `null` for any name it does not recognise rather than guessing: a
 * wrong brand on an authentic-only shop is worse than no brand. When a brand
 * field lands on the Model, this file is what it replaces.
 */

export type Brand = "Nike" | "Jordan" | "Adidas" | "Under Armour" | "Anta";

/** First match wins, so the more specific prefixes sit above the broad ones. */
const RULES: [RegExp, Brand][] = [
  // Jordan Brand signature lines and the Jordan-prefixed models.
  [/^(air jordan|jordan|luka|tatum|zion|one take|heir)\b/, "Jordan"],
  [/^(ua|curry)\b/, "Under Armour"],
  [/^(d\.?o\.?n\.?|dame|harden|trae|ae ?\d)\b/, "Adidas"],
  [/^kai\b/, "Anta"],
  [
    /^(ja|sabrina|book|freak|gt|immortality|kobe|lebron|kd|kyrie|precision|hyperspeed|aja|a'?one|a'?two)\b/,
    "Nike",
  ],
];

export function brandOf(modelName: string): Brand | null {
  const name = modelName.trim().toLowerCase();
  for (const [pattern, brand] of RULES) if (pattern.test(name)) return brand;
  return null;
}

/**
 * A colour name as it is stored and shown: trimmed, with runs of whitespace
 * collapsed to one space. The owner's capitalisation is kept.
 */
export function cleanColorName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/**
 * The identity of a colour within its model: two names with the same key are
 * the same Product. Shared by the add-shoes form (which offers the existing
 * colour instead of a new one) and by `saveArrival` (which refuses to create
 * the second one whatever the form sent) — there is no unique index on
 * `(model_id, color)`, so this function is the only thing that defines a
 * duplicate. No db imports: the form bundles it.
 */
export function colorKey(name: string): string {
  return cleanColorName(name).toLowerCase();
}

/** Letters and digits only: "Black / Black" and "black-black" squash alike. */
const squash = (s: string) => colorKey(s).replace(/[^\p{L}\p{N}]+/gu, "");

/** Edit distance counting a swap of two neighbours as one edit. */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/**
 * Whether a typed name is probably a slip for an existing colour that it does
 * not match exactly: "Blak" for "Black / Black", "blackblack" for "Black /
 * Black", "Whtie" for "White". Compared against the whole name and each of its
 * words, so one word of a two-part colour is enough. Never true for the same
 * colour (that one is picked, not suggested), and never for under three
 * letters, where everything is near everything.
 */
export function isNearColour(typed: string, name: string): boolean {
  if (colorKey(typed) === colorKey(name)) return false;
  const t = squash(typed);
  if (t.length < 3) return false;
  const allowed = t.length <= 4 ? 1 : 2;
  const words = colorKey(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return [squash(name), ...words].some(
    (candidate) => editDistance(t, candidate) <= allowed,
  );
}

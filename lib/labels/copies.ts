/**
 * How many Labels a batch line prints. Pure and client-safe: the Labels page
 * starts each count here and checks it before posting, and the print request
 * refuses by the same rule, so the two cannot disagree.
 */

/** One colour's count; a roll's worth, more than any one colour holds. */
export const MAX_COPIES_PER_LINE = 500;
/** One print request's total, so a typo can't send a day's roll to the printer. */
export const MAX_LABELS_PER_BATCH = 2000;

/**
 * A colour starts at its pieces in stock, every size added up, so one Label
 * goes on each piece. At least 1: a colour with none can still print one.
 */
export function startingCopies(quantities: readonly number[]): number {
  const pieces = quantities.reduce((sum, q) => sum + Math.max(0, q), 0);
  return Math.min(MAX_COPIES_PER_LINE, Math.max(1, pieces));
}

/** Why these counts can't print, or null when they can. */
export function batchProblem(lines: readonly { copies: number }[]): string | null {
  if (lines.length === 0) return "The batch has no Labels to print.";
  for (const { copies } of lines) {
    if (!Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES_PER_LINE) {
      return `Each count must be a whole number from 1 to ${MAX_COPIES_PER_LINE}.`;
    }
  }
  const total = lines.reduce((sum, line) => sum + line.copies, 0);
  if (total > MAX_LABELS_PER_BATCH) {
    return `A batch prints at most ${MAX_LABELS_PER_BATCH} Labels; this one has ${total}.`;
  }
  return null;
}

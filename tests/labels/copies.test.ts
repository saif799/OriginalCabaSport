import { describe, expect, it } from "vitest";
import {
  MAX_COPIES_PER_LINE,
  MAX_LABELS_PER_BATCH,
  batchProblem,
  startingCopies,
} from "@/lib/labels/copies";

describe("startingCopies: how many Labels a colour starts at", () => {
  it("is its pieces in stock, every size added up", () => {
    expect(startingCopies([2, 0, 3])).toBe(5);
  });

  it("is 1 for a colour with nothing in stock, so one can still print", () => {
    expect(startingCopies([0, 0])).toBe(1);
    expect(startingCopies([])).toBe(1);
  });
});

describe("batchProblem: the counts a print request may carry", () => {
  it("accepts whole counts within the bounds", () => {
    expect(batchProblem([{ copies: 1 }, { copies: MAX_COPIES_PER_LINE }])).toBeNull();
  });

  it("refuses an empty batch", () => {
    expect(batchProblem([])).toMatch(/no Labels/i);
  });

  it("refuses a count of 0, a fraction, or over the line's bound", () => {
    expect(batchProblem([{ copies: 0 }])).not.toBeNull();
    expect(batchProblem([{ copies: 1.5 }])).not.toBeNull();
    expect(batchProblem([{ copies: MAX_COPIES_PER_LINE + 1 }])).not.toBeNull();
  });

  it("refuses a batch over its bound, though every line is within its own", () => {
    const lines = Array.from({ length: MAX_LABELS_PER_BATCH / MAX_COPIES_PER_LINE + 1 }, () => ({
      copies: MAX_COPIES_PER_LINE,
    }));
    expect(batchProblem(lines)).toMatch(String(MAX_LABELS_PER_BATCH));
  });
});

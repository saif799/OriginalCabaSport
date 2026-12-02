import { formatDA } from "@/lib/format";

/** "Debt 12 000 DA", or "Owes nothing", so no Debt never reads as "not loaded". */
export function debtLabel(debt: number): string {
  return debt > 0 ? `Debt ${formatDA(debt)}` : "Owes nothing";
}

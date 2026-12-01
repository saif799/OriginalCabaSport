/**
 * Who did something, as records name them (ADR-0015). The Owner is the Owner
 * whether they signed in by password or by PIN. Pure and client-safe.
 */
export type Actor =
  | { kind: "owner" }
  | { kind: "employee"; employeeId: string };

export const OWNER_NAME = "Owner";

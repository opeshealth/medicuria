/** One stock movement of the pharmacy, as its service lists it. */
export type Move = {movementType?: unknown; sourceRef?: unknown; quantity?: unknown; status?: unknown};
/** What the pharmacy put in its own inventory with this stores request (SR-…) as the source: approved, and still waiting for the second person. */
export function registeredFor(requestNo: string, moves: Move[]): {approved: number; waiting: number} {
  const own = moves.filter((m) => m.movementType === "RECEIPT" && String(m.sourceRef ?? "").toUpperCase().split(/[^A-Z0-9-]+/).includes(requestNo.toUpperCase()));
  const sum = (state: string) => own.filter((m) => m.status === state).reduce((n, m) => n + Number(m.quantity ?? 0), 0);
  return {approved: sum("APPROVED"), waiting: sum("PROPOSED")};
}

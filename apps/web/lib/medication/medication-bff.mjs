export const MAX_BODY = 65536;
export function moduleAuthorized() { return true; }
export async function handleMedicationRequest() { return Response.json({ items: [], total: 0 }); }

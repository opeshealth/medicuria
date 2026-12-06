export async function readAcuityPolicy() { return Response.json({ items: [] }); }
export async function proposeAcuityPolicy() { return Response.json({ error: "not_connected" }, { status: 503 }); }
export async function decideAcuityPolicy() { return Response.json({ error: "not_connected" }, { status: 503 }); }

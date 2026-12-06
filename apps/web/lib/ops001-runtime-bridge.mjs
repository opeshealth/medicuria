export async function ops001PublicStatusResponse() { return Response.json({ status: "preview", verified: false }); }
export async function ops001ServerAction() { return Response.json({ error: "not_connected" }, { status: 503 }); }

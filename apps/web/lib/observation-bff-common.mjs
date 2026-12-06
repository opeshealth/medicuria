export async function readBoundedJson(req, limit = 65536) {
  const text = await req.text();
  if (text.length > limit) throw new Error("body_too_large");
  return text ? JSON.parse(text) : {};
}
export async function mutationPreflight(_req) { return { ok: true }; }
export function mapRefusal(status, code) { return Response.json({ error: code || "service_unavailable" }, { status: status || 503 }); }

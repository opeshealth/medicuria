// SYNTHETIC deployment only: analytics-feed reads its bearer from a file named by facility, so this sidecar refreshes that file with a client-credentials token every five minutes.
// Tokens live on the stack's tmpfs volume only. Nothing is committed.
import fs from "node:fs";
const dir = "/run/medicuria/";
const read = name => fs.readFileSync(dir + name, "utf8").trim();
const out = `/feed-token/${read("facility")}`;
async function mint() {
  const body = new URLSearchParams({ grant_type: "client_credentials", client_id: read("client_id"), client_secret: read("client_secret"), audience: read("audience"), medicuria_facility: read("facility") });
  const res = await fetch(read("token_endpoint"), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
  const { access_token: token } = await res.json();
  fs.writeFileSync(out, token, { mode: 0o644 });
  console.log("SYNTHETIC feed token refreshed");
}
for (;;) {
  try { await mint(); } catch (e) { console.error(`feed token refresh failed: ${e.message}`); }
  await new Promise(r => setTimeout(r, 300000));
}

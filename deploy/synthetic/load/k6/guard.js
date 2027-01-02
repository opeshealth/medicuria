/**
 * Where the load test may go. Nothing else decides it: every address, and every redirect, passes through here before a request is sent.
 * Allowed: localhost, 127.0.0.1, medicuria.hospital, or one host that the person who starts the test names in LOAD_TEST_STACK_HOST.
 * The live site and every other address of medicuria.com are refused, also when they are named there.
 * Plain JavaScript without imports, so that k6 and node (guard.test.mjs) run the same code.
 */
export const OWN_HOSTS = ["localhost", "127.0.0.1", "medicuria.hospital"];
/** The sign-in address of the demo. ".test" can never be a public name. */
export const DEMO_ISSUER = "https://oidc-synthetic.test";
const DEMO_ISSUER_HOST = "oidc-synthetic.test";
const LIVE = /(^|\.)medicuria\.com$/;

/** {origin, host, path} of a full address, or null when it is not a plain one (no name or password in it, no odd signs). */
export function parts(address) {
  const m = /^(https?):\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(\/[^\s\\#]*)?$/.exec(String(address));
  if (!m) return null;
  const standard = m[1] === "https" ? "443" : "80";
  const port = m[3] && m[3] !== standard ? ":" + m[3] : "";
  return { scheme: m[1], host: m[2], origin: m[1] + "://" + m[2] + port, path: m[4] || "/" };
}

/** Why this address is refused, or "" when it may be used. */
export function refusal(address, markedHost) {
  const p = parts(address);
  if (!p) return "it is not a plain http or https address";
  if (LIVE.test(p.host.replace(/\.+$/, ""))) return "medicuria.com is the live site and is never load tested";
  const marked = String(markedHost || "").trim();
  if (OWN_HOSTS.indexOf(p.host) < 0 && p.host !== DEMO_ISSUER_HOST && (!marked || p.host !== marked))
    return "only localhost, 127.0.0.1, medicuria.hospital or the host named in LOAD_TEST_STACK_HOST may be tested";
  if (p.scheme !== "https" && p.host !== "localhost" && p.host !== "127.0.0.1") return "it must be https";
  return "";
}

/** The parts of an allowed address; stops the test for any other one. The address itself may hold a sign-in code, so only its host is named. */
export function allowed(address, markedHost) {
  const why = refusal(address, markedHost);
  if (why) {
    const p = parts(address);
    throw new Error("Load test refused" + (p ? " for " + p.host : "") + ": " + why + ".");
  }
  return parts(address);
}

/** The full address behind a Location header or a form action. */
export function target(location, origin) {
  const to = String(location || "");
  if (/^\/(?!\/)/.test(to)) return origin + to;
  return to;
}

/** True for an address inside a building or on this computer. The demo's names must lead to one: on another network they could be anybody's. */
export function privateAddress(ip) {
  const a = String(ip || "").replace(/^::ffff:/, "");
  return /^(10|127)\.\d+\.\d+\.\d+$/.test(a) || /^192\.168\.\d+\.\d+$/.test(a) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(a) ||
    a === "::1" || /^f[cd][0-9a-f]{2}:/i.test(a);
}

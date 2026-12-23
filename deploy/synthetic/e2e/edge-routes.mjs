// SYNTHETIC deployment only: which backend the TLS edge (tls-edge.mjs) sends a request to. Pure, so it can be tested without certificates.

const services = {
  "clinical-api-synthetic.test": { host: "clinical-core", port: 8480 },
  "clinical-cell.synthetic.internal": { host: "clinical-core", port: 8480 },
  "privacy-api-synthetic.test": { host: "privacy-core", port: 8132 },
  "scheduling-api-synthetic.test": { host: "scheduling-core", port: 8102 },
  "ops-api-synthetic.test": { host: "operations-core", port: 8094 },
  "hr-api-synthetic.test": { host: "hr-payroll-core", port: 8103 },
  "nutrition-api-synthetic.test": { host: "nutrition-core", port: 8095 },
  "analytics-api-synthetic.test": { host: "analytics-core", port: 8098 },
  "audit-api-synthetic.test": { host: "audit-core", port: 8097 },
  "content-api-synthetic.test": { host: "clinical-content-core", port: 8096 },
  "fleet-api-synthetic.test": { host: "cell-lifecycle-core", port: 8100 },
  "integrations-api-synthetic.test": { host: "integration-management-core", port: 8135 },
  "offline-api-synthetic.test": { host: "offline-sync-core", port: 8099 },
  "programmes-api-synthetic.test": { host: "programmes-core", port: 8137 },
  "reliability-api-synthetic.test": { host: "reliability-core", port: 8101 },
  "pharmacy-api-synthetic.test": { host: "pharmacy-core", port: 8104 },
  "insurance-api-synthetic.test": { host: "insurance-core", port: 8120 },
  "specialty-api-synthetic.test": { host: "specialty-core", port: 8117 },
  "referrals-api-synthetic.test": { host: "referrals-core", port: 8116 },
  "portal-api-synthetic.test": { host: "portal-core", port: 8118 },
};

/** The issuer's own name and port on the private network; its certificate is for this name (init/secrets.sh). */
export const ISSUER_UPSTREAM = Object.freeze({ tls: true, host: "oidc-synthetic.test", port: 443 });
/** Staff sign-in pages (services/staff-signin): staff ID with password or PIN. Its /internal back channel is for the issuer only. */
export const STAFF_SIGNIN_UPSTREAM = Object.freeze({ host: "staff-signin", port: 8095 });
const STAFF_SIGNIN_PREFIX = "/staff-signin";

// Paths on the web host that go to a service instead of the web app, so the phone apps reach what they use through one public address.
const WEB_PATHS = [
  ["/api/v1/portal", services["portal-api-synthetic.test"]],
  ["/api/v1/hr", services["hr-api-synthetic.test"]],
  ["/api/v1/offline", services["offline-api-synthetic.test"]],
];
/** The web app is built without knowing the hospital's sign-in address, so its policy lets a form go to any https address. Here that address is
 * known: only it stays allowed. A policy that already names its issuer, or an address that is not https, is left as it is. */
export function closeFormAction(policy, issuer) {
  let origin;
  try { const u = new URL(issuer); if (u.protocol !== "https:" || u.username || u.password) return policy; origin = u.origin; } catch { return policy; }
  return policy.replace(/form-action 'self' https:(?=;|$)/, `form-action 'self' ${origin}`);
}
const under = (url, prefix) => url === prefix || url.startsWith(prefix + "/") || url.startsWith(prefix + "?");
// A dot segment, a doubled slash or an escaped dot, slash or backslash could step out of a path route upstream, so path routes refuse them.
const unsafe = (url) => /\/\.{1,2}(\/|$)|\/\/|%2e|%2f|%5c|\\/i.test(url.split("?")[0]);

/** Returns pick(host, url) -> {host, port, path, tls?} or null (answered 421). host is the Host header's name, lower case, without port.
 * The issuer is served under its own path on the web host only when issuer names that host (for example https://app.medicuria.com/oidc);
 * the prefix is removed, because the issuer serves discovery, /jwks, /authorize and /token at its root.
 * publishedOnly: the listener other devices reach answers for the web host only; the services' own names work on the private network only. */
export function edgeRoutes({ webHost, issuer, staffSignin = false, publishedOnly = false }) {
  const routes = { ...(publishedOnly ? {} : services), [webHost]: { host: "web", port: 3000 } };
  const named = new URL(issuer || "https://oidc-synthetic.test");
  const issuerPrefix = named.hostname === webHost && named.pathname.length > 1 ? named.pathname.replace(/\/$/, "") : null;
  return function pick(host, url) {
    if (!url.startsWith("/")) return null;
    if (host === webHost) {
      if (issuerPrefix && under(url, issuerPrefix)) {
        if (unsafe(url)) return null;
        const rest = url.slice(issuerPrefix.length);
        return { ...ISSUER_UPSTREAM, path: rest.startsWith("/") ? rest : "/" + rest };
      }
      if (staffSignin && under(url, STAFF_SIGNIN_PREFIX)) {
        const rest = url.slice(STAFF_SIGNIN_PREFIX.length) || "/";
        if (unsafe(url) || /%/.test(rest.split("?")[0]) || /^\/internal(\/|\?|$)/i.test(rest)) return null;
        return { ...STAFF_SIGNIN_UPSTREAM, path: rest.startsWith("/") ? rest : "/" + rest };
      }
      for (const [prefix, route] of WEB_PATHS) if (under(url, prefix)) return unsafe(url) ? null : { ...route, path: url };
    }
    const route = routes[host];
    return route ? { ...route, path: url } : null;
  };
}

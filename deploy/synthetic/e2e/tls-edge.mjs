// SYNTHETIC deployment only: terminates TLS for the browser and the web BFF, routing by Host to plain-HTTP backends on the private compose network.
// The web BFFs refuse non-https upstream origins, so the stack needs a TLS edge. Certificates come from the stack's throw-away CA.
import fs from "node:fs";
import https from "node:https";
import http from "node:http";
import http2 from "node:http2";
import { WEB_HOST, writeAuthNavigationError } from "./auth-navigation.mjs";
import { closeFormAction, edgeRoutes } from "./edge-routes.mjs";
import { writeUpdatingPage } from "./updating-page.mjs";
import { clientAddress } from "./client-address.mjs";

const dir = "/run/medicuria/";
const PUBLIC_PORT = /^[0-9]{2,5}$/.test(process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "") ? process.env.MEDICURIA_SYNTHETIC_WEB_PORT : "13443";
const ISSUER = process.env.MEDICURIA_SYNTHETIC_ISSUER || "https://oidc-synthetic.test";
const routing = { webHost: WEB_HOST, issuer: process.env.MEDICURIA_SYNTHETIC_ISSUER, staffSignin: process.env.MEDICURIA_SYNTHETIC_STAFF_SIGNIN === "1" };
const privatePick = edgeRoutes(routing), publishedPick = edgeRoutes({ ...routing, publishedOnly: true });
// The compose file publishes this port to other devices. It serves the web host only; 443, 8443 and the public port number stay on the private network.
const PUBLISHED_PORT = 8444;
// Install setting, on only where nothing but the hospital's own reverse proxy can reach the published port (compose.live.yaml).
const BEHIND_PROXY = process.env.MEDICURIA_EDGE_BEHIND_PROXY === "1";
// Largest request body taken from another device (install setting). Uploads are limited further by the service that stores them.
const MAX_BODY = Number(process.env.MEDICURIA_EDGE_MAX_BODY_BYTES || "209715200") || 209715200;

// Install settings (docs/operations/PERFORMANCE-TUNING.md). HTTP/2 lets a browser load every chunk and API call over one connection instead of
// queueing behind six HTTP/1.1 connections; HTTP/1.1 clients are still served. Upstream connections are kept alive and reused.
const HTTP2 = (process.env.MEDICURIA_EDGE_HTTP2 || "1") !== "0";
const KEEPALIVE_SOCKETS = Number(process.env.MEDICURIA_EDGE_UPSTREAM_SOCKETS || "64") || 64;
const STATIC_CACHE = process.env.MEDICURIA_EDGE_STATIC_CACHE_CONTROL || "public, max-age=31536000, immutable";
const tlsOptions = { pfx: fs.readFileSync(dir + "tls.p12"), passphrase: fs.readFileSync(dir + "tls.pass", "utf8").trim() };
// Read once: a synchronous disk read on every proxied request stalls the edge's single thread.
const CA = fs.existsSync(dir + "ca.pem") ? fs.readFileSync(dir + "ca.pem") : undefined;
// The web app closes a connection that was idle for 5 s. The edge must let go of it first: a request sent on one that is just closing fails
// and staff see an error (502). `timeout` closes idle connections only; a slow answer is not cut off.
const UPSTREAM_IDLE_MS = Number(process.env.MEDICURIA_EDGE_UPSTREAM_IDLE_MS || "4000") || 4000;
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: KEEPALIVE_SOCKETS, keepAliveMsecs: 15000, timeout: UPSTREAM_IDLE_MS });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: KEEPALIVE_SOCKETS, keepAliveMsecs: 15000, timeout: UPSTREAM_IDLE_MS, ca: CA });
// Headers that belong to one connection: never forwarded, and forbidden in an HTTP/2 response.
const HOP = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "http2-settings", "te"]);
const clean = (h) => Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(":") && !HOP.has(k.toLowerCase())));

const handler = (req, res, pick, published) => {
    const hostHeader = req.headers[":authority"] || req.headers.host || "";
    const inbound = { ...clean(req.headers), host: hostHeader };
    // auth-navigation reads host and url only; HTTP/2 pseudo-headers would make its Headers() throw.
    const view = { headers: inbound, url: req.url };
    const route = pick(hostHeader.split(":")[0].toLowerCase(), req.url || "/");
    if (!route) { res.statusCode = 421; res.end(); return; }
    if (published && Number(req.headers["content-length"] || 0) > MAX_BODY) { res.statusCode = 413; res.end(); return; }
    const headers = { ...inbound, "x-forwarded-proto": "https", "x-forwarded-host": hostHeader };
    // Staff sign-in limits tries per device address: it gets the address this edge saw, or the one the hospital's own proxy in front of the
    // published port saw (install setting, off by default). Never one the browser wrote.
    if (route.host === "staff-signin") headers["x-forwarded-for"] = clientAddress(req.socket.remoteAddress, req.headers["x-forwarded-for"], published && BEHIND_PROXY);
    // The issuer speaks TLS with a certificate from this stack's CA, for its own name; it is checked, never skipped.
    if (route.tls) headers.host = route.host;
    const request = route.tls
      ? (options, cb) => https.request({ ...options, servername: route.host, ca: CA, agent: httpsAgent }, cb)
      : (options, cb) => http.request({ ...options, agent: httpAgent }, cb);
    // Under HTTP/2 the browser resets streams it no longer needs (cancelled prefetches, navigations). Writing to a reset stream throws, and an
    // unhandled throw or 'error' here would stop the whole edge (every later request: connection refused). A gone client only ends its own exchange.
    const gone = () => res.destroyed || res.writableEnded || (res.stream && (res.stream.destroyed || res.stream.closed));
    const proxy = request({ host: route.host, port: route.port, method: req.method, path: route.path, headers }, (up) => {
      up.on("error", () => { if (!gone()) res.destroy(); });
      if (gone()) { up.resume(); return; }
      try {
        if (writeAuthNavigationError(view, res, up.statusCode || 502, up.headers)) {
          up.resume();
          return;
        }
        const out = clean(up.headers);
        // Build-hashed Next.js assets never change under the same name: let browsers keep them instead of asking again on every page.
        if ((req.url || "").startsWith("/_next/static/") && (up.statusCode || 0) === 200) out["cache-control"] = STATIC_CACHE;
        if (route.host === "web" && typeof out["content-security-policy"] === "string") out["content-security-policy"] = closeFormAction(out["content-security-policy"], ISSUER);
        res.writeHead(up.statusCode || 502, out);
        up.pipe(res);
      } catch (e) {
        up.resume();
        if (!gone()) res.destroy();
      }
    });
    proxy.on("error", () => {
      if (gone()) return;
      try {
        if (!res.headersSent && writeAuthNavigationError(view, res, 502)) return;
        // The web app or the sign-in does not answer: a release is restarting it.
        if (!res.headersSent && writeUpdatingPage({ method: req.method, url: req.url, headers: inbound }, res)) return;
        if (!res.headersSent) res.writeHead(502);
        res.end();
      } catch { /* the client already left */ }
    });
    req.on("error", () => proxy.destroy());
    res.on("error", () => proxy.destroy());
    res.on("close", () => { if (!res.writableFinished) proxy.destroy(); });
    if (published) {
      // A body sent without its length is counted as it arrives.
      let received = 0;
      req.on("data", (chunk) => {
        received += chunk.length;
        if (received <= MAX_BODY) return;
        req.unpipe(proxy); proxy.destroy();
        if (!gone() && !res.headersSent) { res.statusCode = 413; res.end(); } else if (!gone()) res.destroy();
      });
    }
    req.pipe(proxy);
};
const guarded = (published) => (req, res) => {
  try { handler(req, res, published ? publishedPick : privatePick, published); }
  catch (e) { console.error("SYNTHETIC tls edge request failed", e && e.code); try { if (!res.headersSent) res.writeHead(502); res.end(); } catch { /* client gone */ } }
};
// The web server calls the services through this edge over HTTP/1.1. Node closes an idle connection after 5 seconds, so nearly every page load
// began with a new TLS handshake for each of its calls. An idle connection now stays open a little over a minute.
const KEEPALIVE_MS = Math.max(1000, Number(process.env.MEDICURIA_EDGE_KEEPALIVE_MS) || 65000);
const listener = (published) => {
  const server = HTTP2 ? http2.createSecureServer({ ...tlsOptions, allowHTTP1: true }, guarded(published)) : https.createServer(tlsOptions, guarded(published));
  server.keepAliveTimeout = KEEPALIVE_MS;
  // A broken connection or session (reset, bad TLS hello, protocol error) is that client's problem, never the edge's.
  server.on("sessionError", () => {});
  server.on("clientError", (_e, socket) => { try { socket.destroy(); } catch { /* already closed */ } });
  server.on("tlsClientError", () => {});
  return server;
};
// 443 serves the private cell origin: the BFF requires an https origin with no port. The public port is also served inside the network,
// so a service can reach an issuer named with that port (for example https://medicuria.hospital:13443/oidc on a demo machine).
listener(true).listen(PUBLISHED_PORT, () => console.log(`published tls edge on ${PUBLISHED_PORT}`));
for (const port of new Set([8443, 443, ...(PUBLIC_PORT === "8080" || PUBLIC_PORT === String(PUBLISHED_PORT) ? [] : [Number(PUBLIC_PORT)])])) listener(false).listen(port, () => console.log(`SYNTHETIC tls edge on ${port}`));
// Plain HTTP is never served: a request that arrives without TLS is sent to the https address of the web host, and nothing else is answered.
http.createServer((req, res) => {
  const host = (req.headers.host || "").split(":")[0].toLowerCase();
  if (host !== WEB_HOST || !(req.url || "").startsWith("/") || (req.url || "").startsWith("//")) { res.statusCode = 421; res.end(); return; }
  res.writeHead(308, { Location: `https://${WEB_HOST}${PUBLIC_PORT === "443" ? "" : ":" + PUBLIC_PORT}${req.url}`, "Content-Length": "0" });
  res.end();
}).listen(8080, () => console.log("SYNTHETIC http redirect on 8080"));

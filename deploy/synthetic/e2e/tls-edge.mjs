// SYNTHETIC deployment only: terminates TLS for the browser and the web BFF, routing by Host to plain-HTTP backends on the private compose network.
// The web BFFs refuse non-https upstream origins, so the stack needs a TLS edge. Certificates come from the stack's throw-away CA.
import fs from "node:fs";
import https from "node:https";
import http from "node:http";
import { WEB_HOST, writeAuthNavigationError } from "./auth-navigation.mjs";
import { edgeRoutes } from "./edge-routes.mjs";

const dir = "/run/medicuria/";
const PUBLIC_PORT = /^[0-9]{2,5}$/.test(process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "") ? process.env.MEDICURIA_SYNTHETIC_WEB_PORT : "13443";
const pick = edgeRoutes({ webHost: WEB_HOST, issuer: process.env.MEDICURIA_SYNTHETIC_ISSUER, staffSignin: process.env.MEDICURIA_SYNTHETIC_STAFF_SIGNIN === "1" });

const listener = (port) => https.createServer(
  { pfx: fs.readFileSync(dir + "tls.p12"), passphrase: fs.readFileSync(dir + "tls.pass", "utf8").trim() },
  (req, res) => {
    const hostHeader = req.headers.host || "";
    const route = pick(hostHeader.split(":")[0].toLowerCase(), req.url || "/");
    if (!route) { res.statusCode = 421; res.end(); return; }
    const headers = { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": hostHeader };
    // Staff sign-in limits tries per device address: it gets the address this edge saw, never one the browser wrote.
    if (route.host === "staff-signin") headers["x-forwarded-for"] = req.socket.remoteAddress || "";
    // The issuer speaks TLS with a certificate from this stack's CA, for its own name; it is checked, never skipped.
    if (route.tls) headers.host = route.host;
    const request = route.tls
      ? (options, cb) => https.request({ ...options, servername: route.host, ca: fs.readFileSync(dir + "ca.pem") }, cb)
      : http.request;
    const proxy = request({ host: route.host, port: route.port, method: req.method, path: route.path, headers }, (up) => {
      if (writeAuthNavigationError(req, res, up.statusCode || 502, up.headers)) {
        up.resume();
        return;
      }
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    });
    proxy.on("error", () => {
      if (!res.headersSent && writeAuthNavigationError(req, res, 502)) return;
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(proxy);
  },
);
// 443 serves the private cell origin: the BFF requires an https origin with no port. The public port is also served inside the network,
// so a service can reach an issuer named with that port (for example https://medicuria.hospital:13443/oidc on a demo machine).
for (const port of new Set([8443, 443, ...(PUBLIC_PORT === "8080" ? [] : [Number(PUBLIC_PORT)])])) listener(port).listen(port, () => console.log(`SYNTHETIC tls edge on ${port}`));
// Plain HTTP is never served: a request that arrives without TLS is sent to the https address of the web host, and nothing else is answered.
http.createServer((req, res) => {
  const host = (req.headers.host || "").split(":")[0].toLowerCase();
  if (host !== WEB_HOST || !(req.url || "").startsWith("/") || (req.url || "").startsWith("//")) { res.statusCode = 421; res.end(); return; }
  res.writeHead(308, { Location: `https://${WEB_HOST}${PUBLIC_PORT === "443" ? "" : ":" + PUBLIC_PORT}${req.url}`, "Content-Length": "0" });
  res.end();
}).listen(8080, () => console.log("SYNTHETIC http redirect on 8080"));

// SYNTHETIC deployment only: terminates TLS for the browser and the web BFF, routing by Host to plain-HTTP backends on the private compose network.
// The web BFFs refuse non-https upstream origins, so the stack needs a TLS edge. Certificates come from the stack's throw-away CA.
import fs from "node:fs";
import https from "node:https";
import http from "node:http";
import { WEB_HOST, writeAuthNavigationError } from "./auth-navigation.mjs";

const routes = {
  [WEB_HOST]: { host: "web", port: 3000 },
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
const dir = "/run/medicuria/";
const listener = (port) => https.createServer(
  { pfx: fs.readFileSync(dir + "tls.p12"), passphrase: fs.readFileSync(dir + "tls.pass", "utf8").trim() },
  (req, res) => {
    const hostHeader = req.headers.host || "";
    const route = routes[hostHeader.split(":")[0].toLowerCase()];
    if (!route) { res.statusCode = 421; res.end(); return; }
    const headers = { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": hostHeader };
    const proxy = http.request({ host: route.host, port: route.port, method: req.method, path: req.url, headers }, (up) => {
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
// 443 serves the private cell origin: the BFF requires an https origin with no port.
for (const port of [8443, 443]) listener(port).listen(port, () => console.log(`SYNTHETIC tls edge on ${port}`));

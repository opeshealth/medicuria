// SYNTHETIC deployment only: terminates TLS for the browser and the web BFF, routing by Host to plain-HTTP backends on the private compose network.
// The web BFFs refuse non-https upstream origins, so the stack needs a TLS edge. Certificates come from the stack's throw-away CA.
import fs from "node:fs";
import https from "node:https";
import http from "node:http";

const routes = {
  "web-synthetic.test": { host: "web", port: 3000 },
  "clinical-api-synthetic.test": { host: "clinical-core", port: 8480 },
  "scheduling-api-synthetic.test": { host: "scheduling-core", port: 8102 },
  "ops-api-synthetic.test": { host: "operations-core", port: 8094 },
  "hr-api-synthetic.test": { host: "hr-payroll-core", port: 8097 },
  "nutrition-api-synthetic.test": { host: "nutrition-core", port: 8095 },
};
const dir = "/run/synqoria/";
const server = https.createServer(
  { pfx: fs.readFileSync(dir + "tls.p12"), passphrase: fs.readFileSync(dir + "tls.pass", "utf8").trim() },
  (req, res) => {
    const hostHeader = req.headers.host || "";
    const route = routes[hostHeader.split(":")[0].toLowerCase()];
    if (!route) { res.statusCode = 421; res.end(); return; }
    const headers = { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": hostHeader };
    const proxy = http.request({ host: route.host, port: route.port, method: req.method, path: req.url, headers }, (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    });
    proxy.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(proxy);
  },
);
server.listen(8443, () => console.log("SYNTHETIC tls edge on 8443"));

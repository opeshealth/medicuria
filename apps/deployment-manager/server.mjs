import {createHash, randomBytes} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(directory, "dist");
const port = Number(process.env.PORT || 3000);
// Loopback unless the operator names another address: the preview holds deployment controls and must not face the network by default.
const host = process.env.SEDM_BIND_HOST || "127.0.0.1";
const MAX_BODY_BYTES = 1048576;

const requireBootstrapLogin = process.env.SEDM_REQUIRE_BOOTSTRAP_LOGIN === "true";
const configuredBootstrapToken = process.env.SEDM_BOOTSTRAP_TOKEN || "";
const csrfToken = randomBytes(24).toString("hex");
let sessionActive = !requireBootstrapLogin;

const ISSUE_71_MODULES = [
  "M07", "M08", "M09", "M10", "M11", "M12", "M13",
  "M14", "M15", "M17", "M18", "M19", "M20", "M36"
];

let operations = [];
let draft = {version: 0, configuration: "", updatedAt: new Date().toISOString()};

function hasInlineSecret(value) {
  if (Array.isArray(value)) return value.some(hasInlineSecret);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, entry]) => {
    if (/^(password|token|privateKey|clientSecret|bootstrapToken|accessToken|refreshToken)$/i.test(key)) {
      return true;
    }
    return hasInlineSecret(entry);
  });
}

function sha256(input) {
  return createHash("sha256").update(input).digest("hex");
}

function toolAvailable(name) {
  try {
    execFileSync("which", [name], {stdio: "ignore"});
    return true;
  } catch {
    return false;
  }
}

function buildInventory() {
  return {
    baseline: {
      product: "Medicuria",
      version: "0.63.0",
      mode: "local-preview-stub",
      canonicalModules: 40,
      canonicalScreens: 261
    },
    deployableServices: [
      {
        name: "web-workstation",
        runtime: "node-22",
        database: {schemas: ["identity_sessions"]},
        networkPorts: [{name: "http", port: 3000, tlsTerminatedAtIngress: true}],
        migrations: ["identity-session-schema"],
        sourceDependencies: [{type: "oidc", required: true}]
      },
      {
        name: "clinical-core",
        runtime: "java-25",
        database: {engine: "postgresql", version: "18.6", schemas: ["clinical", "triage", "observations"]},
        networkPorts: [{name: "http", port: 8480}],
        migrations: ["V001__clinical_core.sql"],
        sourceDependencies: [{type: "oidc", required: true}]
      },
      {
        name: "operations-core",
        runtime: "java-25",
        database: {engine: "postgresql", version: "18.6", schemas: ["operations", "billing", "mortuary"]},
        networkPorts: [{name: "http", port: 8481}],
        migrations: ["V001__operations_core.sql"],
        sourceDependencies: [{type: "oidc", required: true}]
      },
      {
        name: "identity-access",
        runtime: "java-25",
        database: {engine: "postgresql", version: "18.6", schemas: ["identity", "grants", "audit"]},
        networkPorts: [{name: "http", port: 8482}],
        migrations: ["V001__identity_rls.sql"],
        sourceDependencies: [{type: "oidc", required: true}]
      }
    ],
    deploymentProfiles: [
      "standalone-standard",
      "enterprise-ha",
      "mission-critical",
      "private-cloud",
      "air-gapped"
    ],
    productionReleaseGates: {
      productionAuthorized: false,
      clinicalRelease: "DENIED",
      issue71Modules: ISSUE_71_MODULES,
      blockers: [
        "local_preview_mode_no_live_cluster",
        "independent_clinical_acceptance_required",
        "host_changes_not_authorized"
      ]
    },
    securityRequirements: {
      oidcRequired: true,
      kmsRequired: true,
      tlsRequired: true,
      postgresForceRls: true,
      inlineCredentialsAllowed: false
    },
    missingDeploymentComponents: [
      "live_kubernetes_cluster_adapter",
      "live_postgresql_libpq_service",
      "hardware_kms_provider"
    ]
  };
}

function buildDiscovery() {
  const networkMap = os.networkInterfaces();
  const interfaces = Object.entries(networkMap).flatMap(([name, addrs]) =>
    (addrs || []).map(addr => ({
      name,
      family: addr.family,
      internal: addr.internal
    }))
  );
  return {
    os: `${os.type()} ${os.release()}`,
    architecture: os.arch(),
    logicalCPUs: os.cpus().length,
    cpuModel: os.cpus()[0]?.model || "unknown",
    MemTotalBytes: os.totalmem(),
    MemAvailableBytes: os.freemem(),
    capacityQualified: false,
    observedAt: new Date().toISOString(),
    interfaces,
    tools: {
      node: true,
      kubectl: toolAvailable("kubectl"),
      helm: toolAvailable("helm"),
      psql: toolAvailable("psql"),
      docker: toolAvailable("docker")
    },
    unobserved: [
      "storage_iops_and_raid",
      "backup_restore_rehearsal",
      "hsm_or_kms_custody",
      "live_oidc_issuer_reachability"
    ]
  };
}

function runPreflight(config) {
  const spec = config && typeof config.spec === "object" ? config.spec : {};
  const hospital = spec.hospital && typeof spec.hospital === "object" ? spec.hospital : {};
  const network = spec.network && typeof spec.network === "object" ? spec.network : {};
  const nodes = Array.isArray(spec.nodes) ? spec.nodes : [];
  const security = spec.security && typeof spec.security === "object" ? spec.security : {};
  const backups = spec.backups && typeof spec.backups === "object" ? spec.backups : {};
  const installation = spec.installation && typeof spec.installation === "object" ? spec.installation : {};
  const release = spec.release && typeof spec.release === "object" ? spec.release : {};

  const checks = [];
  checks.push({
    id: "hospital-metadata",
    status: hospital.name && hospital.country && hospital.timezone ? "PASS" : "FAIL",
    message: hospital.name && hospital.country && hospital.timezone
      ? `Hospital "${hospital.name}" (${hospital.country}, ${hospital.timezone}) specified.`
      : "Hospital name, two-letter country code, and IANA timezone are required."
  });
  checks.push({
    id: "network-tls",
    status: network.hostname && network.tlsEnabled === true ? "PASS" : "FAIL",
    message: network.hostname && network.tlsEnabled === true
      ? `TLS enabled for hostname "${network.hostname}".`
      : "Hospital hostname and TLS encryption are required."
  });
  if (spec.profile === "air-gapped" && network.internetRequired === true) {
    checks.push({
      id: "air-gap-policy",
      status: "FAIL",
      message: "Air-gapped profile cannot require internet access."
    });
  }
  checks.push({
    id: "node-topology",
    status: nodes.length > 0 && nodes.every(n => n && n.name && n.address && Array.isArray(n.roles) && n.roles.length > 0)
      ? "PASS"
      : "FAIL",
    message: nodes.length > 0
      ? `${nodes.length} server node(s) declared in draft topology.`
      : "At least one server node with assigned roles is required."
  });
  checks.push({
    id: "security-controls",
    status: security.oidcEnabled === true && security.kmsRequired === true && security.tlsRequired === true && Boolean(security.secretProvider)
      ? "PASS"
      : "WARNING",
    message: security.secretProvider
      ? `OIDC, KMS, TLS enabled with secret provider "${security.secretProvider}".`
      : "Provide an approved secret provider reference (OIDC/KMS/TLS remain mandatory)."
  });
  checks.push({
    id: "backup-reference",
    status: backups.enabled === true && typeof backups.destinationRef === "string" && backups.destinationRef.startsWith("secret://")
      ? "PASS"
      : "FAIL",
    message: "Backup destination must use a secret:// reference; restoration remains unverified until rehearsed."
  });
  checks.push({
    id: "release-digests",
    status: /^[a-fA-F0-9]{64}$/.test(String(installation.valuesSHA256 || "")) && /^[a-fA-F0-9]{64}$/.test(String(release.manifestSHA256 || ""))
      ? "PASS"
      : "UNVERIFIED",
    message: "Reviewed Helm values SHA-256 and release manifest SHA-256 are required before production planning."
  });
  checks.push({
    id: "live-infrastructure-boundary",
    status: "BLOCKED",
    message: "Local preview API active — no live Kubernetes cluster, PostgreSQL server, or host-change authority is attached."
  });

  return {
    checks,
    acceptance: {
      productionAuthorized: false,
      clinicalRelease: "DENIED",
      blockers: [
        "local_preview_mode_no_live_cluster",
        "independent_clinical_acceptance_required"
      ]
    }
  };
}

function sendJson(response, status, payload, extraHeaders = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      const error = new Error("payload_too_large");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error("invalid_json");
    error.status = 400;
    throw error;
  }
}

/** "fr" or "en" only: never echoes header text into the page. */
function pageLanguage(request) {
  const cookie = /(?:^|;\s*)dm_lang=(en|fr)(?:;|$)/.exec(request.headers.cookie || "");
  if (cookie) return cookie[1];
  return /^\s*fr(?:[-_,;]|$)/i.test(request.headers["accept-language"] || "") ? "fr" : "en";
}

const staticRoutes = {
  "/": {file: "index.html", type: "text/html; charset=utf-8"},
  "/index.html": {file: "index.html", type: "text/html; charset=utf-8"},
  "/assets/app.js": {file: "assets/app.js", type: "text/javascript; charset=utf-8"},
  "/assets/styles.css": {file: "assets/styles.css", type: "text/css; charset=utf-8"}
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);

    if (url.pathname === "/api/session" && request.method === "POST") {
      const payload = await readJsonBody(request);
      const token = typeof payload.token === "string" ? payload.token.trim() : "";
      if (!token || (configuredBootstrapToken && token !== configuredBootstrapToken)) {
        return sendJson(response, 401, {error: "identity_denied"});
      }
      sessionActive = true;
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      return sendJson(
        response,
        200,
        {csrfToken, expiresAt},
        {"Set-Cookie": "sedm_session=active; Path=/; HttpOnly; SameSite=Lax"}
      );
    }

    if (url.pathname.startsWith("/api/")) {
      if (!sessionActive) {
        return sendJson(response, 401, {error: "session_expired"});
      }
      if ((request.method === "POST" || request.method === "PUT") && request.headers["x-csrf-token"] !== csrfToken) {
        return sendJson(response, 403, {error: "csrf_denied"});
      }

      if (url.pathname === "/api/status" && request.method === "GET") {
        return sendJson(response, 200, {
          version: "0.63.0-local-preview",
          commissioned: false,
          csrfToken,
          operations,
          allowHostChanges: false,
          acceptance: {
            productionAuthorized: false,
            clinicalRelease: "DENIED",
            blockers: [
              "local_preview_mode_no_live_cluster",
              "independent_clinical_acceptance_required"
            ]
          }
        });
      }

      if (url.pathname === "/api/inventory" && request.method === "GET") {
        return sendJson(response, 200, buildInventory());
      }

      if (url.pathname === "/api/operations" && request.method === "GET") {
        return sendJson(response, 200, operations);
      }

      if (url.pathname === "/api/draft" && request.method === "GET") {
        return sendJson(response, 200, draft);
      }

      if (url.pathname === "/api/draft" && request.method === "PUT") {
        const update = await readJsonBody(request);
        if (typeof update.version !== "number" || typeof update.configuration !== "string") {
          return sendJson(response, 400, {error: "invalid_draft_request"});
        }
        let parsed;
        try {
          parsed = JSON.parse(update.configuration);
        } catch {
          return sendJson(response, 422, {error: "invalid_configuration_json"});
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return sendJson(response, 422, {error: "configuration_object_required"});
        }
        if (hasInlineSecret(parsed)) {
          return sendJson(response, 422, {error: "inline_credentials_prohibited"});
        }
        if (update.version !== draft.version) {
          return sendJson(response, 409, {error: "draft_version_conflict"});
        }
        draft = {
          version: draft.version + 1,
          configuration: update.configuration,
          updatedAt: new Date().toISOString()
        };
        return sendJson(response, 200, draft);
      }

      if (url.pathname === "/api/discovery" && request.method === "GET") {
        return sendJson(response, 200, buildDiscovery());
      }

      if (url.pathname === "/api/preflight" && request.method === "POST") {
        const config = await readJsonBody(request);
        if (!config || typeof config !== "object" || Array.isArray(config)) {
          return sendJson(response, 422, {error: "configuration_object_required"});
        }
        if (hasInlineSecret(config)) {
          return sendJson(response, 422, {error: "inline_credentials_prohibited"});
        }
        return sendJson(response, 200, runPreflight(config));
      }

      if (url.pathname === "/api/plan" && request.method === "POST") {
        const config = await readJsonBody(request);
        if (!config || typeof config !== "object" || Array.isArray(config)) {
          return sendJson(response, 422, {error: "configuration_object_required"});
        }
        if (hasInlineSecret(config)) {
          return sendJson(response, 422, {error: "inline_credentials_prohibited"});
        }
        const now = new Date().toISOString();
        const serialized = JSON.stringify(config);
        const planDigest = sha256(serialized);
        const id = `op-${now.slice(0, 10).replace(/-/g, "")}-${planDigest.slice(0, 8)}`;
        const stateHash = sha256(`${id}:PLANNED:${planDigest}`);
        const operation = {
          id,
          kind: "install",
          actor: "local-preview-admin",
          fingerprint: planDigest.slice(0, 16),
          planDigest,
          config,
          state: "PLANNED",
          createdAt: now,
          updatedAt: now,
          steps: [
            {id: "validate-schema", action: "Validate deployment specification", dependsOn: [], state: "PLANNED", mutating: false},
            {id: "verify-artifacts", action: "Verify signed release artifacts", dependsOn: ["validate-schema"], state: "PLANNED", mutating: false},
            {id: "apply-cell", action: "Apply hospital cell release", dependsOn: ["verify-artifacts"], state: "PLANNED", mutating: true}
          ],
          audit: [
            {
              at: now,
              actor: "local-preview-admin",
              event: "PLAN_CREATED",
              previousHash: "0".repeat(64),
              stateHash,
              hash: sha256(`${now}:PLAN_CREATED:${stateHash}`)
            }
          ]
        };
        operations = [operation, ...operations.filter(item => item.id !== id)];
        return sendJson(response, 201, operation);
      }

      if (url.pathname === "/api/execute" && request.method === "POST") {
        const payload = await readJsonBody(request);
        if (!payload.operationId) {
          return sendJson(response, 400, {error: "operation_id_required"});
        }
        const existing = operations.find(item => item.id === payload.operationId);
        if (!existing) {
          return sendJson(response, 404, {error: "operation_not_found"});
        }
        return sendJson(response, 403, {error: "host_changes_not_authorized"});
      }

      if (url.pathname === "/api/cancel" && request.method === "POST") {
        const payload = await readJsonBody(request);
        if (!payload.operationId) {
          return sendJson(response, 400, {error: "operation_id_required"});
        }
        const existing = operations.find(item => item.id === payload.operationId);
        if (!existing) {
          return sendJson(response, 404, {error: "operation_not_found"});
        }
        const now = new Date().toISOString();
        operations = operations.map(item =>
          item.id === payload.operationId
            ? {...item, state: "CANCELLED", updatedAt: now}
            : item
        );
        return sendJson(response, 202, {status: "cancellation requested", operationId: payload.operationId});
      }

      if (url.pathname === "/api/cluster" && request.method === "GET") {
        const operationId = url.searchParams.get("operationId");
        if (!operationId) {
          return sendJson(response, 400, {error: "operation_id_required"});
        }
        return sendJson(response, 503, {error: "approved_cluster_unavailable"});
      }

      if (url.pathname === "/api/database" && request.method === "GET") {
        const view = url.searchParams.get("view") || "status";
        if (!["status", "verify", "replication"].includes(view)) {
          return sendJson(response, 400, {error: "invalid_database_view"});
        }
        return sendJson(response, 503, {error: "approved_database_unavailable"});
      }

      return sendJson(response, 404, {error: "not_found"});
    }

    const staticAsset = staticRoutes[url.pathname];
    if (staticAsset) {
      const content = await readFile(path.join(distDir, staticAsset.file));
      response.writeHead(200, {"Content-Type": staticAsset.type, "Cache-Control": "no-cache", ...(staticAsset.file === "index.html" ? {"Vary": "Cookie, Accept-Language"} : {})});
      // The page starts in the person's language: their saved choice (cookie), else the browser's (audit I18N-09).
      return response.end(staticAsset.file === "index.html" ? content.toString("utf8").replace('<html lang="en">', `<html lang="${pageLanguage(request)}">`) : content);
    }

    if (/^\/assets\/fonts\/inter\/InterVariable(?:-Italic)?\.woff2$/.test(url.pathname)) {
      try {
        const content = await readFile(path.join(distDir, url.pathname.slice(1)));
        response.writeHead(200, {"Content-Type": "font/woff2", "Cache-Control": "public, max-age=86400"});
        return response.end(content);
      } catch {
        response.writeHead(404);
        return response.end();
      }
    }

    response.writeHead(404, {"Content-Type": "text/plain; charset=utf-8"});
    response.end("Not Found");
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 500;
    const message = error instanceof Error ? error.message : "internal_error";
    sendJson(response, status, {error: message});
  }
});

server.listen(port, host, () => {
  console.log(`Medicuria Enterprise Deployment Manager listening on http://${host}:${port}`);
});

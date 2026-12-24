// Data model of the installation wizard: its pages and steps, reading of a configuration, and what each status page shows from the local
// manager's answers.
// A configuration never holds a password or key, only references, and a figure that was not measured is shown as unknown, never as zero.
export type Language = "en" | "fr";
export type JsonRecord = Record<string, unknown>;
export interface Operation {
  id: string;
  kind?: string;
  state: string;
  steps?: {id: string; action?: string; state?: string; error?: string}[];
  error?: string;
  createdAt?: string;
  completedAt?: string;
  fingerprint?: string;
  [key: string]: unknown;
}
export interface ManagerStatus {
  version?: string;
  commissioned?: boolean;
  csrfToken?: string;
  operations?: Operation[];
  acceptance?: {productionAuthorized?: boolean; blockers?: string[]; [key: string]: unknown};
  [key: string]: unknown;
}
export interface DeploymentDraft {
  version: number;
  configuration: string;
  updatedAt?: string;
}

export const navigation = [
  "overview", "installation", "infrastructure", "nodes", "services", "database", "replication", "ha", "storage", "backups", "recovery", "network", "security", "certificates", "identity", "keys", "updates", "audit", "alerts", "acceptance", "diagnostics", "settings"
] as const;
export type Section = typeof navigation[number];
export const wizardSteps = ["welcome", "discovery", "preflight", "profile", "hospital", "network", "nodes", "database", "identity", "keys", "storage", "backups", "ha", "modules", "review", "execute", "health", "synthetic", "acceptance", "summary"] as const;

export function parseConfiguration(source: string): JsonRecord {
  const config: unknown = JSON.parse(source);
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("configuration_object_required");
  return config as JsonRecord;
}

/* Only reviewed configuration belongs in drafts; credentials remain in the secret store. */
export function containsInlineSecret(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsInlineSecret);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, entry]) => {
    if (/^(password|token|privateKey|clientSecret|bootstrapToken|accessToken|refreshToken)$/i.test(key)) return true;
    return containsInlineSecret(entry);
  });
}

export function visiblePayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(visiblePayload);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !/(password|secret|token|private.?key|credential)/i.test(key)).map(([key, entry]) => [key, visiblePayload(entry)]));
}

export function isActiveOperationState(state: string): boolean {
  const normalized = state.toUpperCase();
  return normalized === "RUNNING" || normalized === "VALIDATING";
}

export function operationLogsPayload(operation: Operation, exportedAt = new Date().toISOString()): unknown {
  const logs = Array.isArray(operation.logs)
    ? operation.logs
    : Array.isArray(operation.events)
      ? operation.events
      : [];
  return visiblePayload({
    exportedAt,
    operationId: operation.id,
    kind: operation.kind ?? null,
    state: operation.state,
    createdAt: operation.createdAt ?? null,
    completedAt: operation.completedAt ?? null,
    fingerprint: operation.fingerprint ?? null,
    error: operation.error ?? null,
    steps: operation.steps ?? [],
    logs,
    operation
  });
}

export interface ValidationSummary {
  outcome: "pass" | "warn" | "fail";
  total: number;
  passed: number;
  warnings: number;
  failed: number;
  messages: string[];
}

const VALIDATION_FAIL_STATES = new Set(["FAIL", "FAILED", "ERROR", "BLOCKED", "DENIED", "CRITICAL", "INVALID", "UNAVAILABLE", "REQUIRES_INTERVENTION"]);
const VALIDATION_WARN_STATES = new Set(["WARN", "WARNING", "PENDING", "SKIPPED", "PARTIAL", "UNKNOWN", "DEGRADED"]);
const VALIDATION_PASS_STATES = new Set(["PASS", "PASSED", "OK", "READY", "HEALTHY", "VALID", "COMPLETED", "SUCCESS"]);

function classifyCheckEntry(entry: unknown): "pass" | "warn" | "fail" | null {
  if (!entry || typeof entry !== "object") return null;
  const record = entry as Record<string, unknown>;
  const rawState = record.state ?? record.status ?? record.result ?? record.outcome;
  if (typeof rawState === "string") {
    const upper = rawState.trim().toUpperCase();
    if (VALIDATION_FAIL_STATES.has(upper)) return "fail";
    if (VALIDATION_WARN_STATES.has(upper)) return "warn";
    if (VALIDATION_PASS_STATES.has(upper)) return "pass";
  }
  if (record.passed === false || record.ok === false || record.valid === false) return "fail";
  if (record.passed === true || record.ok === true || record.valid === true) return "pass";
  return null;
}

/** Counts passed, warned and failed checks in an answer of any known shape, with their messages. Null when there is no answer. */
export function summarizeValidationResult(payload: unknown): ValidationSummary | null {
  if (payload === null || payload === undefined) return null;
  let passed = 0;
  let warnings = 0;
  let failed = 0;
  const messages: string[] = [];

  const collectMessage = (entry: Record<string, unknown>) => {
    const text = entry.message ?? entry.error ?? entry.reason ?? entry.detail;
    if (typeof text === "string" && text.trim()) {
      const id = typeof entry.id === "string" && entry.id.trim() ? `${entry.id}: ` : typeof entry.name === "string" && entry.name.trim() ? `${entry.name}: ` : "";
      messages.push(`${id}${text.trim()}`);
    }
  };

  const rawList = Array.isArray(payload)
    ? payload
    : typeof payload === "object"
      ? (payload as Record<string, unknown>).checks ?? (payload as Record<string, unknown>).results ?? (payload as Record<string, unknown>).items
      : null;

  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      const verdict = classifyCheckEntry(item);
      if (verdict === "fail") {
        failed++;
        if (item && typeof item === "object") collectMessage(item as Record<string, unknown>);
      } else if (verdict === "warn") {
        warnings++;
        if (item && typeof item === "object") collectMessage(item as Record<string, unknown>);
      } else if (verdict === "pass") {
        passed++;
      }
    }
  }

  if (typeof payload === "object" && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.errors) && record.errors.length > 0) {
      failed += record.errors.length;
      for (const err of record.errors) {
        if (typeof err === "string" && err.trim()) messages.push(err.trim());
        else if (err && typeof err === "object") collectMessage(err as Record<string, unknown>);
      }
    }
    const topVerdict = classifyCheckEntry(record);
    if (passed + warnings + failed === 0) {
      if (topVerdict === "fail") {
        failed = 1;
        collectMessage(record);
      } else if (topVerdict === "warn") {
        warnings = 1;
        collectMessage(record);
      } else if (topVerdict === "pass") {
        passed = 1;
      }
    } else if (topVerdict === "fail" && failed === 0) {
      failed = 1;
      collectMessage(record);
    }
  }

  const total = passed + warnings + failed;
  const outcome: "pass" | "warn" | "fail" = failed > 0 ? "fail" : warnings > 0 ? "warn" : "pass";
  return {outcome, total, passed, warnings, failed, messages: messages.slice(0, 4)};
}

export interface ConfigTextMatch {
  index: number;
  length: number;
  line: number;
  preview: string;
}

/** Finds the searched text in the configuration, whatever its capitals, with the line of each match. */
export function findConfigurationMatches(source: string, query: string): ConfigTextMatch[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle || !source) return [];
  const lower = source.toLocaleLowerCase();
  const lines = source.split("\n");
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }
  const matches: ConfigTextMatch[] = [];
  let pos = 0;
  let lineIndex = 0;
  while (pos <= lower.length - needle.length) {
    const found = lower.indexOf(needle, pos);
    if (found === -1) break;
    while (lineIndex + 1 < lineStarts.length && lineStarts[lineIndex + 1] <= found) lineIndex++;
    matches.push({
      index: found,
      length: needle.length,
      line: lineIndex + 1,
      preview: lines[lineIndex].trim()
    });
    pos = found + Math.max(1, needle.length);
  }
  return matches;
}

export function sectionPayload(section: Section, status: ManagerStatus | null, inventory: JsonRecord | null, discovery: JsonRecord | null): unknown {
  const source: Record<string, unknown> = {...inventory, ...discovery, ...status};
  if (Array.isArray(source.deployableServices)) {
    const deployables = source.deployableServices.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object" && !Array.isArray(item));
    source.databaseInventory = deployables.map(item => ({name: item.name, database: item.database, migrations: item.migrations}));
    source.networkInventory = deployables.map(item => ({name: item.name, ports: item.networkPorts}));
    source.identityReferences = deployables.map(item => ({name: item.name, dependencies: Array.isArray(item.sourceDependencies) ? item.sourceDependencies.filter(dependency => dependency && typeof dependency === "object" && (dependency as JsonRecord).type === "oidc") : []}));
  }
  const keys: Partial<Record<Section, string[]>> = {
    infrastructure: ["infrastructure", "components", "dependencies", "profiles", "infrastructureComponents", "serviceDependencies", "deploymentProfiles", "deploymentCapabilities"],
    nodes: ["nodes", "hardware", "cpu", "memory", "os", "architecture", "logicalCPUs", "cpuModel", "MemTotalBytes", "MemAvailableBytes", "distribution"],
    services: ["services", "deployables", "deployableServices", "deployments"], database: ["database", "databases", "schemas", "migrations", "databaseInventory"],
    replication: ["replication"], ha: ["highAvailability", "ha", "quorum"], storage: ["storage", "disks", "filesystems"],
    backups: ["backups", "restoreVerification"], recovery: ["recovery", "failover", "restoreVerification"],
    network: ["network", "ports", "interfaces", "dns", "connectivity", "networkInventory"], security: ["security", "releaseGates", "gates", "securityRequirements", "productionReleaseGates"],
    certificates: ["certificates", "tls"], identity: ["identity", "oidc", "identityReferences"], keys: ["kms", "keyManagement", "securityRequirements"],
    updates: ["updates", "installedVersions", "versions", "stackAuthority"], audit: ["audit", "operations"], alerts: ["alerts", "checks", "missingDeploymentComponents"],
    acceptance: ["acceptance", "releaseGates", "gates", "productionReleaseGates"], diagnostics: ["checks", "diagnostics", "limitations", "unobserved", "tools", "sourceCoverage", "collection", "baseline"], settings: ["configuration", "profile", "commissioned"]
  };
  const entries = (keys[section] || []).filter(key => source[key] !== undefined).map(key => [key, source[key]]);
  return entries.length ? visiblePayload(Object.fromEntries(entries)) : null;
}

/** One headline fact of a dashboard section (USER_SPECIFICATION section 17). value null = the agent or inventory did not report it;
 * it is shown as "Not reported", never as a guess. tone marks a state that needs attention; the text always says it too. */
export interface SectionFact {key: FactKey; value: string | number | boolean | null; tone?: "good" | "warning" | "danger"}
export type FactKey = "factComponents" | "factCapabilities" | "factMissing" | "factCpus" | "factMemoryTotal" | "factMemoryFree" | "factOs" | "factArchitecture"
  | "factServices" | "factWithMigrations" | "factDatabases" | "factMigrations" | "factReplication" | "factReplicationLag" | "factHa" | "factStorage"
  | "factBackups" | "factRestoreVerified" | "factPorts" | "factServicesWithPorts" | "factGates" | "factGatesOpen" | "factProductionRelease"
  | "factCertificates" | "factOidcServices" | "factKeyCustody" | "factVersion" | "factJdk" | "factOperations" | "factOperationsFailed"
  | "factChecks" | "factChecksFailed" | "factAuthorized" | "factBlockers" | "factLimitations" | "factProfile" | "factCommissioned";
const asArray = (value: unknown): unknown[] | null => Array.isArray(value) ? value : null;
const asRecord = (value: unknown): JsonRecord | null => value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
const stateOf = (value: unknown): string | null => {
  const record = asRecord(value);
  const raw = record ? record.status ?? record.state : value;
  return typeof raw === "string" && raw ? raw : typeof raw === "boolean" ? (raw ? "ENABLED" : "DISABLED") : null;
};
const failing = (value: unknown) => typeof value === "string" && /^(FAIL|FAILED|ERROR|BLOCKED|DENIED|CRITICAL|REQUIRES_INTERVENTION)$/i.test(value);
const gib = (bytes: unknown): string | null => typeof bytes === "number" && Number.isFinite(bytes) ? (bytes / 1073741824).toFixed(1) + " GiB" : null;

/** The few figures at the top of a section. What the manager did not report is null and shown as unknown, never as zero. */
export function sectionFacts(section: Section, status: ManagerStatus | null, inventory: JsonRecord | null, discovery: JsonRecord | null): SectionFact[] {
  const src: Record<string, unknown> = {...inventory, ...discovery, ...status};
  const deployables = (asArray(src.deployableServices) ?? []).map(asRecord).filter((x): x is JsonRecord => x !== null);
  const reported = deployables.length > 0;
  const len = (value: unknown) => asArray(value)?.length ?? null;
  const gates = asRecord(src.productionReleaseGates);
  const gateList = (asArray(gates?.gates) ?? asArray(src.releaseGates) ?? asArray(src.gates) ?? []).map(asRecord).filter((x): x is JsonRecord => x !== null);
  const checks = (asArray(src.checks) ?? []).map(asRecord).filter((x): x is JsonRecord => x !== null);
  const ops = asArray(src.operations) ?? [];
  const failedOps = ops.filter(op => failing(asRecord(op)?.state)).length;
  const checksFailed = checks.filter(c => failing(c.status ?? c.state ?? c.result)).length;
  const openGates = gateList.filter(g => !/^(PASS|PASSED|OK|APPROVED|AUTHORIZED|CLOSED)$/i.test(String(g.status ?? g.state ?? ""))).length;
  const migrations = deployables.reduce((n, d) => n + (asArray(d.migrations)?.length ?? 0), 0);
  const ports = deployables.reduce((n, d) => n + (asArray(d.networkPorts)?.length ?? 0), 0);
  const restore = asRecord(src.restoreVerification);
  const tone = (state: string | null): SectionFact["tone"] => state && failing(state) ? "danger" : undefined;
  const replication = stateOf(src.replication), ha = stateOf(src.highAvailability ?? src.ha), backups = stateOf(src.backups);
  switch (section) {
    case "infrastructure": return [
      {key: "factComponents", value: len(src.infrastructureComponents ?? src.components)},
      {key: "factCapabilities", value: len(src.deploymentCapabilities)},
      {key: "factMissing", value: len(src.missingDeploymentComponents), tone: (len(src.missingDeploymentComponents) ?? 0) > 0 ? "warning" : undefined}];
    case "nodes": return [
      {key: "factCpus", value: typeof src.logicalCPUs === "number" ? src.logicalCPUs : null},
      {key: "factMemoryTotal", value: gib(src.MemTotalBytes)},
      {key: "factMemoryFree", value: gib(src.MemAvailableBytes)},
      {key: "factOs", value: typeof src.distribution === "string" ? src.distribution : stateOf(src.os)},
      {key: "factArchitecture", value: typeof src.architecture === "string" ? src.architecture : null}];
    case "services": return [
      {key: "factServices", value: reported ? deployables.length : len(src.services)},
      {key: "factWithMigrations", value: reported ? deployables.filter(d => (asArray(d.migrations)?.length ?? 0) > 0).length : null}];
    case "database": return [
      {key: "factDatabases", value: reported ? deployables.filter(d => d.database).length : len(src.databases)},
      {key: "factMigrations", value: reported ? migrations : len(src.migrations)}];
    case "replication": return [
      {key: "factReplication", value: replication, tone: tone(replication)},
      {key: "factReplicationLag", value: typeof asRecord(src.replication)?.lagBytes === "number" ? asRecord(src.replication)!.lagBytes as number : null}];
    case "ha": return [{key: "factHa", value: ha, tone: tone(ha)}];
    case "storage": return [{key: "factStorage", value: len(src.disks ?? src.filesystems ?? src.storage)}];
    case "backups": return [
      {key: "factBackups", value: backups, tone: tone(backups)},
      {key: "factRestoreVerified", value: typeof restore?.verifiedAt === "string" ? restore.verifiedAt : stateOf(restore)}];
    case "recovery": return [{key: "factRestoreVerified", value: typeof restore?.verifiedAt === "string" ? restore.verifiedAt : stateOf(restore)}];
    case "network": return [
      {key: "factServicesWithPorts", value: reported ? deployables.filter(d => (asArray(d.networkPorts)?.length ?? 0) > 0).length : null},
      {key: "factPorts", value: reported ? ports : len(src.ports)}];
    case "security": return [
      {key: "factGates", value: gateList.length || null},
      {key: "factGatesOpen", value: gateList.length ? openGates : null, tone: openGates > 0 ? "warning" : undefined},
      {key: "factProductionRelease", value: stateOf(gates?.hospitalProductionRelease) ?? (typeof gates?.hospitalProductionRelease === "string" ? gates.hospitalProductionRelease : null)}];
    case "certificates": return [{key: "factCertificates", value: len(src.certificates)}];
    case "identity": return [{key: "factOidcServices", value: reported ? deployables.filter(d => (asArray(d.sourceDependencies) ?? []).some(x => asRecord(x)?.type === "oidc")).length : null}];
    case "keys": return [{key: "factKeyCustody", value: stateOf(asRecord(src.securityRequirements)?.keyCustody) ?? stateOf(src.kms ?? src.keyManagement)}];
    case "updates": return [
      {key: "factVersion", value: typeof src.version === "string" ? src.version : null},
      {key: "factJdk", value: typeof asRecord(src.stackAuthority)?.productionJavaJdk === "string" ? asRecord(src.stackAuthority)!.productionJavaJdk as string : null}];
    case "audit": return [
      {key: "factOperations", value: ops.length},
      {key: "factOperationsFailed", value: failedOps, tone: failedOps > 0 ? "danger" : undefined}];
    case "alerts": return [
      {key: "factChecksFailed", value: checks.length ? checksFailed : null, tone: checksFailed > 0 ? "danger" : undefined},
      {key: "factMissing", value: len(src.missingDeploymentComponents), tone: (len(src.missingDeploymentComponents) ?? 0) > 0 ? "warning" : undefined}];
    case "acceptance": {
      const acceptance = asRecord(src.acceptance), blockers = asArray(acceptance?.blockers);
      return [
        {key: "factAuthorized", value: typeof acceptance?.productionAuthorized === "boolean" ? acceptance.productionAuthorized : null, tone: acceptance?.productionAuthorized === true ? "good" : "warning"},
        {key: "factBlockers", value: blockers ? blockers.length : null, tone: (blockers?.length ?? 0) > 0 ? "warning" : undefined}];
    }
    case "diagnostics": return [
      {key: "factChecks", value: checks.length || null},
      {key: "factChecksFailed", value: checks.length ? checksFailed : null, tone: checksFailed > 0 ? "danger" : undefined},
      {key: "factLimitations", value: len(src.limitations)}];
    case "settings": return [
      {key: "factProfile", value: typeof src.profile === "string" ? src.profile : stateOf(src.profile)},
      {key: "factCommissioned", value: typeof src.commissioned === "boolean" ? src.commissioned : null}];
    default: return [];
  }
}

export const exampleDeployment = {
  apiVersion: "deployment.medicuria.io/v1",
  kind: "HospitalDeployment",
  metadata: {name: "hospital-installation"},
  spec: {
    profile: "standalone-standard",
    hospital: {name: "", country: "", timezone: "Africa/Douala", defaultLanguage: "en", supportedLanguages: ["en", "fr"]},
    network: {hostname: "", internetRequired: false, tlsEnabled: true},
    nodes: [],
    database: {engine: "postgresql", version: "18.6", replicationEnabled: false, highAvailability: false},
    security: {oidcEnabled: true, kmsRequired: true, tlsRequired: true, secretProvider: ""},
    backups: {enabled: true, continuousWalArchiving: true, encryptionRequired: true, restoreVerificationRequired: true, destinationRef: "secret://hospital/backups"},
    observability: {metricsEnabled: true, alertingEnabled: true, auditEnabled: true},
    release: {channel: "stable", requireSignedArtifacts: true, clinicalReleaseAuthorized: false, manifestSHA256: ""},
    installation: {namespace: "medicuria", context: "", valuesFile: "", valuesSHA256: ""}
  }
};

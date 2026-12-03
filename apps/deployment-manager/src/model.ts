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

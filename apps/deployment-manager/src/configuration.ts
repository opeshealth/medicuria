/** Reads and changes one value of the installation settings by its path. Names that reach the object prototype are refused. */
import type {JsonRecord} from "./model";

export type ConfigurationPath = (string | number)[];
export const nodeRoles = ["application", "database", "coordination", "backup", "control-plane", "registry", "identity", "kms"] as const;

export function valueAt(config: JsonRecord, path: ConfigurationPath): unknown {
  let value: unknown = config;
  for (const part of path) {
    if (!value || typeof value !== "object") return undefined;
    value = (value as Record<string | number, unknown>)[part];
  }
  return value;
}

export function updateValue(config: JsonRecord, path: ConfigurationPath, value: unknown): JsonRecord {
  if (!path.length || path.some(part => ["__proto__", "prototype", "constructor"].includes(String(part)))) {
    throw new Error("invalid_configuration_path");
  }
  const updated = structuredClone(config);
  let current: Record<string | number, unknown> = updated;
  for (let index = 0; index < path.length - 1; index++) {
    const part = path[index];
    if (!current[part] || typeof current[part] !== "object") {
      current[part] = typeof path[index + 1] === "number" ? [] : {};
    }
    current = current[part] as Record<string | number, unknown>;
  }
  current[path[path.length - 1]] = value;
  return updated;
}

export function configuredNodes(config: JsonRecord): JsonRecord[] {
  const nodes = valueAt(config, ["spec", "nodes"]);
  return Array.isArray(nodes) ? nodes.filter((node): node is JsonRecord => Boolean(node) && typeof node === "object" && !Array.isArray(node)) : [];
}

export function roleCounts(config: JsonRecord): Record<string, number> {
  const result = Object.fromEntries(nodeRoles.map(role => [role, 0]));
  for (const node of configuredNodes(config)) {
    for (const role of new Set(Array.isArray(node.roles) ? node.roles : [])) {
      if (typeof role === "string" && Object.hasOwn(result, role)) result[role]++;
    }
  }
  return result;
}

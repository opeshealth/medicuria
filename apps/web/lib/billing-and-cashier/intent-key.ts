import {uuidV4} from "../uuid.ts";
// One idempotency key per intent. An intent is the request a person means to send: method, address and inputs.
// - Retrying the same intent after a failure or a lost response reuses its key, so the server runs the command once.
// - Changing any input makes a different intent, so it gets its own key.
// - After the server confirms success the intent is settled; sending the same inputs again is a new intent with a new key.
// Shared by the billing (M19) and insurance (M20) browser clients.

/** JSON with object keys sorted, so the same inputs always give the same text. `undefined` members are dropped, as JSON.stringify does. */
export function stableJson(value: unknown): string {
 if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
 if (Array.isArray(value)) return "[" + value.map(v => stableJson(v === undefined ? null : v)).join(",") + "]";
 const o = value as Record<string, unknown>;
 return "{" + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + stableJson(o[k])).join(",") + "}";
}

export function intentOf(method: string, path: string, body: unknown): string {
 return method.toUpperCase() + " " + path + "\n" + stableJson(body ?? {});
}

/** Keys for intents that have not yet been confirmed by the server. Bounded so a long session cannot grow it without limit. */
export class IntentKeys {
 private readonly pending = new Map<string, string>();
 private readonly make: () => string;
 private readonly max: number;
 constructor(make: () => string = () => uuidV4(), max = 200) { this.make = make; this.max = max; }
 keyFor(intent: string): string {
  const known = this.pending.get(intent);
  if (known) return known;
  const key = this.make();
  this.pending.set(intent, key);
  while (this.pending.size > this.max) this.pending.delete(this.pending.keys().next().value as string);
  return key;
 }
 /** The server confirmed this intent: the next identical request is a new intent. */
 settle(intent: string): void { this.pending.delete(intent); }
 get size(): number { return this.pending.size; }
}


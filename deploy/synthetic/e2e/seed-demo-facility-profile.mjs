// SYNTHETIC DEMO ONLY. Saves the hospital profile (M29 facility settings) through the app's own BFF route, as the organisation administrator (orgeditor):
// hospital name, address, city, telephone and default currency. Language, date and time format keep the values already stored. No database writes.
// Re-runnable: when the stored values already match, nothing is saved. The values are those the hospital gave (docs/program/handoffs/ui-v24-2026-12-05/HANDOVER.md);
// the administrator changes them on the Facility settings screen. Run: node deploy/synthetic/e2e/seed-demo-facility-profile.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const WANT = {hospitalName: "Padre Pio Hospital", defaultCurrency: "XAF", address: "Akwa Nord, Douala", city: "Douala-CM", phone: "+237 233 40 80 55"};
const admin = await signIn("orgeditor"), path = "/api/operations/proxy/M29/facility-profile";
const now = await admin.get(path);
if (!now.ok) { console.log(`read refused: HTTP ${now.status} ${JSON.stringify(now.data).slice(0, 200)}`); process.exit(1); }
if (Object.entries(WANT).every(([k, v]) => now.data.values?.[k] === v)) { console.log(`hospital profile already saved (version ${now.data.version})`); process.exit(0); }
const saved = await admin.put(path, {expectedVersion: now.data.version, commandId: randomUUID(), reason: "Hospital profile for the demonstration stack", values: {...now.data.values, ...WANT}});
console.log(saved.ok ? `hospital profile saved, version ${saved.data.version}: ${WANT.hospitalName}, ${WANT.address}, ${WANT.defaultCurrency}` : `save refused: HTTP ${saved.status} ${JSON.stringify(saved.data).slice(0, 240)}`);
process.exit(saved.ok ? 0 : 1);

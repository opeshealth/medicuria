// M38 web: enrolment verification routes, queue visibility logic (counts, legal actions, guarded discard against the REAL SDK queue), EN/FR error mapping.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const imp = p => import(pathToFileURL(join(root, p)).href);
const policy = await imp("apps/web/lib/offline/proxy-policy.ts");
const qa = await imp("apps/web/lib/offline/queue-actions.ts");
const i18n = await imp("apps/web/lib/offline/i18n.ts");
const sdk = await imp("packages/offline-device-sdk/src/index.ts");
const U = "0b9f7c1e-3a52-4c8e-9d4a-1f2e3d4c5b6a";

test("proxy allow-list forwards the two enrolment routes by POST only, with a valid uuid", () => {
 for (const r of ["enrollment-verification", "enrollment-reissue"]) {
  assert.ok(policy.isAllowed("POST", `devices/${U}/${r}`));
  assert.ok(!policy.isAllowed("GET", `devices/${U}/${r}`));
  assert.ok(!policy.isAllowed("POST", `devices/not-a-uuid/${r}`));
  assert.ok(!policy.isAllowed("POST", `devices/${U}/${r}/x`));
 }
});

test("counts classify pending, failed and conflict", () => {
 const e = s => ({ seq: 1, state: s });
 const c = qa.countQueue(["QUEUED", "SUBMITTED", "DENIED", "EXPIRED", "CONFLICTED", "APPLIED", "DUPLICATE"].map(e));
 assert.deepEqual(c, { pending: 2, failed: 2, conflict: 1 });
});

test("retry and discard are only offered where they are safe", () => {
 const e = s => ({ seq: 1, state: s });
 assert.ok(qa.canRetry(e("QUEUED")) && !qa.canRetry(e("DENIED")) && !qa.canRetry(e("SUBMITTED")));
 for (const s of ["QUEUED", "DENIED", "EXPIRED"]) assert.ok(qa.canDiscard(e(s)), s);
 for (const s of ["SUBMITTED", "CONFLICTED", "APPLIED", "DUPLICATE"]) assert.ok(!qa.canDiscard(e(s)), s);
});

test("discard removes exactly one entry from the real DurableQueue, keeps sequence monotonic and refuses in-flight work", async () => {
 const store = new sdk.MemoryStore();
 const q = new sdk.DurableQueue(store, () => Date.parse("2026-11-08T06:00:00Z"));
 const mk = n => ({ commandId: crypto.randomUUID(), operationType: "note.add", recordType: "note", recordKey: "k" + n, baseVersion: 1, baseEpoch: 1, fields: ["text"],
  payload: { text: "synthetic" }, createdLocalAt: "2026-11-08T05:59:00.000Z", expiresAt: "2026-11-09T06:00:00.000Z" });
 const a = await q.enqueue(mk(1)), b = await q.enqueue(mk(2));
 await q.transition(b.seq, "SUBMITTED");
 assert.deepEqual(await qa.discardEntry(store, b.seq), { ok: false, code: "not_discardable" });
 assert.deepEqual(await qa.discardEntry(store, 999), { ok: false, code: "not_found" });
 assert.deepEqual(await qa.discardEntry(store, a.seq), { ok: true });
 assert.deepEqual((await q.list()).map(x => x.seq), [b.seq]);
 const stats = await q.stats();
 assert.equal(stats.count, 1);
 const c = await q.enqueue(mk(3));
 assert.ok(c.seq > b.seq, "sequence numbers are never reused");
 await q.transition(c.seq, "DENIED", { code: "safety_gate_required" });
 assert.deepEqual(await qa.discardEntry(store, c.seq), { ok: true });
 await q.transition(b.seq, "CONFLICTED");
 assert.equal((await qa.discardEntry(store, b.seq)).ok, false, "conflicts are resolved on the server screen");
});

test("every enrolment and queue error code has an EN and FR user message, never the raw code", () => {
 for (const code of ["enrollment_checker_must_be_independent", "enrollment_code_invalid", "enrollment_expired", "enrollment_locked", "invalid_verification_code", "device_pending_verification", "device_revoked", "stale_version"]) {
  const k = i18n.errorKey(code);
  assert.notEqual(k, "err.generic", code);
  for (const lang of ["en", "fr"]) { const m = i18n.translate(lang, k); assert.ok(m.length > 10 && !m.includes(code), `${lang} ${code}`); }
 }
 assert.equal(i18n.enumLabel("fr", "device", "PENDING"), "En attente de vérification");
});

test("components are wired: indicator and queue panel are mounted, discard needs the confirmation dialog", () => {
 const panel = readFileSync(join(root, "apps/web/components/offline/DevicePanel.tsx"), "utf8");
 assert.ok(panel.includes("<QueueVisibility") && panel.includes("<ConnectionIndicator"));
 assert.ok(panel.includes("enrollment-verification") && panel.includes("enrollment-reissue"));
 const qv = readFileSync(join(root, "apps/web/components/offline/QueueVisibility.tsx"), "utf8");
 // The queue uses the shared modal ConfirmDialog (native <dialog> opened with showModal) instead of its own alertdialog.
 assert.ok(/import \{ConfirmDialog\} from "\.\.\/dashboards\/kit"/.test(qv) && qv.includes("<ConfirmDialog open={confirm!==null}") && qv.includes("setConfirm({kind:\"discard\""), "discard goes through the confirmation");
 assert.ok(/device\.discard\(pending\.seq\)/.test(qv), "discard runs only from the confirmed pending entry");
 const kit = readFileSync(join(root, "apps/web/components/dashboards/kit/Controls.tsx"), "utf8");
 assert.ok(kit.includes("export function ConfirmDialog") && kit.includes("showModal()"), "the shared confirmation is a modal dialog");
 assert.ok(!/onClick=\{\(\)=>void?\s*device\.discard/.test(qv), "no direct discard from a row button");
 const ind = readFileSync(join(root, "apps/web/components/offline/ConnectionIndicator.tsx"), "utf8");
 assert.ok(ind.includes('role="status"') && ind.includes('"status"'));
});

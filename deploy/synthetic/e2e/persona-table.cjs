#!/usr/bin/env node
// SYNTHETIC deployment only: validates init/personas.catalog (no all-capability persona, no maker-checker self-pairing, no root grants) and writes PERSONAS.md.
// Usage: node deploy/synthetic/e2e/persona-table.cjs [--check]   (--check fails if PERSONAS.md is stale)
// PERSONAS.md is written whole by this script: a hand edit makes --check fail. Hand-written notes belong in PERSONAS-NOTES.md, which the table links.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const rows = fs.readFileSync(path.join(root, "init/personas.catalog"), "utf8").split("\n")
  .filter(l => l && !l.startsWith("#")).map(l => { const [module, key, label, audience, perms] = l.split("|"); return { module, key, label, audience, perms: perms ? perms.split(",") : [] }; });

// Pairs where one person must not hold both: the permission that initiates and the one that approves it.
const MAKER_CHECKER = [
  ["m14:configure", "m14:configure_approve"], ["m15:return", "m15:return_review"], ["m16:create", "m16:authorize"], ["m17:configure", "m17:approve_config"],
  ["m18:release_request", "m18:release_approve"], ["m18:portal_settings", "m18:portal_settings_approve"], ["m18:correction_open", "m18:correction_resolve"], ["m18:proxy_create", "m18:proxy_verify"], ["m19:refund_request", "m19:refund_approve"],
  ["m19:config", "m19:config_approve"], ["m19:coverage_request", "m19:coverage_approve"], ["m19:cashier", "m19:payment_verify"], ["m20:claim_prepare", "m20:adjudicate_confirm"], ["m20:adjudicate", "m20:adjudicate_confirm"], ["m20:configure", "m20:payer_activate"],
  ["m21:create", "m21:approve"], ["m22:adjust", "m22:approve"], ["m23:pm_propose", "m23:pm_approve"], ["m24:contract_manage", "m24:contract_approve"], ["m24:rules_manage", "m24:rules_approve"],
  ["m24:payroll_prepare", "m24:payroll_approve"], ["m24:payment_instruct", "m24:payment_confirm"], ["m24:staff_manage", "m24:staff_approve"], ["m24:roster_manage", "m24:roster_review"],
  ["m26:order_prescribe", "m26:order_approve"], ["m26:subst_propose", "m26:subst_decide"], ["m28:metric_manage", "m28:metric_approve"], ["m28:source_manage", "m28:source_verify"],
  ["m28:report_manage", "m28:report_approve"], ["m28:policy_manage", "m28:policy_approve"], ["m28:export_request", "m28:export_approve"], ["m29:create", "m29:review"], ["m31:create", "m31:approve"],
  ["m32:case_create", "m32:case_review"], ["m32:disclosure_request", "m32:disclosure_review"], ["m32:erasure_request", "m32:erasure_review"], ["m32:retention_manage", "m32:retention_review"],
  ["m34:export_request", "m34:export_review"], ["m34:retention_request", "m34:retention_review"], ["m34:hold_place", "m34:hold_rescind"], ["m35:partner_create", "m35:partner_verify"],
  ["m35:mapping_create", "m35:mapping_approve"], ["m35:replay_request", "m35:replay_review"], ["m35:api_create", "m35:api_publish"], ["m35:app_request", "m35:app_review"],
  ["m36:map_propose", "m36:map_decide"], ["m36:model_propose", "m36:model_decide"], ["m36:policy_propose", "m36:policy_decide"], ["m37:create", "m37:approve"], ["m38:contract_manage", "m38:contract_approve"],
  ["m38:transfer_propose", "m38:transfer_approve"], ["m39:config_manage", "m39:config_approve"], ["m39:release_manage", "m39:release_approve"], ["m39:tenant_request", "m39:tenant_approve"],
  ["m39:migration_plan", "m39:migration_approve"], ["m39:qualify_record", "m39:qualify_complete"], ["m40:policy_manage", "m40:policy_approve"], ["m40:recovery_plan", "m40:recovery_authorize"],
  ["programmes:connection:command", "programmes:connection:approve"], ["programmes:policy:command", "programmes:policy:approve"], ["programmes:mapping:command", "programmes:mapping:approve"], ["programmes:exceptions:command", "programmes:exceptions:approve"], ["programmes:reconciliation:command", "programmes:reconciliation:approve"], ["programmes:identity:command", "programmes:identity:approve"], ["programmes:surveillance:command", "programmes:surveillance:approve"], ["programmes:coverage:command", "programmes:coverage:approve"], ["programmes:finance:command", "programmes:finance:approve"],
  ["m40:backup_record", "m40:backup_verify"], ["m16:evidence_request", "m16:evidence_issue"], ["m27:evidence_request", "m27:evidence_issue"], ["m32:evidence_request", "m32:evidence_issue"], ["m40:incident_manage", "m40:incident_verify"],
];

const problems = [];
const moduleGrants = {};
for (const row of rows) {
  const mod = row.module.toLowerCase();
  (moduleGrants[mod] ||= new Set()); row.perms.forEach(p => moduleGrants[mod].add(p));
  if (row.perms.some(p => /:(root|superuser)$/.test(p))) problems.push(`${row.key}: holds a root or superuser grant`);
  const own = new Set(row.perms);
  for (const [a, b] of MAKER_CHECKER) if (own.has(a) && own.has(b)) problems.push(`${row.key}: holds both ${a} and ${b}`);
}
for (const row of rows) {
  const all = moduleGrants[row.module.toLowerCase()];
  if (row.perms.length && all.size > 1 && row.perms.length === all.size && row.perms.every(p => all.has(p))) problems.push(`${row.key}: holds every capability seen for ${row.module}`);
}
const keys = rows.map(r => r.module + "/" + r.key);
if (new Set(keys).size !== keys.length) problems.push("duplicate module/key in catalog");

if (problems.length) { for (const p of problems) console.error("PERSONA ERROR:", p); process.exit(1); }

// Self-service grants every staff account holds on the HR audience (init/staff-self-profile.sh is the single source).
const selfMatch = fs.readFileSync(path.join(root, "init/staff-self-profile.sh"), "utf8").match(/^SELF_PERMS=([a-z0-9_:,]+)\r?$/m);
if (!selfMatch) { console.error("PERSONA ERROR: init/staff-self-profile.sh has no SELF_PERMS line"); process.exit(1); }
const selfPerms = selfMatch[1].split(",");
if (selfPerms.some(p => /(approve|manage|record|decide|authorize|verify)/.test(p) || !/^(staff:self_|m24:self_)/.test(p))) { console.error("PERSONA ERROR: staff self-service grants must be self-service only"); process.exit(1); }
const selfNote = `Every staff account (not patient portal accounts) also holds the HR audience self-service grants ${selfPerms.join(", ")} from \`init/staff-self-profile.sh\`: own record only, no approve or manage permission.\n`;
let md = `# Synthetic personas by module\n\nGenerated from \`init/personas.catalog\` by \`e2e/persona-table.cjs\`. SYNTHETIC identities only; no real staff, patient or clinical value.\nThe first persona listed for each module is the one \`tests/e2e_every_screen.cjs\` signs in as. Modules M07-M15, M17-M20 and M36 are dark gated builds (Issue #71); their personas exist so the gate refusal is observed, not bypassed.\nM24 and M26 need governed values and stay off without them. "existing" personas take their grants from \`init/secrets.sh\`.\n${selfNote}\n| Module | Persona | Role | Audience | Permissions |\n|---|---|---|---|---|\n`;
// Clinical roster grants that init/secrets.sh gives a catalogue persona: it looks the persona up by key (KEY=$(grep '^key|' ...)) and writes
// grant.N.* lines for that actor. secrets.sh leaves the clinical token audience empty for every persona and writes clinical capabilities to
// this roster, so the catalogue's permissions column (which it mints into the token) cannot carry them: the table reads the grant where it is held.
const secrets = fs.readFileSync(path.join(root, "init/secrets.sh"), "utf8").replace(/\r\n/g, "\n");
const rosterGrants = {};
for (const m of secrets.matchAll(/^([A-Z][A-Z0-9_]*)=\$\(grep '\^([a-z0-9]+)\|' "\$OUT\/issuer\/personas\.txt" \| cut -d'\|' -f3\)$/gm)) {
  const g = secrets.match(new RegExp(`^grant\\.(\\d+)\\.actor=\\$${m[1]}\\n(?:grant\\.\\1\\.(?!capabilities=).*\\n)*grant\\.\\1\\.capabilities=(.*)\\n(?:grant\\.\\1\\.(?!patients=).*\\n)*grant\\.\\1\\.patients=(.*)$`, "m"));
  if (!g) continue;
  if (!/^[a-z0-9_.:,-]+$/.test(g[2])) { console.error(`PERSONA ERROR: init/secrets.sh roster grant ${g[1]} of ${m[2]} is not a plain capability list`); process.exit(1); }
  rosterGrants[m[2]] = `clinical roster grant in init/secrets.sh (${g[3] === "" ? "no patient scope" : "patient scope set there"}): ${g[2].split(",").join(", ")}`;
}
const permissionsCell = r => {
  if (r.audience === "existing") return r.perms.length ? r.perms.join(", ") : "see init/secrets.sh";
  const parts = [r.perms.join(", "), rosterGrants[r.key]].filter(Boolean);
  return parts.length ? parts.join("; ") : "none (session only)";
};
for (const r of rows) md += `| ${r.module} | \`${r.key}\` | ${r.label.replace(/^SYNTHETIC /, "")} | ${r.audience} | ${permissionsCell(r)} |\n`;
// Hand-written notes are kept beside this file, never in it.
const NOTES = "PERSONAS-NOTES.md";
if (!fs.existsSync(path.join(root, NOTES))) { console.error(`PERSONA ERROR: deploy/synthetic/${NOTES} is missing; PERSONAS.md links it`); process.exit(1); }
md += `\nThis file is generated: do not edit it by hand, \`e2e/persona-table.cjs --check\` fails when it differs. Change \`init/personas.catalog\` (or the roster grant in \`init/secrets.sh\`) and run the script again. Hand-written notes on what a group of personas may do are in [${NOTES}](${NOTES}).\n`;
const file = path.join(root, "PERSONAS.md");
if (process.argv.includes("--check")) {
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== md) { console.error("PERSONA ERROR: deploy/synthetic/PERSONAS.md is stale; run node deploy/synthetic/e2e/persona-table.cjs"); process.exit(1); }
  console.log(`personas OK: ${rows.length} rows`);
} else { fs.writeFileSync(file, md); console.log(`wrote ${file} (${rows.length} rows)`); }

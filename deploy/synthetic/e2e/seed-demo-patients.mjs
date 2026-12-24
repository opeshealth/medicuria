// SYNTHETIC DEMO ONLY. Registers COUNT (default 100) invented patients through the receptionist's own registration route, after the duplicate search,
// so they appear in patient search, lists and pickers. Nothing is written to the database directly. Every name starts with "Synthetic" so the records are
// easy to find and remove later; names, dates of birth and sexes are generated from a fixed seed, so a re-run reuses the same people instead of adding more.
// Run: DEMO_WEB_ORIGIN=... MEDICURIA_SYNTHETIC_ISSUER=... node deploy/synthetic/e2e/seed-demo-patients.mjs   (COUNT=100 by default)
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const COUNT = Number(process.env.COUNT ?? 100);
const GIVEN_F = ["Amina", "Brigitte", "Chantal", "Delphine", "Esther", "Fatima", "Grace", "Hadiza", "Irène", "Josiane", "Kemi", "Lucie", "Mariam", "Nadège", "Odile", "Pauline", "Ruth", "Sandrine", "Thérèse", "Vanessa"];
const GIVEN_M = ["Alain", "Bertrand", "Christian", "Daniel", "Emmanuel", "Francis", "Gilbert", "Hamidou", "Ibrahim", "Joseph", "Kevin", "Luc", "Martin", "Noël", "Olivier", "Paul", "Roger", "Samuel", "Thomas", "Yves"];
const FAMILY = ["Abena", "Bello", "Chouaibou", "Djoko", "Ebanda", "Fotso", "Ngono", "Kamga", "Mbarga", "Nana", "Onana", "Tchoua", "Wamba", "Yaya", "Zang", "Essomba", "Moukouri", "Ndongo", "Tagne", "Ateba"];
// Small fixed-seed generator: the same COUNT gives the same people on every run.
let seed = 20261209;
const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const people = [];
for (let i = 0; i < COUNT; i++) {
  const female = rnd(2) === 0, given = (female ? GIVEN_F : GIVEN_M)[rnd(20)], family = FAMILY[rnd(20)];
  const year = 1945 + rnd(78), month = 1 + rnd(12), day = 1 + rnd(28);
  people.push({legalName: `Synthetic ${given} ${family} ${String(i + 1).padStart(3, "0")}`, dateOfBirth: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    administrativeSex: female ? "female" : "male", language: rnd(3) === 0 ? "en" : "fr"});
}

const R = "/api/registry/proxy/";
// The registry limits each person's request rate: pause between patients and wait out a 429 instead of failing.
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function paced(call) { for (let i = 0; ; i++) { const r = await call(); if (r.status !== 429 || i >= 8) return r; await sleep(5000 * (i + 1)); } }
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
const reg = await signIn("registrar");
let added = 0, reused = 0, failed = 0;
for (const p of people) {
  try {
    const hits = must(await paced(() => reg.post(R + "search", {legalName: p.legalName, dateOfBirth: p.dateOfBirth})), "duplicate search").items ?? [];
    if (hits.length) { reused++; continue; }
    must(await paced(() => reg.post(R + "register", {commandId: randomUUID(), legalName: p.legalName, dateOfBirth: p.dateOfBirth, estimatedAgeYears: null, birthInformation: "KNOWN",
      language: p.language, administrativeSex: p.administrativeSex, duplicateReviewCleared: true, identityDocumentType: "NONE"})), "register");
    await sleep(1500);
    added++;
  } catch (e) { failed++; console.log(`${p.legalName}: FAILED ${e.message}`); }
}
console.log(`patients: ${added} registered, ${reused} already there, ${failed} failed (of ${COUNT})`);
process.exit(failed ? 1 : 0);

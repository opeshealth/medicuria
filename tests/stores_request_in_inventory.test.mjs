/**
 * A medicine delivery is compared with the receipts of its request, and a difference is shown in both languages.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registeredFor} from "../apps/web/lib/stock-requests/registered.ts";

test("a medicine delivery is compared with the receipts that name its request", () => {
 const m = (sourceRef, quantity, status, movementType = "RECEIPT") => ({sourceRef, quantity, status, movementType});
 const moves = [m("Stores sr-012", "60", "APPROVED"), m("SR-012", "30", "PROPOSED"), m("SR-012", "10", "REJECTED"), m("SR-0123", "5", "APPROVED"), m("SR-012", "7", "APPROVED", "ADJUST_IN")];
 assert.deepEqual(registeredFor("SR-012", moves), {approved: 60, waiting: 30});
 assert.deepEqual(registeredFor("SR-099", moves), {approved: 0, waiting: 0});
});

test("the pharmacy's Procurement page shows a difference in both languages", () => {
 const page = readFileSync(new URL("../apps/web/components/stores/PharmacyMedicineRequests.tsx", import.meta.url), "utf8");
 for (const words of ["Difference:", "Écart :", "Not found in Inventory", "Introuvable dans l’inventaire"]) assert.ok(page.includes(words), words);
});

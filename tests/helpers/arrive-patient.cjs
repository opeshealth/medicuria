"use strict";
// SYNTHETIC stacks only. Registers an invented patient and sends the patient to triage, through the routes the reception screens call.
// Needs deploy/synthetic/e2e/seed-demo-consultation-points.mjs. nurse and reception are signed-in pages.
const { randomUUID } = require("node:crypto");
const { api } = require("./release-arrival.cjs");
async function call(page, method, url, body, what) {
  const r = await api(page, method, url, body);
  if (r.status < 200 || r.status > 299) throw new Error(`${what} was refused: ${r.status} ${r.json?.code || r.json?.error || ""}`);
  return r.json;
}
async function arrivePatient(nurse, reception, { given, born, sex }) {
  const T = "/api/clinical/triage/", legalName = given + " SYNTHETIC";
  const points = (await call(nurse, "GET", T + "consultation/points", undefined, "the list of consultation points")).points || [];
  const pointId = points.find(p => p.code === "GENERAL_CONSULT_1")?.pointId;
  if (!pointId) throw new Error("the consultation point GENERAL_CONSULT_1 is not set up");
  const { patientId } = await call(reception, "POST", "/api/registry/proxy/register", { commandId: randomUUID(), legalName, dateOfBirth: born, estimatedAgeYears: null, birthInformation: "KNOWN",
    language: "en", administrativeSex: sex, duplicateReviewCleared: true, identityDocumentType: "NONE" }, "the registration");
  const { arrivalId } = await call(reception, "POST", T + "arrivals", { commandId: randomUUID(), pointId, name: legalName }, "the arrival");
  const today = (await call(reception, "GET", T + "arrivals?pointId=" + pointId, undefined, "the arrivals of today")).arrivals || [];
  const arrival = today.find(a => a.arrivalId === arrivalId);
  if (!arrival) throw new Error("the arrival is not in the list of today");
  await call(reception, "POST", `${T}arrivals/${arrivalId}/identify`, { expectedRevision: arrival.revision, patientId, visitType: "NEW_PROBLEM", paymentIntent: "SEND_TO_CASHIER" }, "sending the patient to triage");
  return { patientId, arrivalId, name: given };
}
module.exports = { arrivePatient };

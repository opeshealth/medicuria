/**
 * "My activity": malformed rows are left out, words in both languages, and each patient is counted once.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {activityWords,isReading,parseOwnActivity,patientsActedOnToday} from "./own-activity.ts";

const P="0f8fad5b-d9cb-469f-a165-70867728950e",Q="7c9e6679-7425-40de-944b-e07fc1f90ae7";
test("parses the own-activity read and drops malformed rows", () => {
 const rows=parseOwnActivity({items:[{entryId:"x",occurredAt:"2026-12-19T08:00:00Z",source:"M10",operation:"nursing_task.created",recordId:P,patientId:P.toUpperCase()},{nope:1}]});
 assert.equal(rows?.length,1);assert.equal(rows?.[0].patientId,P);
 assert.equal(parseOwnActivity({}),null);
});
test("words in English and French, unknown operations keep their own words", () => {
 assert.equal(activityWords({source:"M10",operation:"nursing_task.created"},"fr"),"Tâche créée");
 assert.equal(activityWords({source:"M11",operation:"lab.order.create"},"en"),"Laboratory · Order create");
 assert.equal(activityWords({source:"M07",operation:"timeline.read_summary"},"fr"),"Résumé ouvert","no module code is shown");
});
test("a list that was only opened is told from a real action", () => {
 assert.ok(isReading({operation:"medication.read.worklist"}));assert.ok(isReading({operation:"timeline.read_summary"}));
 assert.ok(!isReading({operation:"lab.order.request"}));assert.ok(!isReading({operation:"diagnosis.already_ready"}));
 assert.equal(activityWords({source:"M11",operation:"lab.order.request"},"fr"),"Analyse demandée");
});
test("patients acted on today are counted once each", () => {
 const now=new Date();const at=new Date(now.getTime()-60_000).toISOString(),old="2000-01-01T00:00:00Z";
 const rows=parseOwnActivity({items:[{occurredAt:at,operation:"a.b",patientId:P},{occurredAt:at,operation:"a.c",patientId:P},{occurredAt:at,operation:"a.d",patientId:Q},{occurredAt:old,operation:"a.e",patientId:"7c9e6679-7425-40de-944b-e07fc1f90ae8"}]})!;
 assert.equal(patientsActedOnToday(rows,now),2);
});

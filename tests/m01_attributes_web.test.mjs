/**
 * Patient attributes and duplicate search at registration: only known codes are sent, near names are offered as possible matches, and a
 * child's record is linked to the parent's.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as registry from "../apps/web/lib/registry/proxy-policy.ts";
import * as a from "../apps/web/lib/registry/attributes.ts";
const read=p=>readFileSync(p,"utf8");
const P="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const codes=[
 {codeId:P,codeKind:"IDENTIFIER_SYSTEM",code:"SYN.ID",labelEn:"x",labelFr:"y",issuerRequired:true,status:"ACTIVE"},
 {codeId:P,codeKind:"IDENTIFIER_SYSTEM",code:"SYN.DRAFT",labelEn:"x",labelFr:"y",issuerRequired:false,status:"PROPOSED"},
 {codeId:P,codeKind:"CONTACT_USE",code:"syn.use",labelEn:"x",labelFr:"y",issuerRequired:false,status:"ACTIVE"}];

test("BFF allow-list maps only the documented attribute, code and search routes", () => {
 for(const [m,r,u] of [["POST","search","/search"],["GET","attribute-codes","/attribute-codes"],["POST","attribute-codes","/attribute-codes"],["POST","attribute-code-defaults","/attribute-codes/defaults"],["GET","attributes/"+P,"/"+P+"/attributes"],["POST","attributes/"+P,"/"+P+"/attributes"],["POST","attribute-retire/"+P,"/attributes/"+P+"/retire"],["POST","attribute-code-decision/"+P,"/attribute-codes/"+P+"/decision"],["POST","attribute-code-retire/"+P,"/attribute-codes/"+P+"/retire"]]){
  assert.equal(registry.policy(m,r),true,r);assert.equal(registry.upstreamRoute(r),"/api/v1/clinical/patients"+u,r);
 }
 assert.equal(registry.policy("GET","search"),false,"search text never travels in a URL");
 assert.equal(registry.policy("POST","search-index-run"),false,"the index runner is not reachable from a browser");
 assert.equal(registry.policy("POST","attributes/not-a-uuid"),false);
 assert.equal(registry.policy("GET","attribute-retire/"+P),false);
});

test("attribute body uses only active governed codes and invents nothing", () => {
 const f=o=>({...a.EMPTY_FORM,...o});
 assert.equal(a.attributeBody(f({kind:"IDENTIFIER",code:"SYN.DRAFT",value:"v"}),codes,"c"),null,"a proposal is not usable");
 assert.equal(a.attributeBody(f({kind:"IDENTIFIER",code:"NOPE",value:"v"}),codes,"c"),null);
 assert.equal(a.attributeBody(f({kind:"IDENTIFIER",code:"SYN.ID",value:"v"}),codes,"c"),null,"issuer required by configuration");
 assert.deepEqual(a.attributeBody(f({kind:"IDENTIFIER",code:"SYN.ID",issuer:" I ",value:" v "}),codes,"c"),{commandId:"c",kind:"IDENTIFIER",code:"SYN.ID",issuer:"I",value:"v"});
 assert.deepEqual(a.attributeBody(f({kind:"CONTACT",code:"syn.use",value:"v"}),codes,"c"),{commandId:"c",kind:"CONTACT",code:"syn.use",value:"v"});
 assert.deepEqual(a.attributeBody(f({kind:"ALIAS",value:"n"}),[],"c"),{commandId:"c",kind:"ALIAS",value:"n"});
 // V489: occupation is free text like an alias, without a governed code.
 assert.deepEqual(a.attributeBody(f({kind:"OCCUPATION",value:" Teacher "}),codes,"c"),{commandId:"c",kind:"OCCUPATION",value:"Teacher"});
 assert.equal(a.attributeBody(f({kind:"OCCUPATION",value:"  "}),[],"c"),null);
 assert.ok(a.ATTRIBUTE_KINDS.includes("OCCUPATION"));
 assert.equal(a.attributeBody(f({kind:"ADDRESS"}),[],"c"),null);
 assert.deepEqual(a.attributeBody(f({kind:"ADDRESS",locality:"L"}),[],"c"),{commandId:"c",kind:"ADDRESS",locality:"L"});
 assert.deepEqual(a.activeCodes(codes,"ALIAS"),[]);
});

test("search body needs a full name and an ISO birth date", () => {
 assert.deepEqual(a.searchBody(" Ada Lovelace ","1990-05-17"),{legalName:"Ada Lovelace",dateOfBirth:"1990-05-17"});
 for(const [n,d] of [["Ada","1990-05-17"],["Ada Lovelace",""],["Ada Lovelace","17/05/1990"],["Ada Lovelace","1990-13-45"]])assert.equal(a.searchBody(n,d),null,n+d);
});

test("screens mount the panels on existing routes, bilingual, labelled, and honest about refusals", () => {
 const panel=read("apps/web/components/registry/PatientAttributes.tsx"),id=read("apps/web/components/registry/PatientIdentityPanel.tsx"),wb=read("apps/web/components/registry/RegistryWorkbench.tsx");
 assert.match(id,/<PatientSearch /);assert.match(id,/PatientAttributesPanel/);
 assert.match(wb,/PatientAttributesPanel/);assert.match(wb,/AttributeCodeGovernance/);
 assert.match(panel,/en:\{title/);assert.match(panel,/fr:\{title/);
 assert.match(panel,/Ce n'est pas un dossier vide/,"a refused read is never shown as empty");
 assert.doesNotMatch(panel,/dangerouslySetInnerHTML/);
 assert.doesNotMatch(panel+read("apps/web/lib/registry/attributes.ts"),/\b(MRN|NATIONAL_ID|PASSPORT|LUHN)\b/i,"no identifier system is shipped");
});

test("REG-13: a missing middle name or one other letter is a possible match, a shared single name is not", async () => {
 const {nearName,nameWords}=await import("../apps/web/lib/registry/near-name.ts");
 assert.equal(nameWords("MBARGA Éric"),nameWords("Eric Mbarga"));
 assert.equal(nearName("Mbarga Eric","Mbarga Jean Eric"),true);assert.equal(nearName("Mbarga Jean Eric","Eric Mbargo"),true);
 assert.equal(nearName("Mbarga Eric","Mbarga Paul"),false);assert.equal(nearName("Mbarga","Mbarga Eric"),false);
});
test("REG-16: a child's record is linked to the parent's, at registration and afterwards, and the link is part of the immutable record", () => {
 const page=read("apps/web/components/dashboards/office/ReceptionPages.tsx"),sql=read("services/clinical-core/db/migration/V1360__m01_child_linked_to_the_parents_record.sql"),
  java=read("services/clinical-core/src/main/java/org/medicuria/registration/PatientAttributeService.java");
 assert.match(page,/kind:"PARENT",value:v\.parent/);assert.match(page,/kind:"PARENT",value:parent/);assert.match(page,/Frère ou sœur/);
 assert.match(sql,/OLD\.related_patient_id\)/);assert.match(sql,/related_patient_id IS DISTINCT FROM patient_id/);
 assert.match(java,/"PARENT"->/);assert.match(java,/'SIBLING'/);
});

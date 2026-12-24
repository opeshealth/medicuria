/**
 * The identity settings of an installation: issuer, addresses and secrets must be complete and safe, or the service does not start.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {loadTrustedStaffIdentityConfig,OidcDeploymentConfigError} from "../apps/web/lib/oidc-deployment-config.mjs";
const {publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const issuer="https://identity.medicuria.org/realms/hospital",publicOrigin="https://staff.medicuria.org/";
const jwk={...publicKey.export({format:"jwk"}),kid:"key-2026",alg:"RS256",use:"sig"};
const env={
 MEDICURIA_OIDC_ISSUER:issuer,
 MEDICURIA_OIDC_AUTHORIZATION_ENDPOINT:issuer+"/protocol/openid-connect/auth",
 MEDICURIA_OIDC_TOKEN_ENDPOINT:issuer+"/protocol/openid-connect/token",
 MEDICURIA_OIDC_INTROSPECTION_ENDPOINT:issuer+"/protocol/openid-connect/token/introspect",
 MEDICURIA_PUBLIC_ORIGIN:publicOrigin,
 MEDICURIA_WORKFORCE_ORIGIN:"https://workforce.medicuria-clinical.org/",
 MEDICURIA_OIDC_CLIENT_ID:"medicuria-staff",
 MEDICURIA_OIDC_REDIRECT_URI:"https://staff.medicuria.org/api/auth/oidc/callback",
 MEDICURIA_OIDC_CLIENT_SECRET:"VaultSecret"+ "x".repeat(50),
 MEDICURIA_OIDC_FLOW_KEY:"a".repeat(64),
 MEDICURIA_STAFF_TOKEN_WRAP_KEY:"b".repeat(64),
 MEDICURIA_IDENTITY_AUDIT_PEPPER:"c".repeat(64),
 MEDICURIA_OIDC_API_AUDIENCE:"medicuria-clinical-core",
 MEDICURIA_CELL_ID:"55555555-5555-4555-8555-555555555555",
 MEDICURIA_EXPECTED_TENANT_ID:"11111111-1111-4111-8111-111111111111",
 MEDICURIA_EXPECTED_FACILITY_ID:"22222222-2222-4222-8222-222222222222",
 MEDICURIA_OIDC_JWKS_JSON:JSON.stringify({keys:[jwk]})
};
const denied=x=>assert.throws(()=>loadTrustedStaffIdentityConfig(x),OidcDeploymentConfigError);
test("P03-B0050 verified pinned issuer and tenant/facility routes only from trusted server config",()=>{
 const cfg=loadTrustedStaffIdentityConfig(env);
 assert.equal(cfg.publicOrigin,publicOrigin);
 assert.equal(cfg.oidc.issuer,issuer);
 assert.equal(cfg.oidc.clientId,env.MEDICURIA_OIDC_CLIENT_ID);
 assert.equal(cfg.oidc.redirectUri,env.MEDICURIA_OIDC_REDIRECT_URI);
 assert.equal(cfg.token.issuer,cfg.introspection.issuer);
 assert.equal(cfg.workforce.expectedTenantId,env.MEDICURIA_EXPECTED_TENANT_ID);
 assert.equal(cfg.workforce.expectedFacilityId,env.MEDICURIA_EXPECTED_FACILITY_ID);
 assert.equal(cfg.jwks.keys[0].kid,"key-2026");
 assert.equal(Object.isFrozen(cfg),true);
 assert.equal(Object.isFrozen(cfg.oidc),true);
 assert.equal(Object.isFrozen(cfg.jwks.keys[0]),true);
});
test("P03-B0050 all missing/short production secrets fail at startup, without fallback",()=>{
 for(const field of [
  "MEDICURIA_OIDC_ISSUER","MEDICURIA_OIDC_CLIENT_SECRET","MEDICURIA_OIDC_FLOW_KEY",
  "MEDICURIA_STAFF_TOKEN_WRAP_KEY","MEDICURIA_IDENTITY_AUDIT_PEPPER",
  "MEDICURIA_OIDC_JWKS_JSON","MEDICURIA_EXPECTED_TENANT_ID",
  "MEDICURIA_CELL_ID","MEDICURIA_EXPECTED_FACILITY_ID"
 ]){
  denied({...env,[field]:undefined});
 }
 denied({...env,MEDICURIA_OIDC_FLOW_KEY:"x"});
 denied({...env,MEDICURIA_OIDC_CLIENT_SECRET:"x"});
 denied({...env,MEDICURIA_IDENTITY_AUDIT_PEPPER:"0000"});
});
test("P03-B0050 cross-realm IdP, untrusted localhost, redirect URI and workforce spoofing rejected",()=>{
 for(const overrides of [
  {MEDICURIA_OIDC_ISSUER:"http://identity.medicuria.org/realms/hospital"},
  {MEDICURIA_OIDC_TOKEN_ENDPOINT:"https://evil.example.org/token"},
  {MEDICURIA_OIDC_AUTHORIZATION_ENDPOINT:issuer.replace("hospital","evil")+"/protocol/openid-connect/auth"},
  {MEDICURIA_OIDC_INTROSPECTION_ENDPOINT:issuer+"/protocol/openid-connect/token/introspect?token=x"},
  {MEDICURIA_PUBLIC_ORIGIN:"https://staff.medicuria.org:444/"},
  {MEDICURIA_OIDC_REDIRECT_URI:"https://attacker.example/callback"},
  {MEDICURIA_WORKFORCE_ORIGIN:"https://localhost/"},
  {MEDICURIA_WORKFORCE_ORIGIN:"https://workforce.medicuria-clinical.org/tenant/evil"}
 ])denied({...env,...overrides});
});
test("P03-B0050 refuses private JWK fields, duplicate KIDs, unsigned and remote JWKS hints",()=>{
 for(const keys of [
  [{...jwk,d:"private-key-material"}],
  [{...jwk,jku:"https://attacker.example/key.json"}],
  [{...jwk,use:"enc"}],
  [{...jwk,key_ops:["sign"]}],
  [{...jwk,alg:"none"}],
  [{...jwk},{...jwk}],
  []
 ])denied({...env,MEDICURIA_OIDC_JWKS_JSON:JSON.stringify({keys})});
 denied({...env,MEDICURIA_OIDC_JWKS_JSON:"not json"});
});

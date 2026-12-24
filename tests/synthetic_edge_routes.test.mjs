/**
 * The entry server of the demonstration stack: which addresses it passes on, which it refuses, and how it counts visitors for the sign-in
 * limit.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {edgeRoutes} from "../deploy/synthetic/e2e/edge-routes.mjs";
import {clientAddress} from "../deploy/synthetic/e2e/client-address.mjs";

const live=edgeRoutes({webHost:"app.medicuria.com",issuer:"https://app.medicuria.com/oidc"});
const local=edgeRoutes({webHost:"web-synthetic.test",issuer:undefined});

test("the issuer is served under its own path on the web host, with the prefix removed",()=>{
 for(const [url,path] of [["/oidc/.well-known/openid-configuration","/.well-known/openid-configuration"],["/oidc/jwks","/jwks"],
  ["/oidc/authorize?client_id=x&state=y","/authorize?client_id=x&state=y"],["/oidc/token","/token"],["/oidc","/"],["/oidc?x=1","/?x=1"]])
  assert.deepEqual(live("app.medicuria.com",url),{tls:true,host:"oidc-synthetic.test",port:443,path},url);
 // Only that exact prefix: /oidcx is the web app's.
 assert.equal(live("app.medicuria.com","/oidcx").host,"web");
});
test("the phone apps' three APIs are served on the web host, path unchanged",()=>{
 assert.deepEqual(live("app.medicuria.com","/api/v1/portal/me/home"),{host:"portal-core",port:8118,path:"/api/v1/portal/me/home"});
 assert.deepEqual(live("app.medicuria.com","/api/v1/hr/self/workday"),{host:"hr-payroll-core",port:8103,path:"/api/v1/hr/self/workday"});
 assert.deepEqual(live("app.medicuria.com","/api/v1/offline/status?x=1"),{host:"offline-sync-core",port:8099,path:"/api/v1/offline/status?x=1"});
 // Other /api/v1 services stay on their private names only.
 for(const url of ["/api/v1/clinical/x","/api/v1/operations/x","/api/v1/portalx","/api/v1/hrx"])assert.equal(live("app.medicuria.com",url).host,"web",url);
});
test("a path that could step out of its route is refused",()=>{
 for(const url of ["/oidc/../api/x","/oidc/./token","/oidc//token","/oidc/%2e%2e/x","/oidc/a%2Fb","/api/v1/portal/../hr/x","/api/v1/hr/..","/api/v1/offline/%5c..","/api/v1/portal/a\\..\\x"])
  assert.equal(live("app.medicuria.com",url),null,url);
 assert.equal(live("app.medicuria.com","http://evil.example/oidc/token"),null);
});
test("without a public issuer nothing changes: no /oidc route, private names as before",()=>{
 assert.equal(local("web-synthetic.test","/oidc/token").host,"web");
 assert.deepEqual(local("portal-api-synthetic.test","/api/v1/portal/me"),{host:"portal-core",port:8118,path:"/api/v1/portal/me"});
 assert.equal(local("unknown.example","/"),null);
 // An issuer on another host is never routed by the edge.
 assert.equal(edgeRoutes({webHost:"app.medicuria.com",issuer:"https://idp.example/oidc"})("app.medicuria.com","/oidc/token").host,"web");
 // The issuer's private name itself is not an edge route: services reach it directly.
 assert.equal(live("oidc-synthetic.test","/token"),null);
});
test("staff sign-in pages are served under /staff-signin on the web host when switched on; the back channel never is",()=>{
 const on=edgeRoutes({webHost:"app.medicuria.com",issuer:"https://app.medicuria.com/oidc",staffSignin:true});
 for(const [url,path] of [["/staff-signin/start?state=abc","/start?state=abc"],["/staff-signin/signin","/signin"],["/staff-signin/signin/first","/signin/first"],["/staff-signin/signin/pin","/signin/pin"]])
  assert.deepEqual(on("app.medicuria.com",url),{host:"staff-signin",port:8095,path},url);
 // The redeem call is only for the issuer, over the private network.
 for(const url of ["/staff-signin/internal/redeem","/staff-signin/internal","/staff-signin/Internal/redeem","/staff-signin/healthz/../internal/redeem","/staff-signin/%69nternal/redeem"])
  assert.equal(on("app.medicuria.com",url),null,url);
 // Switched off (the default): the path is the web app's, as before.
 assert.equal(live("app.medicuria.com","/staff-signin/start").host,"web");
});
test("the listener other devices reach answers for the web host only",()=>{
 const out=edgeRoutes({webHost:"app.medicuria.com",issuer:"https://app.medicuria.com/oidc",publishedOnly:true});
 for(const host of ["clinical-api-synthetic.test","clinical-cell.synthetic.internal","audit-api-synthetic.test","ops-api-synthetic.test"]){
  assert.equal(out(host,"/api/v1/x"),null,host);
  assert.ok(live(host,"/api/v1/x"),host);
 }
 for(const url of ["/login","/oidc/token","/api/v1/portal/me/home","/api/v1/hr/self/workday","/api/v1/offline/status"])
  assert.deepEqual(out("app.medicuria.com",url),live("app.medicuria.com",url),url);
});
test("the sign-in limit counts by the visitor, and a browser cannot choose the address it is counted under",()=>{
 // Reached directly: only the connection counts, whatever the browser writes.
 assert.equal(clientAddress("::ffff:192.168.1.20","9.9.9.9",false),"192.168.1.20");
 // Behind the hospital's own proxy: the entry that proxy wrote, which is the last one.
 assert.equal(clientAddress("172.18.0.1","9.9.9.9, 41.202.1.7",true),"41.202.1.7");
 for(const bad of [undefined,"","nonsense","41.202.1.7, "])assert.equal(clientAddress("172.18.0.1",bad,true),"172.18.0.1",String(bad));
 // One device can use every address of its IPv6 network: they count as one.
 assert.equal(clientAddress("172.18.0.1","2001:db8:1:2::5",true),"2001:db8:1:2::");
 assert.equal(clientAddress("172.18.0.1","2001:db8:1:2:9:9:9:9",true),"2001:db8:1:2::");
 assert.equal(clientAddress("172.18.0.1","2001:db8::7",true),"2001:db8:0:0::");
 // On only where the published port listens on the server itself.
 const file=f=>readFileSync(new URL("../deploy/synthetic/"+f,import.meta.url),"utf8");
 assert.match(file("compose.live.yaml"),/127\.0\.0\.1:13443:8444"\][\s\S]*MEDICURIA_EDGE_BEHIND_PROXY: "1"/);
 assert.match(file("compose.e2e.yaml"),/MEDICURIA_EDGE_BEHIND_PROXY:-0\}/);
 assert.match(file("e2e/tls-edge.mjs"),/published && BEHIND_PROXY/);
});

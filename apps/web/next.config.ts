import type { NextConfig } from 'next';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type catalogShape from './lib/app-shell/catalog.json';
const catalog: typeof catalogShape = JSON.parse(readFileSync(join(__dirname, 'lib/app-shell/catalog.json'), 'utf8'));
const publicPages:Record<string,Record<string,string>>=JSON.parse(readFileSync(join(__dirname,'lib/app-shell/public-page-routes.json'),'utf8'));
const publicPrefixes:Record<string,string>={catalog:"/ui/catalog/",printables:"/ui/printables/",documents:"/documents/",portalDocuments:"/portal/documents/",boundPrintables:"/workforce/printables/"};
const publicRewrites=Object.entries(publicPages).flatMap(([kind,entries])=>Object.entries(entries).map(([id,path])=>({source:path,destination:publicPrefixes[kind]+id})));
const screens=[...catalog.shared.screens,...catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens))];
const homes:Record<string,string>={...Object.fromEntries(catalog.groups.flatMap(group=>group.modules.map(module=>[module.id,module.home]))),...catalog.extraHomes};
// The registered English address is public; rewrite to the same existing server renderer.
// External requests to coded paths are redirected by proxy.ts before these rewrites.
// Old addresses (coded paths, earlier names, programme abbreviations) are redirected in one place: proxy.ts (canonicalRedirect).
const workstationRewrites=screens.map(screen=>({source:screen.route,destination:screen.route.startsWith("/portal/")?"/portal/patient?screen="+screen.id:"/workforce/clinical/"+screen.id}));
// Old coded API addresses still answer (installed phone builds, saved scripts): each is served by the route under its real name.
const renamedApi:[string,string][]=[["m15","blood-bank"],["m18","patient-portal"],["m19","billing-and-cashier"],["m33","identity-and-access"],["m36","devices-and-gateways"],["operations/m19","operations/billing-and-cashier"],["operations/m31","operations/forms-and-documents"]];
const renamedApiRewrites=renamedApi.map(([old,name])=>({source:"/api/"+old+"/:path*",destination:"/api/"+name+"/:path*"}));
const homeRewrites=Object.entries(homes).map(([area,path])=>({source:path,destination:"/workforce?area="+area}));
// Response hardening for every route, as a pure function of the environment (tests/web_security_headers.test.mjs).
// `next start` serves the headers computed when the app was built, so only values present at build time take effect.
type HeaderEnv=Record<string,string|undefined>;
// Same condition as demoLoginEnabled (lib/demo-login.mjs): the demo sign-in gate and this framing exception open together or not at all.
function syntheticPreview(env:HeaderEnv):boolean{
 const fixed="https://oidc-synthetic.test",trim=(v?:string)=>v?.replace(/\/$/,"");
 let synthetic=fixed;
 const named=trim(env.MEDICURIA_SYNTHETIC_ISSUER);
 if(named&&named!==fixed){
  try{
   const issuer=new URL(named),web=new URL(env.MEDICURIA_OPS_WEB_ORIGIN??"");
   if(issuer.protocol==="https:"&&web.protocol==="https:"&&issuer.host===web.host&&issuer.pathname==="/oidc"&&!issuer.search&&!issuer.username)synthetic=named;
  }catch{/* not a usable address: only the fixed synthetic issuer qualifies */}
 }
 return env.MEDICURIA_DEMO_LOGIN==="true"&&trim(env.MEDICURIA_OPS_OIDC_ISSUER)===synthetic&&!env.MEDICURIA_OIDC_ISSUER;
}
// Sign-in forms post to the app, which redirects to the issuer; browsers apply form-action to that redirect as well.
function issuerOrigins(env:HeaderEnv):string[]{
 const origins:string[]=[];
 for(const value of [env.MEDICURIA_OPS_OIDC_ISSUER,env.MEDICURIA_OIDC_ISSUER,env.MEDICURIA_OIDC_AUTHORIZATION_ENDPOINT,env.MEDICURIA_SYNTHETIC_ISSUER]){
  if(!value)continue;
  try{const u=new URL(value);if(u.protocol==="https:"&&!u.username&&!u.password&&!origins.includes(u.origin))origins.push(u.origin);}
  catch{/* not an address: left out */}
 }
 return origins;
}
function buildSecurityHeaders(env:HeaderEnv):{key:string;value:string}[]{
 const framed=syntheticPreview(env),development=env.NODE_ENV==="development",issuers=issuerOrigins(env);
 const policy=[
  "default-src 'self'",
  // Loose: Next writes its start-up scripts inline, and statically built pages cannot carry a per-request nonce.
  "script-src 'self' 'unsafe-inline'"+(development?" 'unsafe-eval'":""),
  // Loose: React style attributes and the inline styles of printed copies.
  "style-src 'self' 'unsafe-inline'",
  // data: for generated QR codes, blob: for a picture chosen on the device.
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'"+(development?" ws: wss:":""),
  "frame-src 'self'",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  // Loose when no issuer is known at build time: any https address, so sign-in is not cut off. Build with the issuer set to close it.
  "form-action 'self' "+(issuers.length>0?issuers.join(" "):"https:"),
  ...(framed?[]:["frame-ancestors 'self'"])
 ].join("; ");
 return [{key:"X-Content-Type-Options",value:"nosniff"},{key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},...(framed?[]:[{key:"X-Frame-Options",value:"SAMEORIGIN"}]),{key:"Strict-Transport-Security",value:"max-age=15552000"},{key:"Permissions-Policy",value:"camera=(self), microphone=(self), geolocation=()"},{key:"Content-Security-Policy",value:policy}];
}
const securityHeaders=buildSecurityHeaders(process.env);
const nextConfig: NextConfig={allowedDevOrigins:['127.0.0.1','localhost'],transpilePackages:['@medicuria/ux-core'],reactStrictMode:true,typescript:{ignoreBuildErrors:process.env.MEDICURIA_TYPES_CHECKED==='1'},images:{unoptimized:true},serverExternalPackages:['pg'],poweredByHeader:false,headers:async()=>[{source:"/:path*",headers:securityHeaders}],rewrites:async()=>({beforeFiles:[...publicRewrites,...workstationRewrites,...homeRewrites,...renamedApiRewrites],afterFiles:[],fallback:[]})};
export default nextConfig;

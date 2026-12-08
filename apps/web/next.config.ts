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
// Health programme pages moved from short codes to readable names; old bookmarks and links keep working.
const programmeAliasRedirects=Object.entries({fin:"health-financing",mal:"malaria",sur:"surveillance",uhc:"universal-health-coverage"}).flatMap(([from,to])=>[{source:`/workforce/programmes/${from}`,destination:`/workforce/programmes/${to}`,permanent:true},{source:`/workforce/programmes/${from}/:page`,destination:`/workforce/programmes/${to}/:page`,permanent:true}]);
const workstationRedirects=screens.flatMap(screen=>'legacyRoute' in screen&&typeof screen.legacyRoute==="string"&&!screen.legacyRoute.includes("?")?[{source:screen.legacyRoute,destination:screen.route,permanent:false}]:[]);
const workstationRewrites=screens.map(screen=>({source:screen.route,destination:screen.route.startsWith("/portal/")?"/portal/patient?screen="+screen.id:"/workforce/clinical/"+screen.id}));
const homeRewrites=Object.entries(homes).map(([area,path])=>({source:path,destination:"/workforce?area="+area}));
// Baseline response hardening for every route. No CSP here: Next inlines bootstrap scripts, so a CSP needs a nonce plan (reported, not guessed).
const isSyntheticPreview=process.env.MEDICURIA_DEMO_LOGIN==="true"&&!process.env.MEDICURIA_OIDC_ISSUER;
const securityHeaders=[{key:"X-Content-Type-Options",value:"nosniff"},{key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},...(isSyntheticPreview?[]:[{key:"X-Frame-Options",value:"SAMEORIGIN"}]),{key:"Strict-Transport-Security",value:"max-age=15552000"},{key:"Permissions-Policy",value:"camera=(self), microphone=(self), geolocation=()"}];
const nextConfig: NextConfig={allowedDevOrigins:['127.0.0.1','localhost'],transpilePackages:['@medicuria/ux-core'],reactStrictMode:true,typescript:{ignoreBuildErrors:true},images:{unoptimized:true},serverExternalPackages:['pg'],poweredByHeader:false,headers:async()=>[{source:"/:path*",headers:securityHeaders}],redirects:async()=>[...workstationRedirects,...programmeAliasRedirects],rewrites:async()=>({beforeFiles:[...publicRewrites,...workstationRewrites,...homeRewrites,{source:"/workforce/billing/settings",destination:"/workforce/revenue/billing?screen=M19-setup"}],afterFiles:[],fallback:[]})};
export default nextConfig;

import type { NextConfig } from 'next';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type catalogShape from './lib/app-shell/catalog.json';
const catalog: typeof catalogShape = JSON.parse(readFileSync(join(__dirname, 'lib/app-shell/catalog.json'), 'utf8'));
const screens=[...catalog.shared.screens,...catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens))];
const homes={...Object.fromEntries(catalog.groups.flatMap(group=>group.modules.map(module=>[module.id,module.home]))),...catalog.extraHomes};
// The registered English address is public; rewrite to the same existing server renderer.
// External requests to coded paths are redirected by proxy.ts before these rewrites.
const workstationRedirects=screens.flatMap(screen=>'legacyRoute' in screen&&typeof screen.legacyRoute==="string"&&!screen.legacyRoute.includes("?")?[{source:screen.legacyRoute,destination:screen.route,permanent:false}]:[]);
const workstationRewrites=screens.map(screen=>({source:screen.route,destination:screen.route.startsWith("/portal/")?"/portal/patient?screen="+screen.id:"/workforce/clinical/"+screen.id}));
const homeRewrites=Object.entries(homes).filter(([area,path])=>area!=="M28"&&typeof path==="string").map(([area,path])=>({source:path,destination:"/workforce?area="+area}));
const nextConfig: NextConfig={transpilePackages:['@medicuria/ux-core'],reactStrictMode:true,serverExternalPackages:['pg'],redirects:async()=>workstationRedirects,rewrites:async()=>({beforeFiles:[...workstationRewrites,...homeRewrites,{source:"/workforce/billing/settings",destination:"/workforce/revenue/billing?screen=M19-setup"}],afterFiles:[],fallback:[]})};
export default nextConfig;

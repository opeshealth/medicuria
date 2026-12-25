// Guard: no address a person can see carries an internal code (module, screen, page, role, template or document code).
// Addresses are lowercase English words. Old coded links may only be an INPUT that redirects, never a destination.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {RECORD_PAGES} from "../apps/web/components/record-detail/detail-routes.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const read=p=>readFileSync(join(root,p),"utf8");
const json=p=>JSON.parse(read(p));

/** One path segment or one query value that is an internal code. Case-insensitive, whole token. */
const CODE_TOKEN=new RegExp("^(?:"+[
 "m\\d{2}(?:-p\\d{2})?(?:-s\\d{2})?",   // M28, M28-S21, M17-P03-S01
 "m\\d{2}-[a-z0-9-]+",                   // M19-setup and the like
 "g-s\\d{2}",                            // G-S04
 "s\\d{2}",                              // S21
 "p\\d{2}",                              // P01
 "r\\d{2}[a-z]?",                        // R38, R38S
 "doc-[a-z0-9-]*",                       // DOC-M18-01
 "ht-[a-z]{2,4}-\\d+",                   // HT-AMB-001
 "[a-z]{1,5}-(?:f-)?p\\d{2}"             // UHC-F-P02, X-F-P01
].join("|")+")$","i");

/** The code-like tokens of an address: every path segment, every query value and the fragment. */
export function codedTokens(address){
 const [beforeHash,hash=""]=String(address).split("#");
 const [path,query=""]=beforeHash.split("?");
 const tokens=[...path.split("/"),...query.split("&").map(pair=>pair.includes("=")?pair.slice(pair.indexOf("=")+1):pair),hash];
 return tokens.map(t=>{try{return decodeURIComponent(t);}catch{return t;}}).filter(t=>t&&CODE_TOKEN.test(t));
}
/** Whole path segments that are an abbreviation, not a word. Each one was replaced by the words it stands for. */
const ABBREVIATED_SEGMENT=new Set(["fin","mal","sur","uhc"]);
export function abbreviatedSegments(address){return String(address).split(/[?#]/)[0].split("/").filter(s=>ABBREVIATED_SEGMENT.has(s.toLowerCase()));}
const READABLE=/^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

/** Problems in a list of [label,address] pairs: coded, not lowercase-hyphenated words, or used twice. */
export function addressProblems(entries){
 const problems=[],seen=new Map();
 for(const [label,address] of entries){
  if(typeof address!=="string"||!READABLE.test(address))problems.push(label+": not a lowercase hyphenated address: "+address);
  else if(codedTokens(address).length)problems.push(label+": coded address: "+address);
  else if(abbreviatedSegments(address).length)problems.push(label+": abbreviated address: "+address);
  if(seen.has(address))problems.push(label+": duplicate of "+seen.get(address)+": "+address);else seen.set(address,label);
 }
 return problems;
}

export function catalogueEntries(catalog){
 const modules=catalog.groups.flatMap(g=>g.modules);
 return [
  ...[...catalog.shared.screens,...modules.flatMap(m=>m.screens)].map(s=>["screen "+s.id,s.route]),
  ...modules.map(m=>["home "+m.id,m.home]),
  ...Object.entries(catalog.extraHomes??{}).map(([id,home])=>["home "+id,home])
 ];
}
const publicEntries=routes=>Object.entries(routes).flatMap(([kind,group])=>Object.entries(group).map(([id,path])=>[kind+" "+id,path]));

// ---- source scan -----------------------------------------------------------------------------------------------
const PAGE_ROOT=/^\/(?!api\/|_next\/)[A-Za-z]/;
const CODED_FAMILY="/workforce/clinical/|/workforce/printables/|/portal/documents/|/documents/|/ui/printables/|/ui/catalog/";
const SELECTOR="screen|area|module|template|templateId|screenId|docId|doc";
const esc=s=>s.replace(/[\\/]/g,c=>"\\"+c);
/** An address assembled from an identifier: a coded family prefix, or a selector query key, joined to a value. */
const ASSEMBLED=[
 new RegExp("[\"'`](?:"+esc(CODED_FAMILY)+")[\"'`]\\s*\\+"),
 new RegExp("`[^`]*(?:"+esc(CODED_FAMILY)+")\\$\\{"),
 new RegExp("[\"'`][^\"'`]*[?&](?:"+SELECTOR+")=[\"'`]\\s*\\+"),
 new RegExp("`[^`]*[?&](?:"+SELECTOR+")=\\$\\{")
];
const NAVIGATION=/href|action=|formAction|\.push\(|\.replace\(|pushState\(|replaceState\(|redirect\(|location\.(?:assign|href|search|hash)/;
const LITERAL=/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;

/** Coded page addresses written in one source text. Returns "line N: text" for each finding. */
export function scanSource(text){
 const found=[];
 text.split("\n").forEach((line,i)=>{
  if(/^\s*(?:\/\/|\*|\/\*)/.test(line))return;
  for(const m of line.matchAll(LITERAL)){
   const value=m[2].replace(/\$\{[^}]*\}/g,"\u0000");
   const isPage=PAGE_ROOT.test(value)||(/^[?&#]/.test(value)&&NAVIGATION.test(line));
   if(isPage&&codedTokens(value.replace(/\u0000/g,"x")).length)found.push("line "+(i+1)+": "+m[2].slice(0,120));
   else if(PAGE_ROOT.test(value)&&abbreviatedSegments(value).length)found.push("line "+(i+1)+": abbreviated address: "+m[2].slice(0,120));
  }
  if(NAVIGATION.test(line)||/["'`]\/(?:workforce|portal|documents|ui)\//.test(line))for(const rule of ASSEMBLED){const hit=line.match(rule);if(hit)found.push("line "+(i+1)+": assembled from an identifier: "+hit[0].slice(0,120));}
 });
 return found;
}
function sourceFiles(dir,skip){
 const out=[];
 for(const name of readdirSync(join(root,dir))){
  const rel=dir+"/"+name;
  if(skip.includes(rel)||name==="node_modules")continue;
  if(statSync(join(root,rel)).isDirectory())out.push(...sourceFiles(rel,skip));
  else if(/\.(?:tsx?|jsx?|mjs)$/.test(name)&&!/\.(?:test|spec)\.|\.d\.m?ts$/.test(name))out.push(rel);
 }
 return out;
}

// ---- the guard ------------------------------------------------------------------------------------------------
const catalog=json("apps/web/lib/app-shell/catalog.json");
const publicRoutes=json("apps/web/lib/app-shell/public-page-routes.json");

test("the code detector knows every family of internal code and leaves words and record references alone",()=>{
 for(const coded of ["/workforce/clinical/M28-S21","/workforce/M28","/G-S04","/workforce/operations/M21/M21-S03","/workforce/printables/P01","/portal/documents/DOC-M18-01","/documents/doc-m01-02",
  "/ui/printables/HT-AMB-001","/workforce/specialties/M17-P03-S01","/workforce?area=M02","/portal/patient?screen=M18-S04&lang=fr","/workforce/revenue/billing?screen=M19-setup","/workforce/revenue/billing#S03",
  "/workforce/statistics/reports?type=R38S","/workforce/programmes/universal-health-coverage/UHC-F-P02","/workforce/x/s21","/workforce/x?tab=p09"])assert.ok(codedTokens(coded).length,coded);
 for(const plain of ["/workforce/statistics/dashboard","/workforce/hr/roster","/portal/patient/patient-home?lang=fr","/workforce/printables/reception/patient-identity-card?ref=11111111-1111-4111-8111-111111111111",
  "/workforce/clinical-notes/clinical-workspace?patientId=3f0c2f0e-8a52-4d7b-9a53-0f4f6f1f2a10&encounterId=7","/workforce/programmes/exchange/outbox","/login?workspace=operations&lang=en","/portal/patient?screen=appointment",
  "/ui/catalog/reliability/posture","/documents/reporting/dhis2-aggregate-activity-report","/workforce/surgery/theatre-schedule#app-content"])assert.deepEqual(codedTokens(plain),[],plain);
});

test("every catalogue route and role home is a unique, readable, code-free address",()=>{
 const entries=catalogueEntries(catalog);
 assert.ok(entries.length>=261+40);
 assert.deepEqual(addressProblems(entries),[]);
});

test("every public preview, document and printable slug is a unique, readable, code-free address",()=>{
 const entries=publicEntries(publicRoutes);
 assert.deepEqual(Object.keys(publicRoutes).sort(),["boundPrintables","catalog","documents","portalDocuments","printables"]);
 assert.ok(entries.length>=953);
 assert.deepEqual(addressProblems(entries),[]);
 // The two mapping files never share an address either.
 assert.deepEqual(addressProblems([...catalogueEntries(catalog),...entries]),[]);
 // Each coded identifier that a page renders for has a readable address.
 for(const [file,constant,kind] of [["apps/web/lib/print-bound/bindings.ts","BOUND_CODES","boundPrintables"],["apps/web/lib/patient-portal/documents.ts","M18_DOC_IDS","portalDocuments"]]){
  const ids=JSON.parse(read(file).match(new RegExp("export const "+constant+"\\s*=\\s*(\\[[^\\]]+\\])\\s*as const"))[1]);
  assert.deepEqual(Object.keys(publicRoutes[kind]).sort(),[...ids].sort(),kind);
 }
 for(const template of json("registers/hospital-document-template-catalog-v1.json").templates)assert.ok(publicRoutes.documents[template.id],template.id);
 const structured=readdirSync(join(root,"apps/web/app/ui/printables")).filter(f=>/^catalog-.*\.json$/.test(f)).flatMap(f=>json("apps/web/app/ui/printables/"+f));
 for(const template of structured)assert.ok(publicRoutes.printables[template.id],template.id);
});

test("programme workspace slugs are readable and unique within their area",()=>{
 const source=read("apps/web/lib/programmes/pages.ts");
 const lists=[...source.matchAll(/export const ([A-Z_]*PAGES)\b[^=]*=\s*\[([\s\S]*?)\n\];/g)];
 assert.ok(lists.length>=5);
 for(const [,name,body] of lists){
  const slugs=[...body.matchAll(/\bslug:"([^"]*)"/g)].map(m=>m[1]);
  assert.ok(slugs.length>0,name);
  assert.deepEqual(addressProblems(slugs.map(slug=>[name+" "+slug,"/"+slug])),[],name);
 }
});

test("programme areas are addressed in words; an abbreviated saved link only redirects",async()=>{
 const {canonicalRedirect,programmeAreaPaths}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
 const base="apps/web/app/workforce/programmes";
 // Updated 2026-12-19: the drawn programmes menu (0ffed1cb5) adds Help, Notifications, Reports and Settings as plain-word pages next to the areas.
 const SHARED_PAGES=["help","notifications","reports","settings"];
 for(const name of SHARED_PAGES)assert.deepEqual(addressProblems([["programmes "+name,"/workforce/programmes/"+name]]),[],name);
 const folders=readdirSync(join(root,base)).filter(name=>statSync(join(root,base,name)).isDirectory()&&!SHARED_PAGES.includes(name)).sort();
 assert.deepEqual(folders,["exchange","health-financing","malaria","surveillance","universal-health-coverage"]);
 assert.deepEqual({...programmeAreaPaths},{fin:"health-financing",mal:"malaria",sur:"surveillance",uhc:"universal-health-coverage"});
 const areas=[...read("apps/web/lib/programmes/pages.ts").match(/const programmePages=(.*) as const;/)[1].matchAll(/\["([^"]+)",/g)].map(m=>m[1]).sort();
 assert.deepEqual(areas,folders,"page references use the folder words");
 for(const [old,words] of Object.entries(programmeAreaPaths)){
  assert.ok(folders.includes(words),words);
  assert.deepEqual(abbreviatedSegments("/workforce/programmes/"+old+"/dashboard"),[old]);
  assert.equal(canonicalRedirect("/workforce/programmes/"+old,""),"/workforce/programmes/"+words);
  assert.equal(canonicalRedirect("/workforce/programmes/"+old+"/dashboard","lang=fr"),"/workforce/programmes/"+words+"/dashboard?lang=fr");
  assert.equal(canonicalRedirect("/workforce/programmes/"+words+"/dashboard","lang=fr"),null,"the readable address is rendered, not redirected");
  assert.equal(canonicalRedirect("/api/programmes/proxy/"+old+"/cases",""),null,"service calls are not page addresses");
 }
 assert.equal(canonicalRedirect("/workforce/programmes/exchange/outbox",""),null);
 assert.equal(canonicalRedirect("/workforce/programmes/sur/a/b",""),null);
 // Every registered programme page address is readable and free of abbreviations.
 const routes=json("registers/health-programmes.json").pages.map(p=>[p.id,p.route]);
 assert.ok(routes.length>=58);
 assert.deepEqual(addressProblems(routes),[]);
});

test("coded saved links are redirected to a readable address, never rendered in place",async()=>{
 const {canonicalRedirect,screens,roleHomes}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
 const {publicPageRedirect,publicPagePrefixes,readableAddress}=await import("../apps/web/lib/app-shell/public-page-routes.mjs");
 const land=(path,search="")=>canonicalRedirect(path,search)??publicPageRedirect(path,search);
 for(const s of screens)for(const old of ["/workforce/clinical/"+s.id,"/"+s.id,"/workforce/"+s.id,...(s.legacyRoute&&!s.legacyRoute.includes("?")?[s.legacyRoute]:[])]){
  const to=land(old,"lang=fr&screen="+s.id+"&area="+s.id.slice(0,3));
  assert.equal(to,s.route+"?lang=fr",old);assert.deepEqual(codedTokens(to),[],old);
 }
 for(const s of screens.filter(s=>s.legacyRoute?.includes("?"))){const [path,query]=s.legacyRoute.split("?");assert.equal(land(path,query+"&lang=fr"),s.route+"?lang=fr",s.legacyRoute);}
 for(const [area,home] of Object.entries(roleHomes))assert.equal(land("/workforce","area="+area),home,area);
 for(const [kind,group] of Object.entries(publicRoutes))for(const [id,path] of Object.entries(group)){
  assert.equal(land(publicPagePrefixes[kind]+id,"ref=11111111-1111-4111-8111-111111111111"),path+"?ref=11111111-1111-4111-8111-111111111111",kind+" "+id);
  assert.equal(land(path,"lang=fr"),null,path);
 }
 assert.equal(readableAddress("/workforce/clinical/M11-S02?patientId=7#result"),screens.find(s=>s.id==="M11-S02").route+"?patientId=7#result");
 assert.equal(readableAddress("/workforce/doctor"),"/workforce/doctor");
 assert.equal(readableAddress("https://example.invalid/M01"),"https://example.invalid/M01");
 // The request filter sees every page family that has a coded entry address.
 const proxy=read("apps/web/proxy.ts");
 for(const matcher of ['"/workforce/:path*"','"/ui/:path*"','"/documents/:path*"','"/portal/documents/:path*"','"/portal/patient/:path*"'])assert.ok(proxy.includes(matcher),matcher);
 assert.match(proxy,/canonicalRedirect\([^)]*\)\?\?publicPageRedirect\(/);
});

test("pages that take an identifier in their address only render behind a readable address",()=>{
 const dynamic=sourceFiles("apps/web/app",["apps/web/app/api"]).filter(f=>/\/\[[^/]+\]\/page\.tsx$/.test(f)).sort();
 const programme=/^apps\/web\/app\/workforce\/programmes\/[a-z]+(?:-[a-z]+)*\/\[page\]\/page\.tsx$/;      // readable slugs, checked above
 const rewritten={                                                                               // rendered through a rewrite from a readable address
  "apps/web/app/documents/[templateId]/page.tsx":"documents","apps/web/app/portal/documents/[docId]/page.tsx":"portalDocuments",
  "apps/web/app/ui/catalog/[screenId]/page.tsx":"catalog","apps/web/app/ui/printables/[templateId]/page.tsx":"printables",
  "apps/web/app/workforce/printables/[code]/page.tsx":"boundPrintables","apps/web/app/workforce/clinical/[screenId]/page.tsx":"workstation"};
 assert.ok(dynamic.length>=20);
 const config=read("apps/web/next.config.ts");
 assert.match(config,/beforeFiles:\[\.\.\.publicRewrites,\.\.\.workstationRewrites,\.\.\.homeRewrites/);
 for(const file of dynamic){
  if(programme.test(file))continue;
  // 2026-12-09: a hospital area is addressed by its readable, administrator-chosen slug (/workforce/hospital-areas/duty-room).
  // The page must refuse anything that is not such a slug before it renders.
  // A ward page carries the ward code in lower case (readable, e.g. /workforce/wards/w-07) and rejects anything else first.
  if(file==="apps/web/app/workforce/wards/[ward]/page.tsx"){assert.match(read(file),/if\(!validWardSlug\(ward\)\)notFound\(\);/,file);continue;}
  if(file==="apps/web/app/workforce/hospital-areas/[area]/page.tsx"){assert.match(read(file),/if\(!codeFromSlug\(area\)\)notFound\(\);/,file);continue;}
  // 2026-12-13: a stock request is addressed by its readable number (/workforce/stock-requests/REQ-0207); the page refuses anything else first.
  if(file==="apps/web/app/workforce/stock-requests/[requestNo]/page.tsx"||file==="apps/web/app/workforce/stores/requests/[requestNo]/page.tsx"){assert.match(read(file),/requestNoParam\(\(await params\)\.requestNo\)/,file);continue;}
  // 2026-12-19: drawing 16 gives the blood bank Reports, Settings and Help plain-word addresses on this page (0ffed1cb5); every other value is
  // an old screen code that only redirects, and anything else is refused first.
  if(file==="apps/web/app/workforce/blood-bank/[screen]/page.tsx"){const src=read(file);
   assert.match(src,/const EXTRA=\["reports","settings","help","notifications"\] as const;/,file);assert.match(src,/if\(!\(SCREEN_IDS as readonly string\[\]\)\.includes\(screen\)\)notFound\(\);\s*redirect\(screenPath\(screen\)\);/,file);continue;}
  // 2026-12-19: the drawn HR pages (0ffed1cb5) address an HR area or list by its plain-word id (/workforce/hr/area/roster,
  // /workforce/hr/list/leave/<record>); anything that is not a known area or list is refused first.
  if(file==="apps/web/app/workforce/hr/area/[area]/page.tsx"){assert.match(read(file),/if\(!areaById\(id\)\)notFound\(\);/,file);continue;}
  if(file==="apps/web/app/workforce/hr/list/[key]/page.tsx"||file==="apps/web/app/workforce/hr/list/[key]/[id]/page.tsx"){assert.match(read(file),/if\(!col\(key\)\)notFound\(\);/,file);continue;}
  // 2026-12-19: the drawn payroll workspace (0ffed1cb5) takes plain-word screen names and record ids (/workforce/hr/payroll/runs/<id>);
  // more than four segments, or any segment that is not letters, digits and hyphens, is refused first.
  if(file==="apps/web/app/workforce/hr/payroll/[[...path]]/page.tsx"){assert.match(read(file),/if\(path\.length>4\|\|path\.some\(p=>!\/\^\[A-Za-z0-9-\]\{1,64\}\$\/\.test\(p\)\)\)notFound\(\);/,file);continue;}
  // 2026-12-19: a drawn HR staff file is addressed by the staff reference (/workforce/hr/staff/<ref>); a malformed one is refused first.
  if(file==="apps/web/app/workforce/hr/staff/[id]/page.tsx"){assert.match(read(file),/if\(!\/\^\[A-Za-z0-9-\]\{1,64\}\$\/\.test\(id\)\)notFound\(\);/,file);continue;}
  // 2026-12-23: a printable list is addressed by its plain-word name (/workforce/print-lists/duty-roster); anything else is refused first.
  if(file==="apps/web/app/workforce/print-lists/[list]/page.tsx"){assert.match(read(file),/if\(!\/\^\[a-z\]\+\(-\[a-z0-9\]\+\)\*\$\/\.test\(list\)\)notFound\(\);/,file);continue;}
  // 2026-12-22: a staff account request is opened from the notification by its reference; anything else is refused first.
  if(file==="apps/web/app/workforce/hr/accounts/[id]/page.tsx"){const src=read(file);
   assert.match(src,/if\(!\/\^\[a-f0-9-\]\{36\}\$\/i\.test\(id\)\)notFound\(\);/,file);assert.ok(src.indexOf("notFound();")<src.indexOf("return renderPeople("),file);continue;}
  // 2026-12-24: the message about an incident links here by its reference. The page refuses anything else first, then only redirects.
  if(file==="apps/web/app/workforce/incidents/[incidentId]/page.tsx"){const src=read(file);
   assert.match(src,/if\(!UUID\.test\(incidentId\)\)notFound\(\);/,file);assert.ok(src.indexOf("notFound();")<src.lastIndexOf("redirect("),file);assert.doesNotMatch(src,/return\s*</,file);continue;}
  // 2026-12-19: the drawn work-area desks (0ffed1cb5, 7bbdb09d5: insurance, referrals, records, maintenance, mortuary, nutrition, support
  // clinics, transport, ward views) take a plain-word screen slug of their own register (plus reports, settings, help, notifications).
  // The page looks the slug up and refuses an unknown one with notFound() before the register renders; no screen code is ever a destination.
  if(/^apps\/web\/app\/workforce\/[a-z-]+(?:\/[a-z-]+)?\/\[(?:screen|view)\]\/page\.tsx$/.test(file)&&!read(file).includes("redirect(screenPath(")){const src=read(file);
   assert.match(src,/if\(![^\n]*\)notFound\(\);/,file+" must refuse an unknown screen slug first");
   assert.ok(src.indexOf("notFound();")<src.lastIndexOf("return <"),file+" refuses before the register renders");continue;}
  // 2026-12-19: the drawn stock-office record pages (023d60f74: procurement and stores) sit under their work area's plain-word address. The
  // area guard runs first, then a malformed reference sends the reader back to the list before anything renders.
  if(/^apps\/web\/app\/workforce\/(?:procurement|stores)\//.test(file)&&read(file).includes("guardStockArea(")){const src=read(file);
   assert.match(src,/if\s*\(![^\n]*\.test\([^\n]*\)\s*redirect\("\/workforce\/(?:procurement|stores)\/[a-z-]+"\);/,file+" must refuse a malformed reference first");
   assert.ok(src.search(/\)\s*redirect\("\/workforce/)<src.lastIndexOf("return <"),file);continue;}
  // 2026-12-19: one record of a drawn programme register (0ffed1cb5): the same readable slug as the [page] page, then the record; the shared
  // ProgrammeAreaPage refuses an unknown slug with notFound() before anything renders.
  if(/^apps\/web\/app\/workforce\/programmes\/[a-z]+(?:-[a-z]+)*\/\[page\]\/\[record\]\/page\.tsx$/.test(file)){
   assert.match(read(file),/return <ProgrammeAreaPage area="[a-z-]+" slug=\{page\}/,file);
   assert.match(read("apps/web/components/programmes/drawn/areaPage.tsx"),/if\(res\.kind==="none"\)notFound\(\);/);continue;}
  // 2026-12-19: a work area whose drawing (0ffed1cb5) gives its screens plain-word slugs on the old [screen] page renders only a slug of its
  // drawn group; an old screen code still only redirects, and anything else is refused first.
  if(/\/\[screen\]\/page\.tsx$/.test(file)&&/if\(inGroup_\d+\("\/workforce\/[a-z-]+\/?",screen\)\)(?:return |\{[^{}]*return )</.test(read(file))){const src=read(file);
   assert.match(src,/notFound\(\);\s*redirect\(screenPath\(screen\)\);/,file);
   assert.equal(src.match(/return\s*</g).length,1,file+" renders only the drawn slug");continue;}
  // 2026-12-19: the public printed-paper check is the fixed QR target printed on every letterhead (components/print/letterhead-model.ts), so it
  // cannot move to another address. Its variable parts are two UUIDs and a 32-letter print code, never a screen code; malformed ones are
  // answered "not valid" before anything is read.
  if(file==="apps/web/app/verify/print/[cell]/[facility]/[code]/page.tsx"){const src=read(file);
   assert.match(src,/if\(!uuid\.test\(cell\)\|\|!uuid\.test\(facility\)\|\|!\/\^\[A-Z2-7\]\{32\}\$\/\.test\(code\)\)return \{valid:false\};/,file);continue;}
  if(Object.hasOwn(rewritten,file)){if(rewritten[file]!=="workstation")assert.ok(config.includes(rewritten[file]+":"),file);continue;}
  // A one-record page sits under its work area's readable address; the record reference is the only variable part and the
  // server guard rejects a malformed one before anything renders or is read (components/record-detail/guard.ts).
  const record=Object.entries(RECORD_PAGES).find(([,page])=>file==="apps/web/app"+page.base+"/"+file.split("/").at(-2)+"/page.tsx");
  if(record){
   assert.doesNotMatch(record[1].base,/(?:^|\/)(?:M\d{2}|P\d{2}|G-S\d{2})(?:\/|$)/i,file);
   assert.ok(read(file).includes("guardRecordPage(\""+record[0]+"\","),file+" must check the record reference first");
   continue;
  }
  // Every other identifier page is a saved-link entry: it must do nothing but redirect to the readable address.
  // The address in a notice of human resources goes through one shared step, which itself only redirects.
  if(file==="apps/web/app/workforce/hr/approval/[id]/page.tsx"){assert.match(read(file),/\{return decisionsAddress\(\(await params\)\.id\);\}/,file);
   const step=read("apps/web/app/workforce/hr/decisions-address.ts");assert.match(step,/Promise<never>/);assert.doesNotMatch(step,/return\s*</);continue;}
  const source=read(file);
  assert.match(source,/redirect\(screenPath\(/,file+" must only redirect to the readable address");
  assert.doesNotMatch(source,/return\s*</,file+" must not render at a coded address");
 }
});

test("no link, navigation or history call in the app writes a coded address",()=>{
 const files=[...sourceFiles("apps/web/app",["apps/web/app/api"]),...sourceFiles("apps/web/components",[])];
 assert.ok(files.length>200);
 const findings=files.flatMap(file=>scanSource(read(file)).map(f=>file+" "+f));
 assert.deepEqual(findings,[]);
});

test("negative cases: the guard fails when a coded address is put back",()=>{
 // A coded catalogue route, on a copy of the real catalogue.
 const copy=structuredClone(catalog);
 const target=copy.groups.flatMap(g=>g.modules).flatMap(m=>m.screens).find(s=>s.id==="M28-S21")??copy.shared.screens[0];
 target.route="/workforce/clinical/M28-S21";
 const problems=addressProblems(catalogueEntries(copy));
 assert.equal(problems.length,1);assert.match(problems[0],/M28-S21|G-S01/);assert.match(problems[0],/\/workforce\/clinical\/M28-S21$/);
 // A coded role home and a coded lowercase route.
 assert.equal(addressProblems([["home M28","/workforce/M28"]]).length,1);
 assert.equal(addressProblems([["screen","/workforce/statistics/m28-s21"]]).length,1);
 assert.equal(addressProblems([["doc","/portal/documents/doc-m18-01"]]).length,1);
 assert.equal(addressProblems([["print","/workforce/printables/p01"]]).length,1);
 // An abbreviated path segment, in a catalogue route and in source. Words that merely contain the letters are fine.
 for(const old of ["fin","mal","sur","uhc"]){
  assert.equal(addressProblems([["page","/workforce/programmes/"+old+"/dashboard"]]).length,1,old);
  const abbreviated=structuredClone(catalog);abbreviated.shared.screens[0].route="/workforce/"+old+"/dashboard";
  assert.match(addressProblems(catalogueEntries(abbreviated)).join("|"),/abbreviated address/,old);
  assert.equal(scanSource('<Link href="/workforce/programmes/'+old+'/dashboard">Open</Link>').length,1,old);
 }
 assert.deepEqual(addressProblems([["a","/workforce/programmes/malaria/dashboard"],["b","/workforce/surgery/final-count"]]),[]);
 assert.deepEqual(scanSource('fetch("/api/programmes/proxy/sur/cases");'),[]);
 // A duplicated slug.
 assert.equal(addressProblems([["a","/documents/reception/consent"],["b","/documents/reception/consent"]]).length,1);
 // Coded addresses in source.
 for(const bad of [
  '<Link href="/workforce/clinical/M28-S21">Open</Link>',
  "<a href='/portal/documents/DOC-M18-01'>Summary</a>",
  'router.push("/portal/patient?screen=M18-S04");',
  'router.replace("/workforce?area=M02");',
  'window.history.replaceState(null,"","?screen=M19-S03");',
  'history.pushState(null,"","#S03");',
  'redirect("/workforce/printables/P01");',
  '<Link href={"/workforce/printables/"+code}>Print</Link>',
  '<Link href={`/ui/catalog/${screen.id}`}>Preview</Link>',
  '<a href={"/portal/patient?screen="+id}>Go</a>',
  'router.push(`/workforce/revenue/billing?screen=${tab}`);',
  'const target="/workforce/operations/M21/M21-S03";'
 ])assert.equal(scanSource(bad).length>0,true,bad);
 // Readable addresses, API calls and record references are not findings.
 for(const good of [
  '<Link href="/workforce/statistics/dashboard">Open</Link>',
  '<Link href={screenPath("M28-S21")}>Open</Link>',
  '<Link href={catalogPath(screen.id)}>Preview</Link>',
  'router.push("/portal/patient?screen=appointment&lang="+lang);',
  'fetch("/api/operations/proxy/M22/stores/reports/reorder?limit=100");',
  'const rows=await call("M31/documents/"+id+"/content");',
  '<a href={"/portal/documents?lang="+locale}>All</a>',
  '<a href={`${screenPath("M05-S01")}?patientId=${encodeURIComponent(id)}`}>Chart</a>',
  'if(screen==="M32-S02")return null;'
 ])assert.deepEqual(scanSource(good),[],good);
});

test("the staff office is addressed as human resources; an abbreviated saved link only redirects",async()=>{
 const {canonicalRedirect,screenPath,homePath}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
 const {publicPageRedirect,publicPageRoutes}=await import("../apps/web/lib/app-shell/public-page-routes.mjs");
 const short=/\/hr(?:-manager)?(?:\/|$)/;
 const all=[...catalogueEntries(catalog),...publicEntries(publicRoutes)];
 assert.deepEqual(all.filter(e=>short.test(JSON.stringify(e))),[]);
 assert.equal(screenPath("M24-S01"),"/workforce/human-resources/staff-directory");
 assert.equal(homePath("M24"),"/workforce/human-resources-manager");
 assert.equal(canonicalRedirect("/workforce/hr/staff-roster","lang=fr"),"/workforce/human-resources/staff-roster?lang=fr");
 assert.equal(canonicalRedirect("/workforce/hr-manager",""),"/workforce/human-resources-manager");
 assert.equal(canonicalRedirect("/workforce/human-resources/staff-roster",""),null);
 assert.equal(publicPageRoutes.catalog["M24-S01"],"/ui/catalog/human-resources/staff-directory");
 assert.equal(publicPageRedirect("/ui/catalog/hr/staff-directory",""),"/ui/catalog/human-resources/staff-directory");
 assert.equal(publicPageRedirect("/documents/hr-manager/staff-duty-roster","lang=fr"),"/documents/human-resources-manager/staff-duty-roster?lang=fr");
 assert.equal(publicPageRedirect("/ui/printables/hr-manager/payroll-payslip",""),"/ui/printables/human-resources-manager/payroll-payslip");
 assert.equal(publicPageRedirect("/documents/hr-manager/no-such-page",""),null);
});

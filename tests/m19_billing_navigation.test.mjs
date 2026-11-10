import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {TABS,tabFromLocation,tabUrl} from "../apps/web/lib/m19/tab-url.mjs";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const read=(p)=>readFileSync(join(root,p),"utf8");

test("the seven billing screens and Setup are the only selectable workbenches",()=>{
 assert.deepEqual([...TABS],["S01","S02","S03","S04","S05","S06","S07","setup"]);
});

test("a #hash selects its workbench (the legacy and shell-catalog form)",()=>{
 for(const t of TABS)assert.equal(tabFromLocation("",`#${t}`),t);
 assert.equal(tabFromLocation("","S04"),"S04","hash without the leading #");
});

test("?screen= and ?tab= are accepted as direct links, case-insensitively",()=>{
 assert.equal(tabFromLocation("?screen=S03",""),"S03");
 assert.equal(tabFromLocation("?tab=s05",""),"S05");
 assert.equal(tabFromLocation("?screen=SETUP",""),"setup");
 assert.equal(tabFromLocation("?other=1&screen=S07",""),"S07");
});

test("a hash wins over a query, because it is the most recent in-page choice",()=>{
 assert.equal(tabFromLocation("?screen=S03","#S06"),"S06");
 assert.equal(tabFromLocation("?screen=S03","#nonsense"),"S03","an unknown hash falls through to a valid query");
});

test("unknown, empty or hostile values select nothing, so the caller uses its default",()=>{
 for(const [s,h] of [["",""],["?screen=S99",""],["","#S9"],["?screen=","#"],["?screen=<script>",""],["","#../../etc"],["?screen=S01%00",""],[undefined,undefined]])
  assert.equal(tabFromLocation(s,h),null,JSON.stringify([s,h]));
});

test("tabUrl keeps the path and unrelated query, drops screen/tab, and sets the hash",()=>{
 assert.equal(tabUrl("/workforce/revenue/billing","","S03"),"/workforce/revenue/billing#S03");
 assert.equal(tabUrl("/workforce/revenue/billing","?screen=S01&lang=fr","S05"),"/workforce/revenue/billing?lang=fr#S05");
 assert.equal(tabUrl("/workforce/revenue/billing","?tab=S02&screen=S02","setup"),"/workforce/revenue/billing#setup");
 assert.throws(()=>tabUrl("/x","","S99"),/unknown_tab/);
 assert.throws(()=>tabUrl("/x","","javascript:alert(1)"),/unknown_tab/);
});

test("every M19 link in the shell catalog selects exactly its own workbench",()=>{
 const catalog=JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
 const m19=catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M19");
 assert.ok(m19,"M19 is in the shell catalog");
 assert.equal(m19.screens.length,7);
 for(const s of m19.screens){
  const url=new URL(s.route,"https://example.invalid");
  assert.equal(url.pathname,"/workforce/revenue/billing",`${s.id} lands on the billing page`);
  assert.equal(tabFromLocation(url.search,url.hash),s.id.replace("M19-",""),`${s.id} selects its own tab`);
 }
});

test("the workbench follows the URL and browser history (source contract; not a browser run)",()=>{
 const src=read("apps/web/components/m19/BillingWorkbench.tsx");
 assert.match(src,/tabFromLocation\(window\.location\.search,window\.location\.hash\)/,"reads both the query and the hash");
 assert.match(src,/addEventListener\("hashchange"/,"follows hash changes");
 assert.match(src,/addEventListener\("popstate"/,"follows Back/Forward");
 assert.match(src,/removeEventListener\("hashchange"/);
 assert.match(src,/removeEventListener\("popstate"/);
 assert.match(src,/window\.history\.pushState\(/,"one history entry per choice");
 assert.doesNotMatch(src,/replaceState/,"replaceState would make Back skip workbenches");
 assert.match(src,/useSearchParams\(\)/,"reacts to ?screen= links");
 assert.match(src,/<Suspense fallback=\{null\}><Tabs/,"useSearchParams sits under a Suspense boundary so the page can stay static");
 assert.match(src,/aria-selected=\{tab===x\}/,"the selected tab is exposed to assistive technology");
 assert.match(src,/role="tabpanel" aria-labelledby=\{"m19-tab-"\+tab\}/,"the panel is labelled by the selected tab");
});

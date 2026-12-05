const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const ts=(()=>{try{return require("typescript");}
 catch{return require(execFileSync("npm",["root","-g"],{encoding:"utf8"}).trim()+"/typescript");}})();
const root=path.join(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const views="apps/web/app/workforce/clinical/SharedOps001Workspace.tsx";
const route="apps/web/app/workforce/clinical/[screenId]/page.tsx";
const css="apps/web/app/workforce/clinical/ops001-workspace.css";
const ids=["G-S01","G-S02","G-S04","G-S05","G-S07","G-S08","G-S09","M01-S02"];
test("OPS001 eight exact canonical IDs mount distinct source-backed screen flows",()=>{
 const src=read(views),routing=read(route);
 for(const id of ids){
  assert.ok(src.includes(id),id);
  assert.ok(routing.includes(id),id);
  assert.match(src,new RegExp("screenId===\""+id+"\""));
 }
 assert.match(routing,/SharedOps001Workspace/);
 assert.match(src,/data-acceptance="partial-not-certified"/);
 assert.match(src,/EmergencyAccess/);
 assert.match(src,/RegistrationGate/);
 assert.match(src,/PatientLookup/);
 assert.match(src,/RoleHub/);
 assert.match(src,/SessionLock/);
 assert.ok(!src.includes("localStorage"));
 assert.ok(!src.includes("sessionStorage"));
 assert.ok(src.includes('ctrl.current?.abort();setId('));
 assert.ok(src.includes('if(scope!=="verified")erase()'));
 assert.ok(src.includes('r.headers.get("cache-control")'));
 assert.ok(src.includes('r.headers.get("content-type")'));
});
test("OPS001 auth, lookup and logout Next routes are source wired to the same verified provider",()=>{
 const expected=[
  ["apps/web/app/api/auth/status/route.ts","ops001PublicStatusResponse"],
  ["apps/web/app/api/auth/oidc/start/route.ts",'dispatchVerifiedStaffAuthRoute("start"'],
  ["apps/web/app/api/auth/oidc/callback/route.ts",'dispatchVerifiedStaffAuthRoute("callback"'],
  ["apps/web/app/api/auth/logout/route.ts",'dispatchVerifiedStaffAuthRoute("logout"'],
  ["apps/web/app/api/clinical/patient-lookup/route.ts","patient-lookup"],
  ["apps/web/app/api/ops001/facility/route.ts","facility"]
 ];
 for(const [p,marker] of expected){
  const source=read(p);
  assert.ok(source.includes(marker),p);
  assert.ok(source.includes('runtime="nodejs"'),p);
  assert.ok(source.includes('dynamic="force-dynamic"'),p);
 }
});
test("OPS001 TypeScript compiler parses all new workspaces and route files",()=>{
 const files=[views,route,
 "apps/web/app/api/auth/status/route.ts",
 "apps/web/app/api/auth/oidc/start/route.ts",
 "apps/web/app/api/auth/oidc/callback/route.ts",
 "apps/web/app/api/auth/logout/route.ts",
 "apps/web/app/api/clinical/patient-lookup/route.ts",
 "apps/web/app/api/ops001/facility/route.ts"];
 for(const f of files){
  const src=read(f);
  const r=ts.transpileModule(src,{
   fileName:f,reportDiagnostics:true,
   compilerOptions:{jsx:ts.JsxEmit.ReactJSX,strict:true,
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  });
  const errors=(r.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
  assert.equal(errors.length,0,f+": "+errors.map(x=>ts.flattenDiagnosticMessageText(x.messageText," ")).join("; "));
 }
});
test("OPS001 design uses responsive flat colors, accessible focus and no glow",()=>{
 const s=read(css).toLowerCase();
 for(const value of ["#073656","#1664d4","#f7f5f0",":focus-visible","max-width:767px","max-width:375px",
  "prefers-reduced-motion","forced-colors"])assert.ok(s.includes(value),value);
 for(const forbidden of ["linear-gradient(", "radial-gradient(", "box-shadow:", "text-shadow:", "filter:drop-shadow(",
  "transform:scale("])assert.ok(!s.includes(forbidden),forbidden);
});
// Minimal hook runtime: runs the real G-S07 component without a DOM so refusals and retries can be driven exactly.
function mountSessionLock(sessions,answer){
 const compiled=ts.transpileModule(read(views),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const cells=new Map(),calls=[];let frame,effects=[];
 const slot=make=>{const key=frame.path+"#"+frame.index++;if(!cells.has(key))cells.set(key,make());return cells.get(key);};
 const react={useState:initial=>{const cell=slot(()=>({value:initial}));return [cell.value,next=>{cell.value=next;}];},
  useRef:current=>slot(()=>({current})),useCallback:fn=>fn,
  useEffect:fn=>{const cell=slot(()=>({ran:false}));if(!cell.ran){cell.ran=true;effects.push(fn);}}};
 const jsx=(type,props)=>({type,props}),module={exports:{}};
 const modules={react,"react/jsx-runtime":{jsx,jsxs:jsx,Fragment:"fragment"},"next/link":{__esModule:true,default:"a"},
  "lucide-react":new Proxy({},{get:()=>()=>null})};
 new Function("require","module","exports","fetch",compiled)(name=>modules[name]||
  (name.endsWith("workforce-routes.mjs")?require("../apps/web/lib/app-shell/workforce-routes.mjs"):name.endsWith("lang-sync")?{useShellLanguage:()=>["en",()=>{}]}:name.endsWith("clinical-bff")?{csrfHeader:()=>({})}:{}),
  module,module.exports,async url=>{calls.push(url);return answer(url,calls.length);});
 const walk=(node,path)=>{
  if(node===null||node===undefined||typeof node==="boolean")return [];
  if(Array.isArray(node))return node.flatMap((child,i)=>walk(child,path+"."+i));
  if(typeof node!=="object")return [{text:String(node)}];
  if(typeof node.type==="function"){const outer=frame;frame={path:path+"/"+node.type.name,index:0};
   const out=node.type(node.props);const inner=frame.path;frame=outer;return walk(out,inner);}
  const children=walk(node.props.children,path+"/"+node.type);
  return [{type:node.type,props:node.props,text:""},...children];
 };
 const render=()=>{const nodes=walk(jsx(module.exports.default,{screenId:"G-S07",sessions}),"");
  const pending=effects;effects=[];pending.forEach(fn=>fn());return nodes;};
 const settle=()=>new Promise(resolve=>setImmediate(()=>setImmediate(resolve)));
 return {calls,settle,text:()=>render().map(n=>n.text).join(" "),
  retry:()=>render().find(n=>n.type==="button"&&n.props.className==="ops001-primary")};
}
const staffLogout="/api/auth/logout",uncertain=/Server revocation could not be confirmed/;
test("G-S07 retries staff revocation that never reached a decision",async()=>{
 for(const first of [()=>{throw new TypeError("network");},()=>({status:403})]){
  const screen=mountSessionLock({staff:true,operations:false},(_url,n)=>n===1?first():{status:204});
  assert.match(screen.text(),/other open tabs are not secure until revocation is confirmed/);
  await screen.settle();
  assert.match(screen.text(),uncertain);
  const retry=screen.retry();assert.ok(retry,"staff revocation must be retryable");
  retry.props.onClick();await screen.settle();
  assert.deepEqual(screen.calls,[staffLogout,staffLogout]);
  assert.match(screen.text(),/staff identity service confirmed sign-out/);
  assert.equal(screen.retry(),undefined);
 }
});
test("G-S07 never turns a 503 whose cookie was expired into a confirmed revocation",async()=>{
 const screen=mountSessionLock({staff:true,operations:false},(_url,n)=>({status:n===1?503:204}));
 screen.text();await screen.settle();
 assert.match(screen.text(),uncertain);
 assert.equal(screen.retry(),undefined);
 assert.deepEqual(screen.calls,[staffLogout]);
});

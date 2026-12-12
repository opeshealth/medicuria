// Conservative source reachability. Results are review candidates, not deletion instructions.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const ts=require('typescript'),root=process.cwd();
const names=cp.execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{maxBuffer:15e6}).toString().split('\0').filter(Boolean);
const js=names.filter(f=>/^(apps|packages)\//.test(f)&&/\.(?:[cm]?[jt]sx?)$/.test(f)&& !/\.d\.[cm]?ts$|\/tests?\/|[.](?:test|spec)[.]|\/evidence\//.test(f));
const files=new Set(js),edges=new Map(),incoming=new Map(),roots=new Set(),nonLiteral=[];
const pkg=new Map();
for(const f of names.filter(f=>/^packages\/[^/]+\/package\.json$/.test(f))){const j=JSON.parse(fs.readFileSync(f));pkg.set(j.name,{dir:path.posix.dirname(f),main:j.main||j.exports?.['.']});}
function resolve(from,ref) {
 let s;
 if(ref.startsWith('.'))s=path.posix.normalize(path.posix.join(path.posix.dirname(from),ref));
 else {const p=[...pkg].find(([name])=>ref===name||ref.startsWith(name+'/'));if(!p)return;const [name,meta]=p;
 s=path.posix.normalize(path.posix.join(meta.dir,ref===name?(typeof meta.main==='string'?meta.main:'index'):ref.slice(name.length+1)));}
 const stem=s.replace(/\.[mc]?jsx?$/,'');
 return [s,...['.ts','.tsx','.mjs','.js','.cjs','.mts','.cts'].flatMap(ext=>[s+ext,s+'/index'+ext,stem+ext])].find(x=>files.has(x));
}
for(const file of js){
 const body=fs.readFileSync(file,'utf8'),source=ts.createSourceFile(file,body,ts.ScriptTarget.Latest,true);
 const deps=new Set();
 function visit(n) {
  let lit;
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))lit=n.moduleSpecifier;
  if(ts.isCallExpression(n)&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||n.expression.getText(source)==='require')){
   lit=n.arguments[0];if(lit&&!ts.isStringLiteralLike(lit))nonLiteral.push(file);
  }
  if(lit&&ts.isStringLiteralLike(lit)){const dest=resolve(file,lit.text);if(dest)deps.add(dest);}
  ts.forEachChild(n,visit);
 }
 visit(source);edges.set(file,deps);
 for(const dep of deps){if(!incoming.has(dep))incoming.set(dep,[]);incoming.get(dep).push(file);}
 if(/^apps\/web\/app\/(?:.*\/)?(?:page|layout|route|error|loading|template|default|not-found|global-error|forbidden|unauthorized|opengraph-image|sitemap|robots)\.[jt]sx?$/.test(file)
 ||/^apps\/web\/(?:proxy|instrumentation|next\.config)\.[jt]s$/.test(file)
 ||/^apps\/(?:patient-mobile|staff-mobile)\/(?:index\.js|app\.config\.[jt]s|metro\.config\.[jc]s)$/.test(file)
 ||/^apps\/deployment-manager\/(?:server\.mjs|build\.cjs|src\/main\.tsx)$/.test(file))roots.add(file);
}
for(const [name,meta] of pkg){const file=resolve('apps/web/next.config.ts',name);if(file)roots.add(file);}
const seen=new Set(),work=[...roots];while(work.length){const f=work.pop();if(seen.has(f))continue;seen.add(f);work.push(...(edges.get(f)||[]));}
const unresolved=js.filter(f=>!seen.has(f)).sort().map(file=>({file,directIncoming:(incoming.get(file)||[]).length}));
const jav=names.filter(f=>/^services\/.*\/src\/main\/java\/.*\.java$/.test(f)),uses=new Map(),candidates=[];
for(const f of jav){const src=fs.readFileSync(f,'utf8');for(const word of new Set(src.match(/\b[A-Z][A-Za-z0-9_]+\b/g)||[]))uses.set(word,(uses.get(word)||0)+1);}
for(const f of jav){const name=path.posix.basename(f,'.java'),src=fs.readFileSync(f,'utf8');
 if(uses.get(name)===1&&!/@(?:Component|Bean|Service|Configuration|RestController|Repository|ControllerAdvice|SpringBootApplication|Entity|Scheduled)|static\s+void\s+main\s*\(/.test(src))candidates.push(f);}
const report={method:'TypeScript AST literal imports/exports/require, framework entrypoints and package mains. Java token-name search excludes common registration annotations. Reflection, build-time access and external consumers need owner review.',jsFiles:js.length,frameworkAndPackageRoots:roots.size,staticReachable:seen.size,unresolved,dynamicImporterFiles:[...new Set(nonLiteral)],javaMainSources:jav.length,javaNoOtherSourceNameCandidates:candidates};
fs.writeFileSync(path.join(__dirname,'../evidence/reachability.json'),JSON.stringify(report,null,2)+'\n');
console.log(js.length,seen.size,unresolved.length,jav.length,candidates.length);

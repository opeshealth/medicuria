// Speed: a page brings its own account's code and stylesheet, not those of all 22 accounts (each sheet is about 188 KB). A plain import in a file every
// account shares is enough to bring them all back, so this follows the imports of the pages and fails when that happens.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync,statSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),web=path.join(root,"apps/web");
const ts=createRequire(path.join(web,"package.json"))("typescript");
const read=file=>readFileSync(path.join(web,file),"utf8");
const find=(from,name)=>["",".tsx",".ts",".mjs",".js","/index.ts","/index.tsx"].map(end=>path.resolve(path.dirname(from),name)+end).find(f=>existsSync(f)&&statSync(f).isFile());
const known=new Map();
/** What a file imports. `lazy` holds its import() calls: Next.js splits those in client files only, so in a server file they count as plain imports. */
function imports(file){
 if(known.has(file))return known.get(file);
 const found={client:false,plain:[],lazy:[]};known.set(file,found);
 if(!/\.(tsx?|mjs|js)$/.test(file))return found;
 const source=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true,file.endsWith("x")?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 const first=source.statements[0];
 found.client=!!first&&ts.isExpressionStatement(first)&&ts.isStringLiteral(first.expression)&&first.expression.text==="use client";
 const add=(list,name)=>{const target=name.startsWith(".")&&find(file,name);if(target)list.push(target);};
 for(const node of source.statements){
  if(!(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))||!node.moduleSpecifier||node.isTypeOnly||node.importClause?.isTypeOnly)continue;
  const names=node.importClause?.namedBindings;
  if(node.importClause&&!node.importClause.name&&names&&ts.isNamedImports(names)&&names.elements.length&&names.elements.every(e=>e.isTypeOnly))continue;
  add(found.plain,node.moduleSpecifier.text);
 }
 (function walk(node){if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword&&node.arguments[0]&&ts.isStringLiteral(node.arguments[0]))add(found.lazy,node.arguments[0].text);ts.forEachChild(node,walk);})(source);
 return found;
}
/** The drawing numbers whose stylesheet a page always brings. */
function sheets(page){
 const seen=new Set(),out=new Set(),todo=[[path.join(web,page),false]];
 while(todo.length){
  const [file,inClient]=todo.pop(),one=imports(file),client=inClient||one.client,key=file+client;
  if(seen.has(key))continue;seen.add(key);
  const sheet=/styles[\\/]drawn[\\/](\d+)-/.exec(file);if(sheet)out.add(Number(sheet[1]));
  for(const next of client?one.plain:[...one.plain,...one.lazy])todo.push([next,client]);
 }
 return [...out].sort((a,b)=>a-b);
}
const pages=dir=>readdirSync(path.join(web,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?pages(dir+"/"+e.name):e.name==="page.tsx"?[dir+"/page.tsx"]:[]);

test("the pages every account shares bring no account's stylesheet by themselves",()=>{
 for(const page of ["app/workforce/page.tsx","app/platform/page.tsx"])assert.deepEqual(sheets(page),[],page);
 // 2-doctor holds the lock screen, which the shell brings to every page anyway.
 assert.deepEqual(sheets("app/workforce/clinical/[screenId]/page.tsx").filter(n=>n!==2),[]);
});

test("no staff page brings more than three accounts' stylesheets",()=>{
 const all=pages("app/workforce");assert.ok(all.length>100);
 for(const page of all){const n=sheets(page);assert.ok(n.length<=3,page+" brings "+n.join(", "));}
});

test("every record page that has a drawing hands its wrapper to the shared frame",()=>{
 const kit=read("components/record-detail/drawn-kit.tsx");
 const drawn=Object.fromEntries([...kit.split("DRAWING_OF")[1].split("};")[0].matchAll(/(\w+):\{drawing:(\d+)/g)].map(m=>[m[1],m[2]]));
 assert.ok(Object.keys(drawn).length>=7);
 const calls=readdirSync(path.join(web,"components/record-detail")).filter(f=>f.endsWith("Detail.tsx")).flatMap(f=>[...read("components/record-detail/"+f).matchAll(/<RecordPage kind=(?:"(\w+)"|\{kind\})([^>]*)/g)].map(m=>({kind:m[1]??"stockItem",rest:m[2]})));
 for(const [kind,number] of Object.entries(drawn)){
  const call=calls.find(c=>c.kind===kind);assert.ok(call,kind+" has a page");
  assert.ok(call.rest.includes(" wrap={Dw"+number+"}"),kind+" is drawn in "+number);
 }
});

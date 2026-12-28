/**
 * Finds the proxy addresses the web app calls, however the address is put together.
 *
 * Screens rarely write "/api/operations/proxy/M14/theatre-requests" in full. They call a small function with the last part of the address
 * (call("theatre-requests")), and that function adds the front. This reader follows those functions: it reads every file with the
 * TypeScript parser, finds each text that starts with "/api/<proxy>/proxy/", and when part of that text is a parameter of the function
 * around it, goes to every caller (also in other files, and components used as <List path="..."/>) and puts the caller's text in.
 *
 * HOLE marks a part only known while the screen runs (an id, a search text). A record is {proxy,route,query,methods,file,line}; methods is
 * empty when the call does not say which method it uses. An address whose first part is a hole cannot be judged and is counted in `dynamic`.
 */
import ts from "typescript";
import {existsSync,readFileSync,readdirSync,statSync} from "node:fs";
import {dirname,join,relative,resolve} from "node:path";

export const HOLE="\u0002";
const MARK="\u0003"; // MARK<function id>|<parameter path>MARK stands for a parameter of a function until its callers are read
const PARAM=/\u0003(\d+)\|([^\u0003]*)\u0003/g;
const MAX_VARIANTS=48;

function sourceFiles(dir,out=[]){
 for(const name of readdirSync(dir)){
  if(name==="node_modules"||name.startsWith("."))continue;
  const p=join(dir,name);
  if(statSync(p).isDirectory())sourceFiles(p,out);
  else if(/\.(?:tsx|ts|mjs)$/.test(name)&&!/\.test\.|\.spec\.|\.d\.m?ts$/.test(name)&&!p.includes(join("app","api"))&&!p.includes("synthetic-preview"))out.push(p);
 }
 return out;
}
const isFn=n=>ts.isFunctionDeclaration(n)||ts.isArrowFunction(n)||ts.isFunctionExpression(n)||ts.isMethodDeclaration(n);
const isScope=n=>ts.isSourceFile(n)||ts.isBlock(n)||isFn(n)||ts.isForOfStatement(n)||ts.isForStatement(n)||ts.isCaseBlock(n)||ts.isConstructorDeclaration(n);
const strip=n=>{while(n&&(ts.isParenthesizedExpression(n)||ts.isAsExpression(n)||ts.isNonNullExpression(n)||ts.isSatisfiesExpression(n)||ts.isAwaitExpression(n)))n=n.expression;return n;};

/** @param {string} web folder of the web app @param {Record<string,string>} extra other files by path (tests give invented screens here) */
export function readProxyCalls(web,extra){
 const sources=new Map();
 const list=extra?Object.keys(extra).map(f=>resolve(web,f)):["components","lib","app"].flatMap(d=>sourceFiles(join(web,d)));
 for(const file of list){
  const text=extra?extra[relative(web,file).replace(/\\/g,"/")]:readFileSync(file,"utf8");
  sources.set(resolve(file),ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,file.endsWith("x")?ts.ScriptKind.TSX:file.endsWith(".mjs")?ts.ScriptKind.JS:ts.ScriptKind.TS));
 }
 /* ---- names: which declaration a name means at one place ---- */
 const scopes=new Map(),fnIds=new Map(),fns=[];
 const fnId=f=>{if(!fnIds.has(f)){fnIds.set(f,fns.length);fns.push(f);}return fnIds.get(f);};
 const declare=(scope,name,value)=>{if(!scopes.has(scope))scopes.set(scope,new Map());const m=scopes.get(scope);if(!m.has(name))m.set(name,value);};
 const scopeOf=n=>{let p=n.parent;while(p&&!isScope(p))p=p.parent;return p;};
 function bindPattern(scope,pattern,make,path){
  for(const e of pattern.elements){
   if(!ts.isBindingElement(e))continue;
   const key=ts.isObjectBindingPattern(pattern)?(e.propertyName??e.name).getText():null;
   if(ts.isIdentifier(e.name))declare(scope,e.name.text,make(key===null||e.dotDotDotToken?null:[...path,key]));
   else bindPattern(scope,e.name,make,key===null?["?"]:[...path,key]);
  }
 }
 const nodes=[]; // every place that may hold an address, and every call
 for(const sf of sources.values()){
  const visit=n=>{
   if(ts.isImportDeclaration(n)&&n.importClause){
    const from=n.moduleSpecifier.text,b=n.importClause.namedBindings;
    if(n.importClause.name)declare(sf,n.importClause.name.text,{kind:"import",from,name:"default",sf});
    if(b&&ts.isNamedImports(b))for(const e of b.elements)declare(sf,e.name.text,{kind:"import",from,name:(e.propertyName??e.name).text,sf});
   }else if(isFn(n)){
    if(ts.isFunctionDeclaration(n)&&n.name)declare(scopeOf(n),n.name.text,{kind:"value",node:n});
    n.parameters.forEach((p,i)=>{
     if(ts.isIdentifier(p.name))declare(n,p.name.text,{kind:"param",fn:n,path:[String(i)]});
     else bindPattern(n,p.name,path=>path?{kind:"param",fn:n,path}:{kind:"unknown"},[String(i)]);
    });
   }else if(ts.isVariableDeclaration(n)){
    if(ts.isIdentifier(n.name))declare(scopeOf(n),n.name.text,n.initializer?{kind:"value",node:n.initializer,constant:!!(n.parent.flags&ts.NodeFlags.Const)}:{kind:"unknown"});
    else bindPattern(scopeOf(n),n.name,path=>path&&n.initializer?{kind:"member",node:n.initializer,path}:{kind:"unknown"},[]);
   }
   if(ts.isCallExpression(n)||ts.isJsxSelfClosingElement(n)||ts.isJsxOpeningElement(n))nodes.push(n);
   ts.forEachChild(n,visit);
  };
  visit(sf);
 }
 function moduleFile(from,sf){
  if(!from.startsWith("."))return null;
  const base=resolve(dirname(sf.fileName),from);
  for(const c of [base,base+".ts",base+".tsx",base+".mjs",join(base,"index.ts"),join(base,"index.tsx"),base.replace(/\.js$/,".ts")])if(sources.has(resolve(c)))return sources.get(resolve(c));
  return null;
 }
 function exported(sf,name,depth=0){
  if(!sf||depth>6)return null;
  if(name==="default"){
   for(const s of sf.statements){
    if(ts.isExportAssignment(s))return {kind:"value",node:s.expression};
    if(ts.isFunctionDeclaration(s)&&s.modifiers?.some(m=>m.kind===ts.SyntaxKind.DefaultKeyword))return {kind:"value",node:s};
   }
   return null;
  }
  const own=scopes.get(sf)?.get(name);
  if(own)return own.kind==="import"?exported(moduleFile(own.from,sf),own.name,depth+1):own;
  for(const s of sf.statements)if(ts.isExportDeclaration(s)&&s.moduleSpecifier){
   const target=moduleFile(s.moduleSpecifier.text,sf);
   if(!s.exportClause){const f=exported(target,name,depth+1);if(f)return f;}
   else if(ts.isNamedExports(s.exportClause))for(const e of s.exportClause.elements)if(e.name.text===name)return exported(target,(e.propertyName??e.name).text,depth+1);
  }
  return null;
 }
 function lookup(id){
  for(let p=id.parent;p;p=p.parent){const d=scopes.get(p)?.get(id.text);if(d)return d.kind==="import"?exported(moduleFile(d.from,d.sf),d.name):d;}
  return null;
 }
 /** The function an expression stands for: a name, a member of an object, or one wrapped in useCallback/useMemo/memo. */
 function fnOf(node,depth=0){
  node=strip(node);
  if(!node||depth>8)return null;
  if(isFn(node))return node;
  if(ts.isIdentifier(node)){const d=lookup(node);if(d?.kind==="value")return fnOf(d.node,depth+1);if(d?.kind==="member"){const o=member(d.node,d.path,depth+1);return o?fnOf(o,depth+1):null;}return null;}
  if(ts.isPropertyAccessExpression(node)){const o=member(node.expression,[node.name.text],depth+1);return o?fnOf(o,depth+1):null;}
  if(ts.isCallExpression(node)&&/^(?:React\.)?(?:useCallback|memo|forwardRef|cache)$/.test(node.expression.getText())&&node.arguments[0])return fnOf(node.arguments[0],depth+1);
  return null;
 }
 /** Value of a.b.c when a is an object written out in the code. */
 function member(node,path,depth=0){
  node=strip(node);
  if(!node||depth>8)return null;
  if(!path.length)return node;
  if(ts.isIdentifier(node)){const d=lookup(node);return d?.kind==="value"?member(d.node,path,depth+1):null;}
  if(ts.isCallExpression(node)&&/^(?:useMemo|Object\.freeze)$/.test(node.expression.getText())&&node.arguments[0]){
   const a=strip(node.arguments[0]);return member(isFn(a)&&!ts.isBlock(a.body)?a.body:a,path,depth+1);
  }
  if(ts.isObjectLiteralExpression(node))for(const p of node.properties){
   if(p.name?.getText().replace(/^["']|["']$/g,"")!==path[0])continue;
   if(ts.isPropertyAssignment(p))return member(p.initializer,path.slice(1),depth+1);
   if(ts.isShorthandPropertyAssignment(p))return member(p.name,path.slice(1),depth+1);
   if(ts.isMethodDeclaration(p))return p;
  }
  return null;
 }
 /** The keys of a URLSearchParams: those written in its object and those added with .set("key",...) in the same function. */
 function queryText(created,name){
  const keys=[],first=created.arguments?.[0]&&strip(created.arguments[0]);
  if(first&&ts.isStringLiteralLike(first))return first.text;
  if(first&&ts.isObjectLiteralExpression(first))for(const p of first.properties)if(p.name)keys.push(p.name.getText().replace(/^["']|["']$/g,""));
  if(name){
   let f=created.parent;while(f&&!isFn(f)&&!ts.isSourceFile(f))f=f.parent;
   const walk=n=>{
    if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&/^(?:set|append)$/.test(n.expression.name.text)&&n.expression.expression.getText()===name&&n.arguments[0]&&ts.isStringLiteralLike(n.arguments[0]))keys.push(n.arguments[0].text);
    ts.forEachChild(n,walk);
   };
   walk(f);
  }
  return [...new Set(keys)].map(k=>k+"="+HOLE).join("&");
 }
 const cap=a=>[...new Set(a)].slice(0,MAX_VARIANTS);
 const cross=(a,b)=>cap(a.flatMap(x=>b.map(y=>x+y)));
 /** Every text an expression can be, with HOLE for the parts only known at run time. */
 const known=new Map();
 function texts(node,depth=0){
  node=strip(node);
  if(!node||known.has(node))return node?known.get(node):[HOLE];
  const value=readText(node,depth);
  if(depth<8)known.set(node,value); // deeper down the answer may be cut short, so it is not kept
  return value;
 }
 function readText(node,depth){
  if(!node||depth>14)return [HOLE];
  if(ts.isStringLiteralLike(node))return [node.text];
  if(ts.isNumericLiteral(node))return [node.text];
  if(ts.isTemplateExpression(node)){let out=[node.head.text];for(const s of node.templateSpans)out=cross(cross(out,texts(s.expression,depth+1)),[s.literal.text]);return out;}
  if(ts.isBinaryExpression(node)){
   const k=node.operatorToken.kind;
   if(k===ts.SyntaxKind.PlusToken)return cross(texts(node.left,depth+1),texts(node.right,depth+1));
   if(k===ts.SyntaxKind.BarBarToken||k===ts.SyntaxKind.QuestionQuestionToken)return cap([...texts(node.left,depth+1),...texts(node.right,depth+1)]);
   if(k===ts.SyntaxKind.AmpersandAmpersandToken)return texts(node.right,depth+1);
   return [HOLE];
  }
  if(ts.isConditionalExpression(node))return cap([...texts(node.whenTrue,depth+1),...texts(node.whenFalse,depth+1)]);
  if(ts.isNewExpression(node)&&node.expression.getText()==="URLSearchParams")return [queryText(node,null)];
  if(ts.isIdentifier(node)){
   const d=lookup(node);
   if(d?.kind==="value"&&ts.isNewExpression(strip(d.node))&&strip(d.node).expression.getText()==="URLSearchParams")return [queryText(strip(d.node),node.text)];
   if(d?.kind==="param")return [MARK+fnId(d.fn)+"|"+d.path.join(".")+MARK];
   if(d?.kind==="value"&&!isFn(strip(d.node)))return d.constant===false?[HOLE]:texts(d.node,depth+1);
   if(d?.kind==="member"){const m=member(d.node,d.path);return m?texts(m,depth+1):[HOLE];}
   return [HOLE];
  }
  if(ts.isPropertyAccessExpression(node)){
   const path=[];let o=node;while(ts.isPropertyAccessExpression(o)){path.unshift(o.name.text);o=strip(o.expression);}
   if(ts.isIdentifier(o)){const d=lookup(o);if(d?.kind==="param")return [MARK+fnId(d.fn)+"|"+[...d.path,...path].join(".")+MARK];}
   const m=member(o,path);return m?texts(m,depth+1):[HOLE];
  }
  if(ts.isElementAccessExpression(node)){ // ROUTES[kind]: any of the written values
   const o=strip(node.expression);let v=o;
   if(ts.isIdentifier(o)){const d=lookup(o);v=d?.kind==="value"?strip(d.node):null;}
   if(v&&ts.isObjectLiteralExpression(v)){const vals=v.properties.filter(ts.isPropertyAssignment).map(p=>strip(p.initializer));if(vals.length&&vals.every(x=>ts.isStringLiteralLike(x)||ts.isBinaryExpression(x)))return cap(vals.flatMap(x=>texts(x,depth+1)));}
   return [HOLE];
  }
  if(ts.isCallExpression(node)){
   if(ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==="toString"&&!node.arguments.length)return texts(node.expression.expression,depth+1);
   if(/^(?:encodeURIComponent|String)$/.test(node.expression.getText())&&node.arguments[0]){const v=strip(node.arguments[0]);return ts.isStringLiteralLike(v)?[v.text]:[HOLE];}
   if(node.expression.getText()==="useMemo"&&node.arguments[0]){const f=strip(node.arguments[0]);return isFn(f)&&!ts.isBlock(f.body)?texts(f.body,depth+1):[HOLE];}
   const f=fnOf(node.expression);
   if(f?.body){
    const returns=[];
    if(!ts.isBlock(f.body))returns.push(f.body);
    else{const walk=n=>{if(isFn(n)&&n!==f)return;if(ts.isReturnStatement(n)&&n.expression)returns.push(n.expression);ts.forEachChild(n,walk);};walk(f.body);}
    if(returns.length&&returns.length<=8){const out=cap(returns.flatMap(r=>texts(r,depth+1)));return cap(out.flatMap(t=>fill(t,fnId(f),node,depth+1)));}
   }
  }
  return [HOLE];
 }
 /** The parameter a name stands for ("0", "0.path") with its function, or null. */
 function paramOf(node){
  node=strip(node);const path=[];
  while(node&&ts.isPropertyAccessExpression(node)){path.unshift(node.name.text);node=strip(node.expression);}
  if(!node||!ts.isIdentifier(node))return null;
  const d=lookup(node);return d?.kind==="param"?{fn:d.fn,path:[...d.path,...path].join(".")}:null;
 }
 /** body?"POST":"GET" (also body===undefined, !body): which of the two depends on whether the caller gave that parameter. */
 function chosenByParameter(node){
  node=strip(node);
  if(!node||!ts.isConditionalExpression(node))return null;
  let c=strip(node.condition),yes=texts(node.whenTrue),no=texts(node.whenFalse);
  if(yes.length!==1||no.length!==1)return null;
  if(ts.isPrefixUnaryExpression(c)&&c.operator===ts.SyntaxKind.ExclamationToken){c=strip(c.operand);[yes,no]=[no,yes];}
  else if(ts.isBinaryExpression(c)&&/^(?:undefined|null)$/.test(c.right.getText())){if(c.operatorToken.getText().startsWith("="))[yes,no]=[no,yes];c=strip(c.left);}
  const p=paramOf(c);
  return p&&!/[\u0002\u0003]/.test(yes[0]+no[0])?MARK+fnId(p.fn)+"|?"+p.path+"|"+yes[0]+"|"+no[0]+MARK:null;
 }
 /** Text given by one caller for one parameter path ("0", "0.path"). */
 function argument(call,path,depth){
  if(path.startsWith("?")){
   const [at,yes,no]=path.slice(1).split("|"),[index,...rest]=at.split(".");
   if(!ts.isCallExpression(call))return [yes,no];
   const a=call.arguments[Number(index)],given=v=>v&&v.kind!==ts.SyntaxKind.NullKeyword&&v.getText()!=="undefined";
   if(!given(a))return [no];
   const outer=paramOf(a);
   if(outer)return [MARK+fnId(outer.fn)+"|?"+[outer.path,...rest].join(".")+"|"+yes+"|"+no+MARK];
   if(!rest.length)return [yes];
   const o=strip(a);
   return ts.isObjectLiteralExpression(o)&&!o.properties.some(ts.isSpreadAssignment)?[given(member(o,rest))?yes:no]:[yes,no];
  }
  const [index,...rest]=path.split(".");
  if(!ts.isCallExpression(call)){ // a component: the attributes are the first parameter
   if(index!=="0"||!rest.length)return [HOLE];
   for(const a of call.attributes.properties)if(ts.isJsxAttribute(a)&&a.name.getText()===rest[0]){
    const v=a.initializer;if(!v)return [HOLE];
    if(ts.isStringLiteral(v))return [v.text];
    const inner=rest.length>1?member(v.expression,rest.slice(1)):v.expression;return inner?texts(inner,depth):[HOLE];
   }
   return [""];
  }
  const a=call.arguments[Number(index)];
  if(!a)return [""];
  if(!rest.length)return texts(a,depth);
  const s=strip(a);
  if(ts.isIdentifier(s)){const d=lookup(s);if(d?.kind==="param")return [MARK+fnId(d.fn)+"|"+[...d.path,...rest].join(".")+MARK];}
  const m=member(a,rest);return m?texts(m,depth):[HOLE];
 }
 function fill(text,id,call,depth=0){
  const wanted=[...text.matchAll(PARAM)].filter(m=>Number(m[1])===id);
  let out=[text];
  for(const m of new Map(wanted.map(w=>[w[0],w])).values()){
   const values=argument(call,m[2],depth);
   out=cap(out.flatMap(t=>values.map(v=>t.split(m[0]).join(v))));
  }
  return out;
 }
 /** The method given to a call; also through a constant: const method=body===undefined?"GET":"POST"; fetch(url,{method}). */
 function methodOf(node){
  if(!node)return [];
  let n=strip(node);
  if(ts.isIdentifier(n)){const d=lookup(n);if(d?.kind==="value")n=strip(d.node);}
  const chosen=chosenByParameter(n);
  return chosen?[chosen]:texts(node);
 }
 /** Methods named in a call's own arguments ({method:"POST"}); empty when none is named. */
 function methodsIn(call){
  if(!ts.isCallExpression(call))return [];
  const out=[];
  for(const a of call.arguments){
   let o=strip(a);
   if(ts.isIdentifier(o)){const d=lookup(o);if(d?.kind==="value")o=strip(d.node);}
   if(/^["'](?:POST|PUT|GET|DELETE|PATCH)["']$/.test(o.getText()))out.push(o.text);
   if(ts.isObjectLiteralExpression(o))for(const p of o.properties)if(p.name?.getText()==="method")out.push(...methodOf(ts.isPropertyAssignment(p)?p.initializer:ts.isShorthandPropertyAssignment(p)?p.name:null));
  }
  // A plain fetch(address) or fetch(address,{...}) that names no method is a read.
  if(!out.length&&call.expression.getText()==="fetch"&&(call.arguments.length<2||(ts.isObjectLiteralExpression(strip(call.arguments[1]))&&!strip(call.arguments[1]).properties.some(ts.isSpreadAssignment))))return ["GET"];
  return cap(out);
 }
 /** The methods after one caller is read. method??"GET": the caller's own method replaces the default, and none given leaves the default. */
 function methodsFor(methods,id,call){
  if(!methods.length)return methodsIn(call);
  const own=methods.filter(m=>[...m.matchAll(PARAM)].some(x=>Number(x[1])===id)),rest=methods.filter(m=>!own.includes(m));
  if(!own.length)return methods;
  const said=cap(own.flatMap(m=>fill(m,id,call)));
  const given=said.filter(m=>m!==""&&m!==HOLE);
  return said.length===given.length&&given.length?given:cap([...given,...rest]);
 }
 /* ---- callers of each function ---- */
 const callers=new Map();
 for(const n of nodes){
  const f=fnOf(ts.isCallExpression(n)?n.expression:n.tagName);
  if(f){const id=fnId(f);if(!callers.has(id))callers.set(id,[]);callers.get(id).push(n);}
 }
 /* ---- addresses ---- */
 const START=/^\/api\/([a-z0-9-]+)\/proxy(?:\/|$)/;
 const work=[],seen=new Set(),records=[],dynamic=new Map();
 const add=(text,methods,node)=>{
  if(!START.test(text))return;
  const key=text+"\u0001"+methods.join()+"\u0001"+node.getSourceFile().fileName+":"+node.pos;
  if(!seen.has(key)){seen.add(key);work.push({text,methods,node});}
 };
 for(const n of nodes){
  if(!ts.isCallExpression(n))continue;
  for(const a of n.arguments){const s=strip(a);if(isFn(s)||ts.isObjectLiteralExpression(s)||ts.isArrayLiteralExpression(s))continue;for(const t of texts(a))add(t,methodsIn(n),n);}
 }
 let steps=0;
 while(work.length){
  if(++steps>400000)throw new Error("the address reader does not end");
  const {text,methods,node}=work.pop();
  const first=[...text.matchAll(PARAM)][0]??[...methods.join().matchAll(PARAM)][0];
  if(first){
   const id=Number(first[1]),calls=callers.get(id)??[];
   for(const c of calls){
    const named=methodsFor(methods,id,c);
    for(const t of fill(text,id,c))add(t,named,c);
   }
   // Nobody in the code calls it with a readable value (a page address, a callback): the part is only known at run time.
   if(!calls.length){const open=x=>x.replaceAll(first[0],HOLE);add(open(text),methods.map(open),node);}
   continue;
  }
  const proxy=text.match(START)[1],rest=text.slice(("/api/"+proxy+"/proxy/").length);
  const [route,...q]=rest.split("?");
  const file=relative(web,node.getSourceFile().fileName).replace(/\\/g,"/");
  if(/\/\/|\/$|&/.test(route))continue; // a?"&":"?" with the other choice, or the text an unset value would give; the screen does not call before it has the value
  if(!route||route.startsWith(HOLE)){dynamic.set(file+" "+text.replaceAll(HOLE,"{}"),true);continue;}
  const named=methods.filter(m=>/^(?:GET|POST|PUT|PATCH|DELETE)$/.test(m));
  records.push({proxy,route,query:q.join("?"),methods:named.length===methods.length?named:[],file,line:node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line+1});
 }
 /* ---- addresses kept in a table ({post:"M22/stores/office/forms"}) and handed over at run time: every written text with a slash ---- */
 const written=new Map(),PATH=/^[A-Za-z][A-Za-z0-9-]*\/[^\s<>]*$/;
 for(const sf of sources.values()){
  const file=relative(web,sf.fileName).replace(/\\/g,"/");
  const visit=n=>{
   if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)||ts.isTypeNode(n))return;
   const whole=ts.isStringLiteralLike(n)||ts.isTemplateExpression(n)||(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.PlusToken);
   if(whole){for(const t of texts(n)){const open=t.replace(PARAM,HOLE).replace(/\{[a-zA-Z]+\}/g,HOLE); // "advances/{id}/decision": the screen puts the id in later
     if(PATH.test(open))written.set(file+" "+open,{file,text:open,line:sf.getLineAndCharacterOfPosition(n.getStart()).line+1});}
    if(!ts.isTemplateExpression(n))return;}
   ts.forEachChild(n,visit);
  };
  visit(sf);
 }
 return {records,dynamic:[...dynamic.keys()].sort(),written:[...written.values()]};
}

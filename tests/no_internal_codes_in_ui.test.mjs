// No screen may show an internal module, screen or phase code (M31, M03-S03, G-S05, P01). Names come from
// apps/web/lib/app-shell/workforce-routes.mjs (moduleLabel, screenLabel, specificationLabel, formReference).
// This is a source scan, not a parser: it reads string literals, JSX text lines and displayed JSON values.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {join,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {specificationLabel,formReference} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const root=fileURLToPath(new URL("../apps/web",import.meta.url));
const BS=String.fromCharCode(92),NL=String.fromCharCode(10);
const CODE=/(?<![A-Za-z0-9_\-\/.:#])(M(?:0[1-9]|[1-3]\d|40)(?:-S\d{2})?|G-S\d{2}|PT-S\d{2}|P0\d|OPS-?\d{3})(?![A-Za-z0-9_\/]|-[a-z0-9]|\.[a-z])/;
const SVG_PATH=/^[Mm][\d\s.,-]+[A-Za-z][\dA-Za-z\s.,-]*$/;

function walk(dir,pattern,out=[]){
 for(const name of readdirSync(dir)){
  if(name==="node_modules"||name===".next")continue;
  const path=join(dir,name);
  if(statSync(path).isDirectory())walk(path,pattern,out);else if(pattern.test(name))out.push(path);
 }
 return out;
}
/** String literals and remaining code lines of a source file, with comments removed. */
function pieces(source){
 const out=[];let i=0,line=1,text="";const end=source.length;
 const flush=()=>{if(text.trim())out.push({line,text,string:false});text="";};
 while(i<end){
  const c=source[i],d=source[i+1];
  if(c===NL){flush();line++;i++;continue;}
  if(c==="/"&&d==="/"&&source[i-1]!==":"){while(i<end&&source[i]!==NL)i++;continue;}
  if(c==="/"&&d==="*"){while(i<end&&!(source[i]==="*"&&source[i+1]==="/")){if(source[i]===NL)line++;i++;}i+=2;continue;}
  // "=>" too: the body of an arrow function can be a regular expression (a route list), which nobody reads on a screen.
  if(c==="/"&&d!==">"&&/([=(,:!&|?]|=>|return)\s*$/.test(source.slice(Math.max(0,i-8),i))){
   let j=i+1,set=false;
   while(j<end&&source[j]!==NL){if(source[j]===BS)j++;else if(source[j]==="[")set=true;else if(source[j]==="]")set=false;else if(source[j]==="/"&&!set)break;j++;}
   if(source[j]==="/"){i=j+1;continue;}
  }
  if(c==='"'||c==="`"||(c==="'"&&!/[A-Za-zÀ-ÿ]/.test(source[i-1]??""))){
   let j=i+1,value="";
   while(j<end&&source[j]!==c){if(source[j]===BS){value+=source[j+1];j+=2;continue;}if(source[j]===NL&&c!=="`")break;value+=source[j];j++;}
   if(source[j]===c){out.push({line,text:value,string:true});line+=value.split(NL).length-1;i=j+1;continue;}
  }
  text+=c;i++;
 }
 flush();return out;
}
/** A code inside a sentence, or inside the text between two JSX tags. A bare identifier, route or permission is data. */
function shown({text,string}){
 if(!CODE.test(text))return false;
 if(string){
  const value=text.replace(/\$\{[^}]*\}/g,"x").trim();
  return /\s/.test(value)&&!SVG_PATH.test(value)&&!/^(SELECT|INSERT|UPDATE|DELETE|WITH|SET)\b/.test(value);
 }
 return />[^<>{}=;()]*$/.test(text.slice(0,text.search(CODE)));
}

test("no module or screen code is written into rendered interface text",()=>{
 const found=[];
 for(const file of walk(root,/\.(tsx?|mjs)$/)){
  if(/\.(test|d)\./.test(file))continue;
  for(const piece of pieces(readFileSync(file,"utf8")))if(shown(piece))found.push(relative(root,file)+":"+piece.line+": "+piece.text.trim().slice(0,120));
 }
 assert.deepEqual(found,[]);
});

test("displayed JSON values carry no code once rendered",()=>{
 // Keys that are source metadata and never rendered.
 const internal=new Set(["authority","ownerService","sources","notes","fieldNotes","reason","excluded"]);
 const found=[];
 for(const file of walk(root,/\.json$/)){
  if(/tsconfig|package|data-bindings/.test(file))continue;
  // These two files are rendered through specificationLabel (programmeDisplayText), so test what the reader sees.
  const expanded=/facility-settings/.test(file);
  const visit=(value,key)=>{
   if(typeof value==="string"){
    const text=expanded?specificationLabel(value):value;
    if(/\s/.test(text)&&!SVG_PATH.test(text)&&CODE.test(text)&&!internal.has(key))found.push(relative(root,file)+" "+key+": "+text.slice(0,120));
   }else if(value&&typeof value==="object")for(const [k,child] of Object.entries(value))visit(child,Array.isArray(value)?key:k);
  };
  visit(JSON.parse(readFileSync(file,"utf8")),"");
 }
 assert.deepEqual(found,[]);
});

test("components do not print a navigation or screen identifier as text",()=>{
 const direct=/<(p|span|strong|small|td|dd|dt|li|h[1-6])\b[^<>]*>\s*\{(n|nav|m|mod|module|s|screen|item)\.(id|module|screenId)\}\s*<\/\1>/;
 const found=[];
 for(const file of walk(root,/\.tsx$/)){
  if(!/Hub\.tsx$|ui[\/]catalog|UnintegratedScreen|ModuleHome|AppShell|Dashboard/.test(file))continue;
  readFileSync(file,"utf8").split(NL).forEach((text,i)=>{if(direct.test(text))found.push(relative(root,file)+":"+(i+1));});
 }
 assert.deepEqual(found,[]);
});

test("a form reference that embeds an internal code is not shown",()=>{
 for(const id of ["P01","P18","DOC-M01-02"])assert.equal(formReference(id),"");
 assert.equal(formReference("HT-REH-003"),"HT-REH-003");
});

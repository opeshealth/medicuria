/** Source inventory only. Endpoint hints do not prove a durable save or authorization. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const paths=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','apps','packages'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(p=>/\.(tsx|jsx)$/.test(p));
const rows=[];
for(const file of [...new Set(paths)].sort()){
 const source=readFileSync(file,'utf8');
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const controls=[],forms=[],storage=[];
 function walk(node){
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const name=node.tagName.getText(ast);
   const line=ast.getLineAndCharacterOfPosition(node.getStart(ast)).line+1;
   const attrs=node.attributes.properties.filter(ts.isJsxAttribute).map(p=>p.name.getText(ast));
   if(name==='form')forms.push({line,submitHandler:attrs.includes('onSubmit'),serverAction:attrs.includes('action')});
   if(['input','textarea','select','TextInput'].includes(name)){
    const type=node.attributes.properties.find(p=>ts.isJsxAttribute(p)&&p.name.getText(ast)==='type');
    const value=type?.initializer&&ts.isStringLiteral(type.initializer)?type.initializer.text:null;
    if(!['hidden','submit','button'].includes(value))controls.push({line,tag:name,type:value,changeHandler:attrs.some(a=>['onChange','onChangeText','onBlur'].includes(a)),controlled:attrs.includes('value')||attrs.includes('checked')});
   }
  }
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&['setItem','getItem','removeItem'].includes(node.expression.name.text)&&/^(window\.)?(localStorage|sessionStorage)$/.test(node.expression.expression.getText(ast)))storage.push({line:ast.getLineAndCharacterOfPosition(node.getStart(ast)).line+1,store:node.expression.expression.getText(ast),operation:node.expression.name.text});
  ts.forEachChild(node,walk);
 }
 walk(ast);
 if(controls.length||forms.length)rows.push({path:file,sha256:createHash('sha256').update(source).digest('hex'),forms,editableControls:controls,storageCalls:storage,saveStatus:'unverified_requires_runtime_write_and_readback',note:'Search, login, filter and command controls need semantic classification; no generic draft API is inferred.'});
}
const report={schemaVersion:'medicuria.form-persistence-inventory.v1',baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),scope:'Tracked and unignored JSX/TSX source under apps and packages; dynamic controls and non-JSX native screens need separate review.',productionVerified:false,summary:{components:rows.length,forms:rows.reduce((n,r)=>n+r.forms.length,0),editableControls:rows.reduce((n,r)=>n+r.editableControls.length,0),runtimeSavesVerifiedByThisAudit:0},components:rows};
const output=process.argv[2];
if(output)writeFileSync(path.resolve(output),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report.summary));

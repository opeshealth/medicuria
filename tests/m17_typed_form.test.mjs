import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeAnswers,encodeNode,permittedChoice} from '../apps/web/lib/specialty/typed-form.ts';
test('typed decimal encoding never rounds values through binary floating point',()=>{
 const node={kind:'DECIMAL',precision:18,scale:9};
 for(const v of ['9007199254740993','0.000000001','-999999999999999999','1.2300'])assert.equal(encodeNode(node,v),v);
 for(const v of ['--1','1e6','NaN','Infinity','01','1,000','0.0000000001','9999999999999999999','1,"injected":true',1.23])assert.throws(()=>encodeNode(node,v));
});
test('typed choices enforce exact owner, revision, system and version shapes',()=>{
 const node={kind:'REF',modules:['M11'],recordKinds:['RESULT']};
 const value={ownerModule:'M11',recordKind:'RESULT',recordRef:'17200000-0000-4000-8000-000000000001',revision:1};
 assert.equal(permittedChoice(node,value),true);
 for(const bad of [{...value,ownerModule:'M12'},{...value,revision:0},{...value,subject:'untrusted'},{...value,recordRef:'raw-unverified'}])assert.equal(permittedChoice(node,bad),false);
 assert.equal(permittedChoice({kind:'CODE',system:'urn:synthetic',version:'1'},{system:'urn:synthetic',version:'2',code:'A'}),false);
});
test('typed value states preserve stable IDs, unknown reasons, and exact JSON structure',()=>{
 const fields=[{id:'stable-a',required:true,allowedStates:['KNOWN','UNKNOWN'],node:{kind:'DECIMAL',precision:18,scale:9}}];
 assert.equal(encodeAnswers(fields,{'stable-a':{state:'KNOWN',value:'9007199254740993'}}),'{"stable-a":{"state":"KNOWN","value":9007199254740993}}');
 assert.deepEqual(JSON.parse(encodeAnswers(fields,{'stable-a':{state:'UNKNOWN',reason:'Not available / Indisponible'}})),{'stable-a':{state:'UNKNOWN',reason:'Not available / Indisponible'}});
 for(const answers of [{},{'stable-a':{state:'UNKNOWN'}},{'stable-a':{state:'DECLINED',reason:'No'}},{other:{state:'KNOWN',value:'1'}}])assert.throws(()=>encodeAnswers(fields,answers));
 assert.throws(()=>encodeNode({kind:'DATE'},'2026-02-30'));
 for(const time of ['2026-02-30T12:00:00Z','2026-12-05T24:00:00Z','2026-12-05T12:00:00+18:30'])assert.throws(()=>encodeNode({kind:'INSTANT'},time));
 assert.equal(encodeNode({kind:'INSTANT'},'2026-12-05T12:00:00+01:00'),'"2026-12-05T12:00:00+01:00"');
 assert.throws(()=>encodeNode({kind:'OBJECT',properties:{text:{kind:'TEXT',maxLength:50}},required:['text']},{text:'safe',unexpected:'ignored?'}));
 const text='</textarea><script>not executable</script>';
 assert.equal(JSON.parse(encodeNode({kind:'TEXT',maxLength:100},text)),text);
});

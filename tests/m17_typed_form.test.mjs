/**
 * Typed specialty forms: decimals are never rounded, choices keep their code and version, and a field the server did not allow is never
 * sent.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeAnswers,encodeNode,permittedChoice,maskAnswers,ownerChoices,MAX_OWNER_RECORDS} from '../apps/web/lib/specialty/typed-form.ts';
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
test('unbound groups and fields the server did not allow are never encoded',()=>{
 const node={kind:'TEXT',maxLength:50},states=['KNOWN','UNKNOWN'];
 const open={id:'a',type:'narrative',required:false,allowedStates:states,node};
 const unbound={id:'immunisation',type:'unbound',required:false,allowedStates:states,node};
 const answer={state:'KNOWN',value:'SYNTHETIC'};
 assert.throws(()=>encodeAnswers([open,unbound],{immunisation:answer}),/typed_field_unbound/);
 assert.throws(()=>encodeAnswers([open,unbound],{immunisation:answer},{immunisation:'allowed'}),/typed_field_unbound/);
 assert.throws(()=>encodeAnswers([{...unbound,required:true}],{}),/typed_required_missing/);
 assert.equal(encodeAnswers([open,unbound],{a:answer}),'{"a":{"state":"KNOWN","value":"SYNTHETIC"}}');
 assert.equal(encodeAnswers([open],{a:answer},{a:'allowed'}),'{"a":{"state":"KNOWN","value":"SYNTHETIC"}}');
 for(const access of [{},{a:'denied'},{a:'unavailable'},{a:true},{a:'ALLOWED'},Object.create({a:'allowed'})])assert.throws(()=>encodeAnswers([open],{a:answer},access),/typed_field_access/);
});
test('typed read masking keeps only allowed, bound, known fields',()=>{
 const f=(id,type)=>({id,type,required:false,allowedStates:['KNOWN'],node:{kind:'TEXT',maxLength:50}});
 const fields=[f('a','narrative'),f('b','restricted'),f('c','unbound'),f('d','narrative')];
 const answers={a:{state:'KNOWN',value:'A'},b:{state:'KNOWN',value:'B'},c:{state:'KNOWN',value:'C'},d:{state:'KNOWN',value:'D'},stray:{state:'KNOWN',value:'X'}};
 assert.deepEqual(maskAnswers(fields,{a:'allowed',b:'denied',c:'allowed',stray:'allowed'},answers),{a:{state:'KNOWN',value:'A'}});
 assert.deepEqual(maskAnswers(fields,{},answers),{});
 assert.deepEqual(maskAnswers(fields,Object.create({a:'allowed'}),answers),{});
});
test('owner feed becomes choices only when whole, same-patient and confirmed; a failed source is not an empty list',()=>{
 const P='17200000-0000-4000-8000-0000000000aa',OTHER='17200000-0000-4000-8000-0000000000bb';
 const node={kind:'REF',modules:['M11'],recordKinds:['RESULT']};
 const row=(n,extra={})=>({ownerModule:'M11',recordKind:'RESULT',recordRef:'17200000-0000-4000-8000-00000000000'+n,revision:1,subjectRef:P,status:'CONFIRMED',sourceTime:'2026-12-05T10:00:00Z',label:{en:'Synthetic result '+n,fr:'Résultat synthétique '+n},...extra});
 const ok=ownerChoices(node,[row(1),row(2,{status:'WITHDRAWN'}),row(3,{status:'HISTORICAL'}),row(4,{status:'DENIED'}),row(5,{status:'UNAVAILABLE'}),row(6,{ownerModule:'M12'}),row(7,{recordKind:'ORDER'})],P);
 assert.equal(ok.length,1);
 assert.deepEqual(ok[0].value,{ownerModule:'M11',recordKind:'RESULT',recordRef:'17200000-0000-4000-8000-000000000001',revision:1});
 assert.equal(permittedChoice(node,ok[0].value),true);assert.equal(ok[0].label.fr,'Résultat synthétique 1');
 assert.deepEqual(ownerChoices(node,[],P),[]);
 const refused=[undefined,null,{records:[]},'[]',[row(1),row(1)],[row(1,{subjectRef:OTHER})],[row(1),row(2,{subjectRef:OTHER,status:'WITHDRAWN'})],[row(1,{status:'OK'})],[row(1,{label:{en:'Only English'}})],
  [row(1,{label:{en:' ',fr:'x'}})],[row(1,{label:'text'})],[row(1,{revision:'1'})],[row(1,{revision:1.5})],[row(1,{recordRef:'raw-unverified'})],[row(1,{sourceTime:'yesterday'})],[row(1,{extra:'value'})],
  [(()=>{const r=row(1);delete r.sourceTime;return r;})()],[null],[[]],Array.from({length:MAX_OWNER_RECORDS+1},(_,i)=>row(1,{revision:i+1}))];
 for(const feed of refused)assert.equal(ownerChoices(node,feed,P),undefined,JSON.stringify(feed)?.slice(0,120));
 assert.equal(ownerChoices(node,[row(1)],'not-a-uuid'),undefined);
 assert.equal(ownerChoices(node,[row(1)],undefined),undefined);
 assert.equal(ownerChoices({kind:'CODE',system:'urn:synthetic',version:'1'},[row(1)],P),undefined);
 assert.equal(ownerChoices(node,Array.from({length:MAX_OWNER_RECORDS},(_,i)=>row(1,{revision:i+1})),P).length,MAX_OWNER_RECORDS);
});

/**
 * The template editor ignores late answers for another template and says "saved" only for the exact version it read back.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const {DefinitionRequests,editorValueKey,isStoredDefinition,isTemplateItem,languageLinesComplete}=await import(pathToFileURL(resolve('apps/web/lib/forms-and-documents/template-editor-state.ts')));
const item={id:'synthetic-a',recordType:'TEMPLATE',status:'DRAFT',version:3,fields:{title:'Synthetic'}};
const definition={schemaVersion:'1',sections:[{key:'s',title:{en:'S',fr:'S'},fields:[{key:'f',type:'text',label:{en:'F',fr:'F'}}]}]};
const receipt={itemId:item.id,definitionVersion:3,definition,contentDigest:'a'.repeat(64),fieldSchemaDigest:'b'.repeat(64),renderVersion:'1',storageRef:'m31-template-definition:synthetic-a:3'};
test('late loads and invalidated commands cannot affect the selected context',()=>{const requests=new DefinitionRequests();const a=requests.begin('a'),b=requests.begin('b');assert.equal(requests.current(a),false);assert.equal(requests.current(b),true);requests.invalidate();assert.equal(requests.current(b),false);assert.equal(requests.current(requests.begin('b')),true);});
test('same id reopened receives a new generation',()=>{const requests=new DefinitionRequests();const first=requests.begin('a');requests.begin('a');assert.equal(requests.current(first),false);});
test('save acknowledgements bind identity and exact expected version',()=>{assert.equal(isTemplateItem(item,item.id,3),true);for(const bad of [{...item,id:'other'},{...item,version:4},{...item,version:null},{...item,recordType:'REPORT'}])assert.equal(isTemplateItem(bad,item.id,3),false);});
test('readback binds identity, immutable storage receipt and version',()=>{assert.equal(isStoredDefinition(receipt,item,true),true);for(const bad of [{...receipt,itemId:'other'},{...receipt,definitionVersion:4},{...receipt,storageRef:'other'},{...receipt,contentDigest:'invalid'},{...receipt,definition:{...definition,sections:null}}])assert.equal(isStoredDefinition(bad,item,true),false);const older={...receipt,definitionVersion:2,storageRef:'m31-template-definition:synthetic-a:2'};assert.equal(isStoredDefinition(older,item),true);assert.equal(isStoredDefinition(older,item,true),false);});
test('partial language lines and duplicate keys stay unsaved',()=>{assert.equal(languageLinesComplete('title=Title\nother=Other'),true);for(const text of ['partial','title=Title\ntitle=Again','=empty'])assert.equal(languageLinesComplete(text),false);});
test('comparison preserves array order and ignores object property insertion order',()=>{assert.equal(editorValueKey({a:1,b:2}),editorValueKey({b:2,a:1}));assert.notEqual(editorValueKey(['a','b']),editorValueKey(['b','a']));});

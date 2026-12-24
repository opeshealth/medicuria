/**
 * Files attached to clinical notes: only the documented routes, the same limits as the server, and removal asks first.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {policy,upstreamRoute,validSegments,validBody,scopedQuery} from '../apps/web/lib/attachments/proxy-policy.ts';
import {validStorageRef,validMediaType,sizeLabel,sha256Hex,scanLabel,errorLabel} from '../apps/web/lib/attachments/client.ts';
const U='0a5e0000-0000-4000-8000-000000000001';
test('PA-04: only the documented attachment routes are reachable, never scan-result',()=>{
 assert.equal(upstreamRoute('GET','note/'+U),'/api/v1/clinical/notes/'+U+'/attachments');
 assert.equal(upstreamRoute('GET','release/'+U),'/api/v1/clinical/attachments/'+U+'/release');
 assert.equal(upstreamRoute('POST','register/'+U),'/api/v1/clinical/encounters/'+U+'/attachments');
 assert.equal(upstreamRoute('POST','withdraw/'+U),'/api/v1/clinical/attachments/'+U+'/consent-withdrawal');
 for(const [m,r] of [['POST','scan/'+U],['POST','scan-result/'+U],['GET','register/'+U],['POST','note/'+U],['GET','note/'+U.toUpperCase()],['POST','authority-grants'],['GET','note/x']])assert.equal(policy(m,r),false,m+' '+r);
 assert.equal(validSegments(['note',U]),true);assert.equal(validSegments(['note','..']),false);assert.equal(policy('GET','note/..'),false);
 assert.equal(validSegments(['a','b','c']),false);assert.equal(scopedQuery(new URLSearchParams('x=1')),null);
});
test('PA-04: bodies match the clinical allow-list exactly',()=>{
 const reg={commandId:U,patientId:U,noteRef:U,storageRef:'docstore:a/b.pdf',contentSha256:'a'.repeat(64),mediaType:'application/pdf',sizeBytes:1,consentRef:U};
 assert.equal(validBody('register/'+U,reg),true);assert.equal(validBody('register/'+U,{...reg,extra:1}),false);
 const {consentRef,...partial}=reg;assert.equal(validBody('register/'+U,partial),false);
 assert.equal(validBody('withdraw/'+U,{}),true);assert.equal(validBody('withdraw/'+U,{reason:'x'}),false);
});
test('PA-04: client checks mirror the server rules and speak EN/FR',async()=>{
 assert.equal(validStorageRef('docstore:2026/12/a.pdf'),true);assert.equal(validStorageRef('short'),false);assert.equal(validStorageRef('docstore:../etc'),false);assert.equal(validStorageRef('docstore://x/abc'),false);
 assert.equal(validMediaType('application/pdf'),true);assert.equal(validMediaType('PDF'),false);
 assert.equal(sizeLabel(2048,'en'),'2 KB');assert.equal(sizeLabel(2048,'fr'),'2 Ko');
 assert.equal(await sha256Hex(new TextEncoder().encode('abc').buffer),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 assert.notEqual(scanLabel('INFECTED','fr'),scanLabel('INFECTED','en'));assert.match(scanLabel('WHATEVER','en'),/blocked/);
 assert.ok(!/_/.test(errorLabel('already_withdrawn','en')));
});
test('PA-04: the note screen shows the attachment section and the withdrawal is confirmed',()=>{
 const note=readFileSync(new URL('../apps/web/components/notes/NoteWorkbench.tsx',import.meta.url),'utf8');
 assert.match(note,/<NoteAttachments key=/);
 const ui=readFileSync(new URL('../apps/web/components/attachments/NoteAttachments.tsx',import.meta.url),'utf8');
 assert.match(ui,/await ask\(\{title:t\.withdrawTitle/);assert.match(ui,/tone:"danger"/);assert.ok(!ui.includes('scan-result'));
 assert.ok(!/<input[^>]*value=\{consent\}/.test(ui),'consent is chosen, never typed');
});

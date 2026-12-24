/**
 * Proves that the copy of a web build for the local preview is complete and unchanged, and that unsafe names, sizes or fingerprints are
 * refused.
 * Needs no database, browser or running service.
 */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const h=require('./preview-volume-helper.cjs');
const temporary=fs.mkdtempSync(path.join(__dirname,'fixtures-'));
let serial=0;
function fixture(){const root=path.join(temporary,String(serial++));fs.mkdirSync(root);fs.writeFileSync(path.join(root,'BUILD_ID'),'Fz_fixture');fs.mkdirSync(path.join(root,'static'));fs.mkdirSync(path.join(root,'static','chunks'));fs.writeFileSync(path.join(root,'static','chunks','app.js'),'console.log("fixture")');fs.writeFileSync(path.join(root,'static','app.css'),'body{color:#172b4d}');return root;}
function edited(manifest,change){const copy=structuredClone(manifest);change(copy);copy.digest=h.manifestDigest(copy);return copy;}
try{
 test('manifest is deterministic and contains regular files with content hashes',()=>{const root=fixture();const m=h.buildManifest(root);assert.deepEqual(h.buildManifest(root),m);assert.equal(m.buildId,'Fz_fixture');assert.equal(h.verify(root,m).digest,m.digest);});
 test('normal host snapshot clone excludes mutable cache and verifies every other entry',()=>{const root=fixture();fs.mkdirSync(path.join(root,'cache'));fs.writeFileSync(path.join(root,'cache','mutable'),'ignored');const dest=path.join(temporary,'clone');const m=h.cloneSnapshot(root,dest);assert.equal(fs.readdirSync(path.join(dest,'cache')).length,0);assert.equal(h.verify(dest,m).digest,m.digest);});
 test('standard copied tree is Linux-style verified/sealed without rereading Windows source',()=>{const root=fixture(),m=h.buildManifest(root),dest=path.join(temporary,'copied');fs.cpSync(root,dest,{recursive:true});h.verifySeal(dest,m);assert.equal(h.verify(dest,m).digest,m.digest);});
 for(const bad of ['../outside','/absolute','C:/absolute','C:relative','a\\b','a/../b','a//b','a/./b','a/','bad\u0000name','a.','a ','CON','nul.txt'])test('reject unsafe path '+JSON.stringify(bad),()=>assert.throws(()=>h.relativeName(bad)));
 test('reject manifest digest corruption',()=>{const root=fixture(),m=h.buildManifest(root);m.digest='0'.repeat(64);assert.throws(()=>h.validateManifest(m));});
 test('reject duplicate/case-folded path collisions before copy',()=>{const m=h.buildManifest(fixture());const bad=edited(m,x=>{x.entries.push({...x.entries.find(e=>e.type==='file'&&e.path.endsWith('.js')),path:'STATIC/chunks/app.js'});x.entries.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);});assert.throws(()=>h.validateManifest(bad));});
 test('reject Unicode-normalization collisions',()=>{const m=h.buildManifest(fixture());const bad=edited(m,x=>{x.entries.push({path:'é',type:'directory'},{path:'e\u0301',type:'directory'});x.entries.sort((a,b)=>a.path<b.path?-1:1);});assert.throws(()=>h.validateManifest(bad));});
 test('reject wrong parent types',()=>{const m=h.buildManifest(fixture());const bad=edited(m,x=>{const e=x.entries.find(e=>e.path==='static');Object.assign(e,{type:'file',size:0,sha256:'0'.repeat(64)});});assert.throws(()=>h.validateManifest(bad));});
 test('reject extra keys and unsafe sizes',()=>{const m=h.buildManifest(fixture());assert.throws(()=>h.validateManifest({...m,other:true}));assert.throws(()=>h.validateManifest(edited(m,x=>x.entries.find(e=>e.type==='file').size=-1)));});
 test('reject missing BUILD_ID',()=>{const m=h.buildManifest(fixture());assert.throws(()=>h.validateManifest(edited(m,x=>x.entries=x.entries.filter(e=>e.path!=='BUILD_ID'))));});
 test('reject invalid BUILD_ID',()=>{const root=fixture();fs.writeFileSync(path.join(root,'BUILD_ID'),'../../other');assert.throws(()=>h.buildManifest(root));});
 test('reject same-size content damage and extra/missing files',()=>{const root=fixture(),m=h.buildManifest(root);fs.writeFileSync(path.join(root,'static','app.css'),'BODY{color:#172b4d}');assert.throws(()=>h.verify(root,m));fs.writeFileSync(path.join(root,'static','app.css'),'body{color:#172b4d}');fs.writeFileSync(path.join(root,'extra'),'x');assert.throws(()=>h.verify(root,m));fs.unlinkSync(path.join(root,'extra'));fs.unlinkSync(path.join(root,'static','app.css'));assert.throws(()=>h.verify(root,m));});
 test('reject type substitutions',()=>{const root=fixture(),m=h.buildManifest(root);fs.unlinkSync(path.join(root,'static','app.css'));fs.mkdirSync(path.join(root,'static','app.css'));assert.throws(()=>h.verify(root,m));});
 test('reject symlink/reparse tree and root',()=>{const root=fixture(),other=fixture(),link=path.join(root,'linked');fs.symlinkSync(other,link,process.platform==='win32'?'junction':'dir');assert.throws(()=>h.buildManifest(root));assert.throws(()=>h.buildManifest(link));});
 test('reject destination overlap and partial existing copy',()=>{const root=fixture(),m=h.buildManifest(root);assert.throws(()=>h.copyVerified(root,root,m));assert.throws(()=>h.copyVerified(root,path.join(root,'inside'),m));const dest=path.join(temporary,'partial');fs.mkdirSync(dest);fs.writeFileSync(path.join(dest,'partial'),'x');assert.throws(()=>h.copyVerified(root,dest,m));});
 test('reject changed source content during planned copy',()=>{const root=fixture(),m=h.buildManifest(root);fs.writeFileSync(path.join(root,'static','app.css'),'changed');assert.throws(()=>h.copyVerified(root,path.join(temporary,'changed'),m));});
 test('reject staged symlink before sealing it',()=>{const root=fixture(),m=h.buildManifest(root),other=fixture();fs.unlinkSync(path.join(root,'static','app.css'));fs.symlinkSync(other,path.join(root,'static','app.css'),process.platform==='win32'?'junction':'dir');assert.throws(()=>h.verifySeal(root,m));});
}finally{test.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));}

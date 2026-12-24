/**
 * Readable addresses of the public catalogue and documents: all different, every old bookmark redirects once, and the generated register
 * can be rebuilt from its sources.
 * Needs Python on the path; no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {publicPageRoutes,publicPagePrefixes,catalogPath,printablePath,documentPath,publicPageRedirect} from '../apps/web/lib/app-shell/public-page-routes.mjs';
import {screens,roleHomes,canonicalRedirect,screenPath} from '../apps/web/lib/app-shell/workforce-routes.mjs';
const prefixes=publicPagePrefixes;
const code=/(?:^|\/)(?:M\d{2}(?:-S\d{2})?|G-S\d{2}|P\d{2})(?:\/|$)/i;
test('every existing screen and all document families have distinct readable addresses',()=>{
 assert.deepEqual(Object.fromEntries(Object.entries(publicPageRoutes).map(([k,v])=>[k,Object.keys(v).length])),{catalog:273,printables:376,documents:307,portalDocuments:6,boundPrintables:12});
 assert.equal(new Set(Object.values(publicPageRoutes).flatMap(Object.values)).size,974);
 for(const [kind,entries] of Object.entries(publicPageRoutes))for(const path of Object.values(entries)){
  assert.ok(path.startsWith(prefixes[kind]));assert.match(path,/^\/[a-z0-9/-]+$/);assert.doesNotMatch(path,code);
 }
 for(const s of screens)assert.ok(catalogPath(s.id));
 assert.equal(catalogPath('M02-S01'),'/ui/catalog/appointments/appointment-calendar');
 const reference='11111111-1111-4111-8111-111111111111';
 assert.equal(publicPageRedirect('/workforce/printables/P02','ref='+reference+'&lang=fr'),
  publicPageRoutes.boundPrintables.P02+'?ref='+reference+'&lang=fr');

 const directory=new URL('../apps/web/app/ui/printables/',import.meta.url);
 for(const file of readdirSync(directory).filter(x=>/^catalog-.*\.json$/.test(x)))for(const template of JSON.parse(readFileSync(new URL(file,directory))))assert.ok(printablePath(template.id));
 for(const template of JSON.parse(readFileSync(new URL('../registers/hospital-document-template-catalog-v1.json',import.meta.url))).templates)assert.ok(documentPath(template.id));
});
test('all 960 original bookmarks redirect once and preserve language/context without selector codes',()=>{
 for(const [kind,entries] of Object.entries(publicPageRoutes))for(const [id,path] of Object.entries(entries)){
  assert.equal(publicPageRedirect(prefixes[kind]+id,'lang=fr&view=sample&area=M02&screen=M02-S01'),path+'?lang=fr&view=sample');
  assert.equal(publicPageRedirect(path,'lang=fr'),null);
  assert.equal(publicPageRedirect(path,'screen=M40-S01&area=M40'),path);
 }
 for(const path of ['/ui/catalog/M99-S99','/documents/M99','/api/clinical/M02-S01','/ui/catalog/components','/ui/catalog/workflows'])assert.equal(publicPageRedirect(path,''),null);
 for(const get of [catalogPath,printablePath,documentPath])for(const id of ['constructor','__proto__','unknown'])assert.throws(()=>get(id));
});
test('bare module and screen bookmarks use their registered destinations without granting scope',()=>{
 for(const [id,home] of Object.entries(roleHomes).filter(([id])=>/^M\d{2}$/.test(id)))for(const prefix of ['/','/workforce/']){
  assert.equal(canonicalRedirect(prefix+id,'lang=fr&area=M40&screen=M40-S01'),home+'?lang=fr');
 }
 for(const s of screens)for(const prefix of ['/','/workforce/'])assert.equal(canonicalRedirect(prefix+s.id,'lang=en'),screenPath(s.id)+'?lang=en');
 for(const path of ['/M99','/workforce/M99','/M02-S99','/api/M02'])assert.equal(canonicalRedirect(path,''),null);
});
test('generated public route registry is reproducible from the canonical sources',()=>{
 const result=execFileSync('python',['-c',"import json; from tools.generate_public_page_routes import build; print(json.dumps(build()))"],{encoding:'utf8'});
 assert.deepEqual(JSON.parse(result),publicPageRoutes);
});

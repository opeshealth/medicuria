/**
 * Reading the whole staff list page by page: a failed page is a failure, never a short list, and nobody appears twice.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allPages} from "./all-pages.ts";
import {personaOf} from "./people/routes.ts";

const src=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const people=Array.from({length:204},(_,i)=>({id:"p"+i}));
const page=(p,size)=>({ok:true,status:200,data:{items:people.slice(p*size,(p+1)*size),page:p,size,total:people.length}});

test("204 people are all read, page by page",async()=>{
 const asked=[];const r=await allPages(async(p,size)=>{asked.push([p,size]);return page(p,size);});
 assert.equal(r.data.length,204);assert.deepEqual(asked,[[0,100],[1,100],[2,100]]);
});
test("a page that fails is a failure, never a short list; a person seen twice is kept once; an empty page ends the reading",async()=>{
 const bad={ok:false,kind:"unavailable",status:503,code:"x",details:[]};
 assert.equal(await allPages(async(p,size)=>p===1?bad:page(p,size)),bad);
 assert.equal((await allPages(async p=>({ok:true,status:200,data:{items:p<2?[{id:"same"}]:[],page:p,size:100,total:900}}))).data.length,1);
});
test("no list of people to choose from stops at the first page",()=>{
 assert.match(src("components/hr/pay/hooks.ts"),/allPages<StaffOption>/);
 assert.match(src("components/hr/people/Frame.tsx"),/loadAllStaff\(/);
 const register=src("components/hr/people/StaffRegister.tsx");
 assert.equal((register.match(/await loadAllStaff\(/g)??[]).length,2,"print and export");
});
test("a click on a person opens the file by the record id the service knows, never by the sign-in staff ID",()=>{
 const register=src("components/hr/people/StaffRegister.tsx"),directory=src("components/hr/Directory.tsx"),frame=src("components/hr/people/Frame.tsx");
 for(const s of [register,frame])assert.doesNotMatch(s,/staffId\?\?\w\.id/);
 assert.match(register,/HR_PATH\.file\(r\.id\)/);
 assert.match(directory,/HR_PATH\.file\(r\.id\)/);
 const list=src("components/analytics/director/DepartmentStaff.tsx");
 assert.match(list,/HR_PATH\.file\(p\.id\)/);assert.match(list,/id:x\.id,/);
});
test("the director reads every tab of a file and changes nothing in it; the job menu is known as the director's",()=>{
 assert.equal(personaOf("R38",{}),"director");
 assert.equal(personaOf("R40",{exposureTreat:true}),"health");
 assert.match(src("lib/hr/people/page.tsx"),/dashboardProfile\(state\.roleProfile\)/);
 const file=src("components/hr/people/StaffFile.tsx");
 assert.match(file,/const add=mayAdd\(role,own\)\?/);
 assert.match(file,/\{mayAdd\(role,own\)&&p\.caps\.can\(M24\.staffManage\)!==false&&<Row>\{kinds\.map/);
 assert.match(file,/\{mayAdd\(role,own\)&&mayCreate\(col\("missions"\)!,own,p\.caps\.can\(M24\.staffManage\)\)&&<Btn label=\{t\("Request a mission"/);
});

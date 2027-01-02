/** The photo of a member of staff: who may reach it, what is sent, and that every place shows the same one. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;return next(name+".ts",context);}}});
const {isAllowed,safeQuery,bodyLimit}=await import("../apps/web/lib/hr/proxy-policy.ts");
const photo=await import("../apps/web/lib/hr/staff-photo.ts");
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const ID="323e4567-e89b-42d3-a456-426614174000",HR="services/hr-payroll-core/src/main/java/org/medicuria/hr/";

test("the browser reaches the photo routes and nothing beside them",()=>{
 for(const p of ["me/photo",`staff/${ID}/photo`,"staff-photos","staff-photos/waiting"])assert.equal(isAllowed("GET",p),true,p);
 for(const p of ["me/photo","me/photo/remove",`staff/${ID}/photo`,`staff/${ID}/photo/remove`,`staff/${ID}/photo/decision`])assert.equal(isAllowed("POST",p),true,p);
 assert.equal(isAllowed("POST","me/photo/decision"),false);
 const q=v=>safeQuery(new URLSearchParams({ids:v}),"staff-photos");
 assert.equal(q([ID,ID].join(",")).get("ids"),[ID,ID].join(","));
 assert.equal(q(Array(51).fill(ID).join(",")),null);assert.equal(q("1,2"),null);
});
test("only a photo may be a large request, and the largest setting fits in it",()=>{
 assert.equal(bodyLimit("me/profile"),32768);assert.equal(bodyLimit(`staff/${ID}/photo/remove`),32768);
 const max=JSON.parse(read("registers/facility-settings.d/hr-staff-photo.json")).find(x=>x.key==="staff_photo_max_bytes").max;
 for(const p of ["me/photo",`staff/${ID}/photo`])assert.ok(bodyLimit(p)>Math.ceil(max/3)*4+100,p);
});
test("the same file pressed twice is one command, another file is another one",()=>{
 const f={name:"a.jpg",size:10,lastModified:1},one=photo.attemptFor(null,f);
 assert.equal(photo.attemptFor(one,f).key,one.key);assert.notEqual(photo.attemptFor(one,{...f,size:11}).key,one.key);
});
test("the picture is sent as it is; a list shows pictures of the service only",async()=>{
 const was=globalThis.fetch,sent=[];
 try{
  globalThis.fetch=async(url,init)=>{sent.push([String(url),init]);return new Response(JSON.stringify(init.method==="POST"?{status:"CURRENT"}:{photos:{a:"data:image/jpeg;base64,AAAA",b:"https://elsewhere.test/x.jpg"}}),{status:200});};
  const bytes=new Uint8Array(40000).map((_,i)=>i%251);
  const r=await photo.sendPhoto(null,new File([bytes],"x.png"),ID);
  assert.equal(r.ok,true);assert.ok(sent[0][0].endsWith("/me/photo"));
  assert.deepEqual(new Uint8Array(Buffer.from(JSON.parse(sent[0][1].body).contentBase64,"base64")),bytes);
  assert.deepEqual(await photo.smallPhotos([ID]),{a:"data:image/jpeg;base64,AAAA"});
 }finally{globalThis.fetch=was;}
});
test("every refusal of the service has its words in both languages",()=>{
 const java=read(HR+"StaffPicture.java")+read(HR+"StaffPhotoService.java");
 const codes=new Set([...java.matchAll(/"(photo_[a-z_]+)"/g)].map(x=>x[1]));assert.equal(codes.size,4);
 for(const c of [...codes,"decider_is_subject","permission_denied"])for(const fr of [true,false])assert.ok(photo.photoRefusal(c,5242880,fr),c);
 assert.match(photo.photoRefusal("photo_too_large",5242880,true),/5 Mo/);
});
test("the three settings are the same in the register, the service and the database",()=>{
 const reg=Object.fromEntries(JSON.parse(read("registers/facility-settings.d/hr-staff-photo.json")).map(x=>[x.key,x])),java=read(HR+"StaffPhotoSettings.java"),sql=read("services/hr-payroll-core/db/migration/V1590__m24_staff_photo.sql");
 assert.match(java,/"SELF,HR",2,7/);assert.match(java,/5242880,102400,10485760/);
 assert.equal(reg.staff_photo_needs_confirmation.default,0);
 for(const [k,d] of [["staff_photo_changed_by","SELF,HR"],["staff_photo_needs_confirmation","0"],["staff_photo_max_bytes","5242880"]]){assert.equal(String(reg[k].default),d);assert.ok(sql.includes(`staff_photo_setting('${k}','${d}')`),k);}
 assert.match(read(HR+"FacilitySettings.java"),/StaffPhotoSettings\.SPECS/);
});
test("staff file, list, profile and identity card all show the photo",()=>{
 const w="apps/web/components/";
 assert.match(read(w+"hr/people/StaffFile.tsx"),/<StaffFace picture=\{photo\.picture\}/);
 assert.match(read(w+"hr/people/StaffRegister.tsx"),/photo=\{faces\[r\.id\]\}/);
 assert.match(read(w+"profile/MyProfile.tsx"),/<StaffPhotoEditor staffId=\{null\}/);
 assert.match(read(w+"profile/StaffIdCard.tsx"),/useStaffPhoto\(photoOf\?\?\(theirs\?undefined:null\)\)/);
 assert.match(read(w+"hr/people/IssuedStaffCard.tsx"),/photoOf=\{staffId\}/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("my profile shows the staff ID the person signs in with, and the old number only when it differs",()=>{
 const ui=read("apps/web/components/profile/profile-ui.tsx"),mine=read("apps/web/components/profile/MyProfile.tsx");
 assert.match(ui,/export type Employment=\{staffId\?:string\|null;/);
 assert.match(ui,/oldNumber:"Previous staff number"/);assert.match(ui,/oldNumber:"Ancien matricule"/);
 assert.match(mine,/\[t\.staffNumber,data\.employment\.staffId\?\?data\.employment\.staffNumber\]/);
 assert.match(mine,/data\.employment\.staffId&&data\.employment\.staffNumber!==data\.employment\.staffId/);
});
test("my profile offers changing the PIN on the staff sign-in pages, with an icon, in both languages",()=>{
 const ui=read("apps/web/components/profile/profile-ui.tsx"),mine=read("apps/web/components/profile/MyProfile.tsx");
 assert.match(mine,/href="\/staff-signin\/change-pin"/);
 assert.match(mine,/<KeyRound aria-hidden="true"\/>/);
 assert.match(ui,/changePin:"Change my PIN"/);assert.match(ui,/changePin:"Changer mon PIN"/);
});

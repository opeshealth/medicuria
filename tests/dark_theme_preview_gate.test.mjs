// D47: the dark theme is preview-only pending independent review. Staff cannot switch it on, and a stored "dark" choice is not applied,
// unless the build names the preview flag. The dark tokens themselves stay in the stylesheets.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {darkThemePreviewEnabled,appliedTheme,decodePreferences} from "../apps/web/lib/workforce-preferences.mjs";

const read=path=>readFileSync(path,"utf8");
const shell=read("apps/web/components/app-shell/AppShell.tsx"),settings=read("apps/web/app/workforce/clinical/StaffPreferences.tsx"),prefs=read("apps/web/lib/workforce-preferences.mjs");

test("the preview is on only for the exact flag value",()=>{
 assert.equal(darkThemePreviewEnabled("true"),true);
 for(const value of [undefined,"","1","TRUE","yes","false"," true"])assert.equal(darkThemePreviewEnabled(value),false,String(value));
});
test("a stored dark choice is shown as light without the preview, and kept with it",()=>{
 const stored=decodePreferences(JSON.stringify({theme:"dark"}));
 assert.equal(appliedTheme(stored.theme,false),"light");
 assert.equal(appliedTheme(stored.theme,true),"dark");
 assert.equal(appliedTheme("light",true),"light");
 assert.equal(appliedTheme("<script/>",true),"light");
});
test("the flag is read once, as a build-time public value, and defaults to off",()=>{
 assert.match(prefs,/export const DARK_THEME_PREVIEW=darkThemePreviewEnabled\(process\.env\.NEXT_PUBLIC_MEDICURIA_DARK_THEME_PREVIEW\);/);
 assert.match(prefs,/export function appliedTheme\(theme,preview=DARK_THEME_PREVIEW\)/);
});
test("the shell offers the theme switch only in the preview and never writes a raw stored theme to the page",()=>{
 assert.match(shell,/\{DARK_THEME_PREVIEW&&<li><button type="button" className=\{styles\.profileMenuAction\} onClick=\{toggleThemePreview\}>/);
 assert.equal(shell.match(/onClick=\{toggleThemePreview\}/g).length,1);
 for(const line of shell.split("\n").filter(l=>l.includes("dataset.medicuriaTheme=")))assert.match(line,/dataset\.medicuriaTheme=appliedTheme\(/,line.trim());
 assert.match(shell,/if\(!DARK_THEME_PREVIEW\)return;/,"the switch itself refuses outside the preview");
});
test("personal settings offer the dark choice only in the preview and apply the gated theme",()=>{
 assert.match(settings,/\{DARK_THEME_PREVIEW&&<option value="dark">/);
 assert.equal(settings.match(/<option value="dark">/g).length,1);
 for(const line of settings.split("\n").filter(l=>l.includes("dataset.medicuriaTheme=")))assert.match(line,/dataset\.medicuriaTheme=appliedTheme\(/,line.trim());
});
test("the dark tokens are still shipped",()=>{
 assert.match(read("apps/web/app/globals.css"),/data-medicuria-theme=["']?dark/);
});

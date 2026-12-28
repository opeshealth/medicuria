// Launch test, 28 December 2026 (owner's order O3): the bell's drop-down was cramped (one long message filled it, the head wrapped), the
// notification's own page did not open from the bell, and the notice of a new critical alert lay over the buttons at the bottom of the page.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
// CI runs on Linux and the sources are CRLF here: line ends are made plain before anything is matched.
const read=p=>readFileSync(path.join(root,"apps/web",p),"utf8").replaceAll("\r\n","\n");
const bell=read("components/app-shell/NotificationBell.tsx"),css=read("components/app-shell/notification-bell.module.css");
const rule=selector=>{const at=css.indexOf(selector+"{");assert.ok(at>=0,"rule "+selector);return css.slice(at,css.indexOf("}",at));};

test("the panel has one width, never passes the window, and only its list scrolls",()=>{
 const menu=rule(".wrap .menu");
 assert.match(menu,/width:min\(440px,calc\(var\(--window-w\) - var\(--space-6\)\)\)/);
 assert.match(menu,/max-height:min\(70vh,calc\(var\(--window-h\) - 96px\)\)/);
 assert.match(menu,/display:flex;flex-direction:column/);
 assert.match(rule(".menu .list"),/flex:1 1 auto;min-height:0;max-height:none;overflow-y:auto/);
 assert.match(rule(".menu .foot"),/flex:none/,"See all notifications stays at the bottom");
 assert.match(rule(".head .title"),/white-space:nowrap;text-overflow:ellipsis/,"the head is one line");
 assert.match(rule(".head .headBtn"),/white-space:nowrap/,"Mark all read is one line");
 assert.match(bell,/className=\{`\$\{styles\.bellMenu\} \$\{bell\.menu\}`\} role="dialog"/);
 assert.match(bell,/className=\{`\$\{styles\.bellList\} \$\{bell\.list\}`\}/);
});
test("a row is icon, words, tick; an ordinary message is two lines, an urgent one is whole",()=>{
 assert.match(rule(".list .row"),/display:grid;grid-template-columns:var\(--icon-md,20px\) minmax\(0,1fr\) auto;align-items:center/);
 assert.match(rule(".row .open p[data-short]"),/-webkit-line-clamp:2;line-clamp:2;overflow:hidden/);
 assert.doesNotMatch(rule(".row .open strong"),/clamp|ellipsis|nowrap/,"the title is never cut");
 assert.match(bell,/<p data-short=\{item\.severity === "CRITICAL" \|\| item\.severity === "HIGH" \|\| item\.severity === "URGENT" \? undefined : ""\}>/);
 assert.match(bell,/<span className=\{bell\.lead\}><Bell size=\{16\} aria-hidden="true" \/><\/span>/,"every row has an icon");
});
test("the sheet is flat and uses the tokens only",()=>{
 assert.doesNotMatch(css,/box-shadow|gradient|#[0-9a-fA-F]{3,8}\b|z-index/);
 assert.doesNotMatch(read("components/app-shell/NotificationBell.tsx"),/style=\{\{/,"no inline style in the bell");
});
test("Escape and a press outside still close the panel; both languages have every word",()=>{
 assert.match(bell,/if \(e\.key === "Escape"\)/);assert.match(bell,/document\.addEventListener\("pointerdown", onAway\)/);
 const words=lang=>[...bell.slice(bell.indexOf("const T = {")).match(new RegExp("\\n "+lang+": \\{([\\s\\S]*?)\\n \\},"))[1].matchAll(/\n  (\w+):/g)].map(m=>m[1]);
 assert.deepEqual(words("en"),words("fr"));assert.ok(words("en").includes("openLinked"));
});
test("the bell opens the notification's own page: ?item= is the drawn page of reception only",()=>{
 assert.match(bell,/const detailOf = \(id: string\) => \(reception \? `\$\{detailPageHref\}\?item=\$\{encodeURIComponent\(id\)\}` : notificationHref\(id\)\);/);
 assert.match(bell,/href=\{inFront\.length === 1 \? detailOf\(inFront\[0\]\.id\) : detailPageHref\}/,"Open on the notice of a new critical alert");
 assert.match(bell,/href=\{detailOf\(selected\.id\)\}/,"Open detail page in the drawer");
 // The address the route answers with the one notification, and the page that reads it.
 assert.match(read("lib/notification-links.ts"),/screenPath\("M37-S02"\)\+"\?notification="\+encodeURIComponent\(id\)/);
 const page=read("app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/const notification=screenId==="M37-S02"\?\(await searchParams\)\?\.notification:undefined;/);
 assert.match(page,/return <InboxNotificationDetail key=\{notification\} id=\{notification\}\/>;/);
 assert.match(page,/if\(!asked\?\.notification&&!asked\?\.item&&asked\?\.view!=="all"\)return <AdminItWithClassic/,"the administrators' own list does not swallow it");
});
test("the drawer leaves out what a staff message does not have, and names its link plainly",()=>{
 assert.match(bell,/\{selected\.patientName && \(\s*<div>\s*<dt>\{t\.patient\}<\/dt>/);
 assert.match(bell,/\{departmentName\(selected\.department,lang\) && \(/);
 assert.match(bell,/\{selected\.ackDeadlineAt && \(/);
 assert.doesNotMatch(bell,/selected\.patientName \|\| "—"/);
 assert.match(bell,/\{selected\.patientName \? t\.openContext : t\.openLinked\}/);
});
test("a new critical alert is a row of the top bar on a computer: it covers nothing",()=>{
 const desktop=css.slice(css.indexOf("@media(min-width:768px){"));
 assert.match(desktop,/header:has\(> \.arrived\.arrived\)\{flex-wrap:wrap\}/);
 assert.match(desktop,/\.arrived\.arrived\{position:static;order:99;flex:0 0 100%/);
 assert.match(bell,/<div className=\{`\$\{styles\.arrivedAlert\} \$\{bell\.arrived\}`\} data-new-critical="">/,"the browser test's mark stays");
 assert.equal((bell.match(/<CriticalAlert\b/g)??[]).length,1);assert.match(bell,/import \{CriticalAlert,CriticalAlerts,InFrontDialog\} from "\.\.\/dashboards\/kit";/);
 // The bar it stands in is the header, a wrapping flex row whose height the sidebar follows.
 assert.match(read("components/app-shell/AppShell.tsx"),/<header ref=\{headerRef\} data-shell-header className=\{styles\.top\}>/);
});
test("the Notifications page: no empty Marks column, a readable time, one clear word per button",()=>{
 const list=read("components/dashboards/doctor/drawn/DoctorNotifications.tsx");
 assert.match(list,/const hasMarks=!!desk\|\|shown\.some\(urgent\);/);
 assert.match(list,/\.\.\.\(hasMarks\?\[\{icon:Tag,label:t\.marks\}\]:\[\]\)/);assert.match(list,/\{hasMarks&&<td>\{marks\(i\)\}<\/td>\}/);
 assert.match(list,/<p className=\{nt\.when\}><Clock aria-hidden="true"\/>/);
 assert.match(read("components/dashboards/doctor/drawn/notifications.module.css"),/\.when\{[^}]*font-size:var\(--type-helper\)/);
 assert.match(list,/href=\{pick\.deepLink\}>\{pick\.patientName\?t\.openRecord:t\.openLinked\}/);
 assert.equal((list.match(/openLinked:"/g)??[]).length,2,"English and French");
 assert.match(list,/aria-current=\{!desk&&chosen===i\.id\?"true":undefined\}/);
});

/** The detailed working view opens when it is pressed: it shares its address with the drawn page, so the browser loads it anew. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("both ways between the drawn page and the working view load the page",()=>{
 const s=readFileSync(new URL("../apps/web/components/app-shell/DrawnWithDetailed.tsx",import.meta.url),"utf8");
 assert.match(s,/<a className="button-secondary" href=\{detailedHref\}>/);
 assert.match(s,/<a className="button-secondary" href=\{backHref\}>/);
 assert.doesNotMatch(s,/next\/link|<Link/);
});

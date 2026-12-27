/** Rows that must not stay old after a save or a payment, and warnings that must not be replaced. Reads the source; no browser, service or database. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const mat=read("wards-maternity/MaternityDrawn.tsx"),img=read("imaging-drawn/ImagingDrawnPages.tsx");
test("maternity: a pregnancy older than the list is read again after a save, like the list",()=>{
 assert.match(mat,/setForm\(null\);await Promise\.all\(\[loadMat\(locale\),askWoman\?loadWoman\(askWoman,locale\):null\]\)/);
});
test("maternity: a pregnancy that the cut list does not hold is never called not registered, and is not offered for registration",()=>{
 assert.match(mat,/const notInList=[^\n]*cut\.includes\("pregnancies"\)/);
 assert.match(mat,/notInList\?undefined:formOpener\("pregnancy"/);
 assert.match(mat,/matRead&&!ancPreg&&!notInList&&!matErr&&<Line>\{why\("No pregnancy is registered/);
});
test("imaging: the payment page follows what the order says of its payment, not only which orders there are",()=>{
 assert.match(img,/const key=orders\?orders\.map\(o=>\[o\.id,o\.paymentState,o\.paysLater,o\.version\]/);
});
test("imaging: an allergy that was not saved stays on the page when the next patient has one too",()=>{
 assert.match(img,/setAllergyLeft\(all=>\[\.\.\.all,\{patientId,what\}\]\)/);
 assert.match(img,/setAllergyLeft\(all=>all\.filter\(x=>x!==left\)\)/);
});

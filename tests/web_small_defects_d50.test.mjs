// D50: small web defects, each checked on the source that ships. Not browser evidence.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const read=path=>readFileSync("apps/web/"+path,"utf8");

test("the check-in page links to the registered portal appointment address, not a query selector",()=>{
 const ui=read("components/check-in/CheckIn.tsx");
 assert.ok(!ui.includes("/portal/patient?screen="));
 assert.ok(ui.includes('href={screenPath("M18-S04")+"?lang="+lang}'));
 assert.equal(screenPath("M18-S04"),"/portal/patient/patient-appointment-detail");
});
test("the verification QR is announced by the document's name, never by its internal template id",()=>{
 const qr=read("components/print-marks/DocumentQrCode.tsx");
 const label=qr.match(/aria-label=\{([^\n]*)\}/)[1],alt=qr.match(/alt=\{([^\n]*)\}/)[1];
 for(const text of [label,alt]){assert.ok(!text.includes("templateId"),text);assert.ok(text.includes("title"),text);}
});
test("every print frame built in the browser is sandboxed the same way and can never run scripts",()=>{
 const frames={
  "components/consultation/print-document.ts":/frame\.setAttribute\("sandbox",PRINT_FRAME_SANDBOX\);\s*frame\.srcdoc=/,
  "components/lab/specimen-label.ts":/frame\.setAttribute\("sandbox",PRINT_FRAME_SANDBOX\);\s*frame\.srcdoc=/,
  // Updated 2026-12-19: the blood bank sheets print through the drawn two-view preview (DualPreview, 6ab07df7d), which owns the one frame.
  "components/drawn-support/DualPreview.tsx":/f\.setAttribute\("sandbox",PRINT_FRAME_SANDBOX\);f\.srcdoc=/,
  "components/consultation/PointPosters.tsx":/f\.setAttribute\("sandbox",PRINT_FRAME_SANDBOX\);[^\n]*\s*document\.body\.appendChild\(f\)/
 };
 assert.ok(read("components/blood-bank/BloodBankWorkbenchPrint.tsx").includes('from "../drawn-support/DualPreview"')||read("components/blood-bank/BloodBankWorkbenchPrint.tsx").includes("usePreview"),"blood bank prints through the preview");
 for(const [file,sandboxedBeforeContent] of Object.entries(frames)){
  const source=read(file);
  assert.match(source,sandboxedBeforeContent,file);
  assert.equal((source.match(/createElement\("iframe"\)|<iframe\b/g)||[]).length,1,file);
 }
 const rule=read("components/consultation/print-document.ts").match(/export const PRINT_FRAME_SANDBOX="([^"]*)";/)[1];
 // The page calls print() on the frame, which needs the same origin and the print dialog; nothing else is granted.
 assert.equal(rule,"allow-same-origin allow-modals");
 for(const file of ["components/dashboards/office/OfficeDashboard.tsx","components/billing-and-cashier/cx/Preview.tsx","components/forms-and-documents/DocumentPrintPanel.tsx"])
  assert.ok(read(file).includes('sandbox="'+rule+'"'),file);
});
test("the skip link's target shows where keyboard focus landed",()=>{
 const css=read("components/app-shell/app-shell.module.css");
 assert.ok(!/\.main:focus\{outline:none\}/.test(css),"focus is no longer hidden for everyone");
 assert.match(css,/main\.main\[tabindex="-1"\]:focus-visible\{outline:2px solid var\(--focus\);outline-offset:-2px\}/);
 assert.match(css,/\.main:focus:not\(:focus-visible\)\{outline:none\}/);
 assert.ok(!/main\.main\[tabindex="-1"\]:focus-visible\{[^}]*box-shadow/.test(css),"flat: no shadow ring");
});
test("billing controls are named in the reader's language",()=>{
 const verify=read("components/billing-and-cashier/VerifyPanel.tsx"),ledger=read("components/billing-and-cashier/cx/Books.tsx");
 assert.ok(!verify.includes('aria-label="Language"'));
 assert.ok(verify.includes("aria-label={tx.languageLabel}"));
 assert.match(verify,/languageLabel: "Language",/);assert.match(verify,/languageLabel: "Langue",/);
 assert.ok(!ledger.includes('aria-label="Remove line"'));
 for(const file of [verify,ledger])assert.deepEqual(file.match(/aria-label="[A-Za-z][^"]*"/g)??[],[]);
});
test("the sign-in page is titled in the reader's language",()=>{
 const page=read("app/login/page.tsx");
 assert.ok(!/export const metadata/.test(page));
 assert.match(page,/export const generateMetadata=bilingualTitle\("Sign in · Medicuria","Connexion · Medicuria",\{robots:\{index:false,follow:false\}\},signInLanguage\);/);
});

test("search engines are told to stay out of the whole site",()=>{
 assert.match(readFileSync(new URL("../apps/web/public/robots.txt",import.meta.url),"utf8"),/^User-agent: \*\r?\nDisallow: \/\r?$/m);
});
